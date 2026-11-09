import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import {
  createGitHubAppInstallationAccessToken,
  getGitHubAppInstallationDetails,
  getGitHubAppInstallationRepositories,
  getGitHubInstallationById,
  getGitHubInstallationRecordById,
  requireGitHubRepositoryReverification,
  syncInstallationRepositories,
  updateGitHubInstallationStatus,
  upsertGitHubInstallation,
} from "@/lib/github/installations";
import { createAdminClient } from "@/lib/supabase/server";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { syncPullRequest, syncRepository } from "@/lib/persistence/sync";
import { queueAnalysisForPullRequest } from "@/lib/analysis/worker";
import { getBillingSnapshot } from "@/lib/billing/entitlements";
import { getPlanDefinition } from "@/lib/billing/plans";

export type NormalizedGitHubEvent = {
  deliveryId?: string;
  eventType: string;
  action?: string;
  installationId?: number | null;
  repositoryId?: number | null;
  repositoryOwner?: string | null;
  repositoryName?: string | null;
  repositoryFullName?: string | null;
  pullRequestNumber?: number | null;
  pullRequestId?: string | number | null;
  headSha?: string | null;
  baseSha?: string | null;
  senderLogin?: string | null;
};

export type SavedWebhookDelivery = {
  accepted: boolean;
  deliveryId?: string;
  status: "received" | "duplicate" | "processed" | "failed";
  jobId?: string | null;
};

