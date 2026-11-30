import { NextResponse } from "next/server";

import {
  normalizeGitHubEvent,
  saveGitHubWebhookDelivery,
  verifyGitHubWebhookSignature,
} from "@/lib/github/webhooks";

export async function POST(request: Request) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const eventType = request.headers.get("x-github-event") ?? "";
  const deliveryId = request.headers.get("x-github-delivery")?.trim() || undefined;
  const signature = request.headers.get("x-hub-signature-256");

  if (!secret) {
    return NextResponse.json({ error: "webhook_not_configured" }, { status: 503 });
  }

  if (!eventType) {
    return NextResponse.json({ error: "missing_event_type" }, { status: 400 });
  }

  if (!deliveryId) {
    return NextResponse.json({ error: "missing_delivery_id" }, { status: 400 });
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
  let deliveryResult;
  try {
    deliveryResult = await saveGitHubWebhookDelivery({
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
  } catch (error) {
    console.error("GitHub webhook delivery could not be durably stored", {
      deliveryId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return NextResponse.json({ error: "webhook_persistence_unavailable" }, { status: 503 });
  }

  if (!deliveryResult.accepted) {
    return NextResponse.json({ status: deliveryResult.status, eventType, deliveryId }, { status: 202 });
  }

  return NextResponse.json({ status: deliveryResult.status, eventType, deliveryId }, { status: 202 });
}
