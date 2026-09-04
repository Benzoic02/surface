import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { upsertGitHubInstallation } from "@/lib/github/installations";
import { createClient } from "@/lib/supabase/server";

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
    const supabase = await createClient();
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

export async function handleGitHubWebhookEvent(event: NormalizedGitHubEvent): Promise<{ ok: boolean; handled: boolean; eventType: string; action?: string }> {
  if (event.eventType === "installation" && event.installationId) {
    if (event.action === "created") {
      if (process.env.GITHUB_APP_NAME) {
        console.info("GitHub installation event received", { installationId: event.installationId, action: event.action });
      }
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
  }

  if (event.eventType === "repository" && event.repositoryFullName) {
    console.info("GitHub repository event received", {
      eventType: event.eventType,
      action: event.action,
      repositoryFullName: event.repositoryFullName,
    });
  }

  if (event.eventType === "installation" && event.installationId && event.action === "created") {
    try {
      await upsertGitHubInstallation({
        userId: "system",
        installationId: event.installationId,
        accountId: (event as { senderLogin?: string | null; installationId?: number | null }).senderLogin ?? null,
        accountLogin: (event as { senderLogin?: string | null }).senderLogin ?? null,
        accountType: "User",
        status: "active",
      });
    } catch {
      // This is intentionally best-effort without an authenticated Surface user bound in the webhook request.
    }
  }

  return { ok: true, handled: true, eventType: event.eventType, action: event.action };
}
