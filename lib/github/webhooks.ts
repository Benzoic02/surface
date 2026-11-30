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
  status: "queued" | "duplicate" | "processed" | "processing" | "failed";
  jobId?: string | null;
};

export type GitHubWebhookDelivery = {
  id: string;
  delivery_id: string;
  event_type: string;
  payload: unknown;
  attempt_count: number;
  max_attempts: number;
  claim_token: string;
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
  deliveryId: string;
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
  if (!input.deliveryId.trim()) {
    throw new Error("GitHub webhook delivery ID is required");
  }

  const supabase = createAdminClient();
  const payloadJson = JSON.stringify(input.payload);
  const payloadHash = createHash("sha256").update(payloadJson ?? "null").digest("hex");
  const inserted = await supabase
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
      payload: input.payload,
      status: "queued",
      attempt_count: 0,
      max_attempts: 8,
      next_attempt_at: new Date().toISOString(),
    }])
    .select("delivery_id, status")
    .maybeSingle();

  if (!inserted.error && inserted.data) {
    return { accepted: true, deliveryId: input.deliveryId, status: "queued" };
  }

  if (inserted.error?.code !== "23505") {
    throw new Error(`GitHub webhook delivery persistence failed: ${inserted.error?.message ?? "no row returned"}`);
  }

  const existing = await supabase
    .from("github_webhook_deliveries")
    .select("status")
    .eq("delivery_id", input.deliveryId)
    .maybeSingle();
  if (existing.error || !existing.data) {
    throw new Error(`GitHub webhook duplicate lookup failed: ${existing.error?.message ?? "no row returned"}`);
  }

  return {
    accepted: false,
    deliveryId: input.deliveryId,
    status: existing.data.status,
  };
}

export async function replayGitHubWebhookDelivery(deliveryId: string): Promise<void> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("github_webhook_deliveries")
    .update({
      status: "queued",
      attempt_count: 0,
      next_attempt_at: new Date().toISOString(),
      lease_expires_at: null,
      claim_token: null,
      failed_at: null,
      processed_at: null,
    })
    .eq("delivery_id", deliveryId)
    .eq("status", "failed")
    .not("payload", "is", null)
    .select("delivery_id")
    .maybeSingle();

  if (error) {
    throw new Error(`GitHub webhook replay request failed: ${error.message}`);
  }
  if (!data) {
    throw new Error("Webhook delivery was not found or is not replayable");
  }
}

function safeWebhookError(error: unknown) {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return message
    .replace(/gh[pousr]_[A-Za-z0-9_]+/gi, "[REDACTED_GITHUB_TOKEN]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 1000);
}

function safeWebhookErrorCode(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  const code = name.toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 64);
  return code && code !== "ERROR" ? code : "WEBHOOK_PROCESSING_FAILED";
}

function webhookRetryDelaySeconds(attemptCount: number) {
  return Math.min(60 * 60, 2 ** Math.min(attemptCount, 11));
}

export type ProcessWebhookDeliveryResult =
  | { status: "idle" }
  | { status: "processed"; deliveryId: string; jobId: string | null }
  | { status: "retry_scheduled" | "failed" | "lease_lost"; deliveryId: string; attemptCount: number; nextAttemptAt?: string };

export async function processNextGitHubWebhookDelivery(options: {
  handleEvent?: typeof handleGitHubWebhookEvent;
  leaseSeconds?: number;
} = {}): Promise<ProcessWebhookDeliveryResult> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("claim_next_github_webhook_delivery", {
    p_lease_seconds: options.leaseSeconds ?? 300,
  });
  if (error) {
    throw new Error(`GitHub webhook delivery claim failed: ${error.message}`);
  }

  const delivery = (Array.isArray(data) ? data[0] : data) as GitHubWebhookDelivery | null;
  if (!delivery) return { status: "idle" };

  try {
    if (delivery.payload == null) {
      throw new Error("Webhook delivery payload is unavailable");
    }

    const event = normalizeGitHubEvent(delivery.event_type, delivery.payload, delivery.delivery_id);
    const handled = await (options.handleEvent ?? handleGitHubWebhookEvent)(event);
    const { data: completed, error: completionError } = await supabase
      .from("github_webhook_deliveries")
      .update({
        status: "processed",
        processed_at: new Date().toISOString(),
        failed_at: null,
        lease_expires_at: null,
        claim_token: null,
        error_code: null,
        error_message: null,
        analysis_job_id: handled.jobId ?? null,
      })
      .eq("id", delivery.id)
      .eq("claim_token", delivery.claim_token)
      .eq("status", "processing")
      .select("delivery_id")
      .maybeSingle();

    if (completionError) {
      throw new Error(`GitHub webhook completion update failed: ${completionError.message}`);
    }
    if (!completed) {
      return { status: "lease_lost", deliveryId: delivery.delivery_id, attemptCount: delivery.attempt_count };
    }

    return { status: "processed", deliveryId: delivery.delivery_id, jobId: handled.jobId ?? null };
  } catch (processingError) {
    const retry = delivery.attempt_count < delivery.max_attempts;
    const nextAttemptAt = retry
      ? new Date(Date.now() + webhookRetryDelaySeconds(delivery.attempt_count) * 1000).toISOString()
      : null;
    const { data: updated, error: updateError } = await supabase
      .from("github_webhook_deliveries")
      .update({
        status: retry ? "queued" : "failed",
        next_attempt_at: nextAttemptAt,
        failed_at: retry ? null : new Date().toISOString(),
        lease_expires_at: null,
        claim_token: null,
        error_code: safeWebhookErrorCode(processingError),
        error_message: safeWebhookError(processingError),
      })
      .eq("id", delivery.id)
      .eq("claim_token", delivery.claim_token)
      .eq("status", "processing")
      .select("delivery_id")
      .maybeSingle();

    if (updateError) {
      throw new Error(`GitHub webhook failure update failed: ${updateError.message}`);
    }
    if (!updated) {
      return { status: "lease_lost", deliveryId: delivery.delivery_id, attemptCount: delivery.attempt_count };
    }

    return retry
      ? { status: "retry_scheduled", deliveryId: delivery.delivery_id, attemptCount: delivery.attempt_count, nextAttemptAt: nextAttemptAt! }
      : { status: "failed", deliveryId: delivery.delivery_id, attemptCount: delivery.attempt_count };
  }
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
