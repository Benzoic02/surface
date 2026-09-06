import { after, NextResponse } from "next/server";

import {
  handleGitHubWebhookEvent,
  normalizeGitHubEvent,
  saveGitHubWebhookDelivery,
  updateGitHubWebhookDelivery,
  verifyGitHubWebhookSignature,
} from "@/lib/github/webhooks";

export async function POST(request: Request) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const eventType = request.headers.get("x-github-event") ?? "";
  const deliveryId = request.headers.get("x-github-delivery") ?? undefined;
  const signature = request.headers.get("x-hub-signature-256");

  if (!secret) {
    return NextResponse.json({ error: "webhook_not_configured" }, { status: 503 });
  }

  if (!eventType) {
    return NextResponse.json({ error: "missing_event_type" }, { status: 400 });
  }

  const rawBody = await request.text();
  if (!verifyGitHubWebhookSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const normalized = normalizeGitHubEvent(eventType, payload, deliveryId);
  const deliveryResult = await saveGitHubWebhookDelivery({
    deliveryId,
    eventType,
    action: normalized.action ?? null,
    installationId: normalized.installationId ?? null,
    repositoryId: normalized.repositoryId ?? null,
    repositoryFullName: normalized.repositoryFullName ?? null,
    pullRequestNumber: normalized.pullRequestNumber ?? null,
    headSha: normalized.headSha ?? null,
    baseSha: normalized.baseSha ?? null,
    payload,
  });

  if (!deliveryResult.accepted) {
    return NextResponse.json({ status: "duplicate", eventType, deliveryId }, { status: 202 });
  }

  after(async () => {
    try {
      const handled = await handleGitHubWebhookEvent(normalized);
      await updateGitHubWebhookDelivery(deliveryId, "processed", null, handled.jobId);
    } catch {
      await updateGitHubWebhookDelivery(deliveryId, "failed", "WEBHOOK_PROCESSING_FAILED");
    }
  });

  return NextResponse.json({ status: "accepted", eventType, deliveryId }, { status: 202 });
}