export function verifyGitHubWebhookSignature(rawBody: string | Buffer, signature: string | null | undefined, secret: string): boolean {
  if (!signature || !secret) {
    return false;
  }

  const expectedPrefix = "sha256=";
  if (!signature.startsWith(expectedPrefix)) {
    return false;
  }

  const expectedHex = createHmac("sha256", secret).update(rawBody).digest("hex");
  const actualHex = signature.slice(expectedPrefix.length);

  if (actualHex.length !== expectedHex.length) {
    return false;
  }

  try {
    return timingSafeEqual(Buffer.from(actualHex, "hex"), Buffer.from(expectedHex, "hex"));
  } catch {
    return false;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function normalizeGitHubEvent(eventType: string, payload: unknown, deliveryId?: string): NormalizedGitHubEvent {
  const record = asRecord(payload) ?? {};
  const installation = asRecord(record.installation);
  const repository = asRecord(record.repository);
  const pullRequest = asRecord(record.pull_request);
  const sender = asRecord(record.sender);
  const repositoryFullName = typeof repository?.full_name === "string" ? repository.full_name :
    typeof repository?.owner === "object" && repository.owner && typeof (repository.owner as Record<string, unknown>).login === "string" && typeof repository.name === "string"
      ? `${(repository.owner as Record<string, unknown>).login}/${repository.name}`
      : null;
  const repositoryOwner = repositoryFullName ? repositoryFullName.split("/")[0] ?? null : null;
  const repositoryName = repositoryFullName ? repositoryFullName.split("/")[1] ?? null :
    typeof repository?.name === "string" ? repository.name : null;

  return {
    deliveryId,
    eventType,
    action: typeof record.action === "string" ? record.action : undefined,
    installationId: installation && typeof installation.id === "number" ? installation.id :
      installation && typeof installation.id === "string" && installation.id.trim().length > 0 ? Number.parseInt(installation.id, 10) : null,
    repositoryId: repository && typeof repository.id === "number" ? repository.id :
      repository && typeof repository.id === "string" && repository.id.trim().length > 0 ? Number.parseInt(repository.id, 10) : null,
    repositoryOwner,
    repositoryName,
    repositoryFullName,
    pullRequestNumber: pullRequest && typeof pullRequest.number === "number" ? pullRequest.number : null,
    pullRequestId: pullRequest && (typeof pullRequest.id === "number" || typeof pullRequest.id === "string") ? pullRequest.id : null,
    headSha: asRecord(pullRequest?.head)?.sha ?? asRecord(record.head)?.sha ?? null,
    baseSha: asRecord(pullRequest?.base)?.sha ?? asRecord(record.base)?.sha ?? null,
    senderLogin: sender && typeof sender.login === "string" ? sender.login : null,
  } as NormalizedGitHubEvent;
}

export async function saveGitHubWebhookDelivery(input: {
  deliveryId?: string | null;
  eventType: string;
  action?: string | null;
  installationId?: number | null;
  repositoryId?: number | null;
  repositoryFullName?: string | null;
  pullRequestNumber?: number | null;
  headSha?: string | null;
  baseSha?: string | null;
  payload: unknown;
}): Promise<SavedWebhookDelivery> {
  if (!input.deliveryId) {
    return { accepted: true, status: "received" };
  }

  try {
    const supabase = createAdminClient();
    const payloadHash = createHash("sha256").update(JSON.stringify(input.payload)).digest("hex");
    const existing = await supabase
      .from("github_webhook_deliveries")
      .select("id")
      .eq("delivery_id", input.deliveryId)
      .maybeSingle();

    if (existing.error) {
      if (existing.error.code === "42P01") {
        return { accepted: true, deliveryId: input.deliveryId, status: "received" };
      }
      return { accepted: false, deliveryId: input.deliveryId, status: "failed" };
    }

    if (existing.data) {
      return { accepted: false, deliveryId: input.deliveryId, status: "duplicate" };
    }

    const { error } = await supabase
      .from("github_webhook_deliveries")
      .insert([{
        delivery_id: input.deliveryId,
        event_type: input.eventType,
        action: input.action ?? null,
        installation_id: input.installationId ?? null,
        repository_id: input.repositoryId ?? null,
        repository_full_name: input.repositoryFullName ?? null,
        pull_request_number: input.pullRequestNumber ?? null,
        head_sha: input.headSha ?? null,
        base_sha: input.baseSha ?? null,
        payload_sha256: payloadHash,
        status: "received",
      }]);

    if (error) {
      if (error.code === "23505") {
        return { accepted: false, deliveryId: input.deliveryId, status: "duplicate" };
      }
      return { accepted: false, deliveryId: input.deliveryId, status: "failed" };
    }

    return { accepted: true, deliveryId: input.deliveryId, status: "received" };
  } catch {
    return { accepted: true, deliveryId: input.deliveryId, status: "received" };
  }
}

export async function updateGitHubWebhookDelivery(deliveryId: string | undefined, status: "processed" | "failed", errorCode?: string | null, jobId?: string | null) {
  if (!deliveryId) return;
  const supabase = createAdminClient();
  await supabase
    .from("github_webhook_deliveries")
    .update({ status, error_message: errorCode ?? null, analysis_job_id: jobId ?? null, processed_at: new Date().toISOString() })
    .eq("delivery_id", deliveryId);
}

const ANALYSIS_ACTIONS = new Map([
  ["opened", "pr_opened"],
  ["reopened", "pr_reopened"],
  ["synchronize", "pr_synchronized"],
  ["ready_for_review", "pr_opened"],
  ["manual", "manual"],
] as const);
type AnalysisWebhookAction = "opened" | "reopened" | "synchronize" | "ready_for_review" | "manual";

function isAnalysisWebhookAction(action: string | undefined): action is AnalysisWebhookAction {
  return action !== undefined && ANALYSIS_ACTIONS.has(action as AnalysisWebhookAction);
}

export async function syncAndQueuePullRequest(event: NormalizedGitHubEvent) {
  if (!event.installationId || !event.repositoryFullName || !event.repositoryOwner || !event.repositoryName || !event.pullRequestNumber) {
    throw new Error("Webhook pull request event is missing installation, repository, or pull request identity");
  }

  const installation = await getGitHubInstallationById(event.installationId);
  if (!installation) {
    throw new Error(`GitHub installation ${event.installationId} is not registered in Surface`);
  }

  const accessToken = await createGitHubAppInstallationAccessToken(event.installationId);
  const integration = {
    userId: installation.user_id,
    providerToken: accessToken.token,
    authMode: "session" as const,
  };
  const repositoriesResponse = await getGitHubAppInstallationRepositories(event.installationId, accessToken.token);
  const repository = (repositoriesResponse.repositories ?? []).find((item) => item.full_name === event.repositoryFullName);

  if (!repository) {
    throw new Error(`Repository ${event.repositoryFullName} is not covered by GitHub installation ${event.installationId}`);
  }

  const admin = createAdminClient();
  const { data: activeRepository, error: activeRepositoryError } = await admin
    .from("repositories")
    .select("github_repository_id")
    .eq("user_id", installation.user_id)
    .eq("github_repository_id", repository.id)
    .eq("is_active", true)
    .eq("github_access_status", "connected")
    .not("github_verified_at", "is", null)
    .maybeSingle();
  if (activeRepositoryError) throw new Error("Active repository authorization lookup failed");
  if (!activeRepository) return { installationId: event.installationId, userId: installation.user_id, repositoryId: null, pullRequestId: null, jobId: null };

  const billing = await getBillingSnapshot(installation.user_id, { useAdmin: true });
  const limit = getPlanDefinition(billing.plan).repositoryLimit;
  const { data: activeRepositories, error: entitlementError } = await admin
    .from("repositories")
    .select("github_repository_id")
    .eq("user_id", installation.user_id)
    .eq("is_active", true)
    .eq("github_access_status", "connected")
    .not("github_verified_at", "is", null);
  if (entitlementError) throw new Error("Repository entitlement lookup failed");
  const activeCount = new Set((activeRepositories ?? []).map((row) => Number(row.github_repository_id))).size;
  if (limit !== null && activeCount > limit) {
    return { installationId: event.installationId, userId: installation.user_id, repositoryId: null, pullRequestId: null, jobId: null };
  }

  const { data: installationLink, error: installationLinkError } = await admin
    .from("github_installation_repositories")
    .select("github_repository_id")
    .eq("user_id", installation.user_id)
    .eq("github_installation_id", event.installationId)
    .eq("github_repository_id", repository.id)
    .maybeSingle();
  if (installationLinkError) throw new Error("Installation repository authorization lookup failed");
  if (!installationLink) return { installationId: event.installationId, userId: installation.user_id, repositoryId: null, pullRequestId: null, jobId: null };

  const pullRequest = await getPullRequest(integration, event.repositoryOwner, event.repositoryName, event.pullRequestNumber);
  const filesResult = await getPullRequestFiles(integration, event.repositoryOwner, event.repositoryName, event.pullRequestNumber);
  const surfaceRepository = {
    id: String(repository.id),
    owner: repository.owner?.login ?? event.repositoryOwner,
    name: repository.name,
    fullName: repository.full_name,
    description: repository.description,
    isPrivate: repository.private,
    defaultBranch: repository.default_branch,
    url: repository.html_url,
    updatedAt: repository.updated_at,
    openIssuesCount: repository.open_issues_count,
    language: repository.language,
  };
  const persistedRepository = await syncRepository(installation.user_id, surfaceRepository, { useAdmin: true });
  const persistedPullRequest = await syncPullRequest(installation.user_id, pullRequest, persistedRepository.id, filesResult.files, { useAdmin: true });
  const triggerType = isAnalysisWebhookAction(event.action) ? ANALYSIS_ACTIONS.get(event.action) : undefined;
  const job = triggerType
    ? await queueAnalysisForPullRequest({
        userId: installation.user_id,
        repositoryId: persistedRepository.id,
        pullRequestId: persistedPullRequest.id,
        headSha: pullRequest.headSha ?? event.headSha ?? "",
        baseSha: pullRequest.baseSha ?? event.baseSha,
        triggerType: triggerType as "manual" | "pr_opened" | "pr_reopened" | "pr_synchronized",
        useAdminDatabase: true,
      })
    : null;

  return { installationId: event.installationId, userId: installation.user_id, repositoryId: persistedRepository.id, pullRequestId: persistedPullRequest.id, jobId: job?.id ?? null };
}

export async function handleGitHubWebhookEvent(event: NormalizedGitHubEvent): Promise<{ ok: boolean; handled: boolean; eventType: string; action?: string; jobId?: string | null }> {
  if ((event.eventType === "installation" || event.eventType === "installation_repositories") && event.installationId) {
    const installation = await getGitHubInstallationRecordById(event.installationId);
    if (!installation) {
      throw new Error("GITHUB_INSTALLATION_USER_MAPPING_MISSING");
    }
    if (event.eventType === "installation") {
      const nextStatus = event.action === "suspend" ? "suspended" : event.action === "deleted" ? "deleted" : "active";
      const updated = await updateGitHubInstallationStatus(event.installationId, nextStatus);
      if (!updated) throw new Error("GitHub installation status could not be updated");
      if (event.action === "new_permissions_accepted") {
        const details = await getGitHubAppInstallationDetails(event.installationId);
        await upsertGitHubInstallation({
          userId: installation.user_id,
          installationId: event.installationId,
          accountId: details.account?.id ?? null,
          accountLogin: details.account?.login ?? null,
          accountType: details.account?.type ?? null,
          status: details.suspended_at || details.suspended_by ? "suspended" : "active",
          repositorySelection: details.repository_selection ?? "selected",
          permissions: details.permissions ?? {},
        });
        await requireGitHubRepositoryReverification(installation.user_id, event.installationId);
      }
    }
    if (event.eventType === "installation_repositories" || event.action === "created" || event.action === "unsuspend") {
      await syncInstallationRepositories(installation.user_id, event.installationId);
    }
    return { ok: true, handled: true, eventType: event.eventType, action: event.action };
  }

  if (event.eventType === "pull_request" && typeof event.pullRequestNumber === "number" && event.repositoryFullName) {
    console.info("GitHub pull request event received", {
      eventType: event.eventType,
      action: event.action,
      repositoryFullName: event.repositoryFullName,
      pullRequestNumber: event.pullRequestNumber,
      headSha: event.headSha,
      baseSha: event.baseSha,
    });

    if (isAnalysisWebhookAction(event.action)) {
      const result = await syncAndQueuePullRequest(event);
      return { ok: true, handled: true, eventType: event.eventType, action: event.action, jobId: result.jobId };
    }
  }

  if (event.eventType === "repository" && event.repositoryFullName) {
    console.info("GitHub repository event received", {
      eventType: event.eventType,
      action: event.action,
      repositoryFullName: event.repositoryFullName,
    });
  }

  return { ok: true, handled: true, eventType: event.eventType, action: event.action };
}
