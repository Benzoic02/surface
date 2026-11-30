import { NextResponse } from "next/server";

import { isAnalysisWorkerAuthorized } from "@/lib/analysis/worker-auth";
import { replayGitHubWebhookDelivery } from "@/lib/github/webhooks";

export async function POST(request: Request) {
  if (!isAnalysisWorkerAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const deliveryId = body && typeof body === "object" && "deliveryId" in body
    ? (body as { deliveryId?: unknown }).deliveryId
    : null;
  if (typeof deliveryId !== "string" || !deliveryId.trim()) {
    return NextResponse.json({ error: "missing_delivery_id" }, { status: 400 });
  }

  try {
    await replayGitHubWebhookDelivery(deliveryId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown_error";
    const notReplayable = message === "Webhook delivery was not found or is not replayable";
    console.error("GitHub webhook delivery replay failed", { deliveryId, error: message });
    return NextResponse.json(
      { error: notReplayable ? "webhook_delivery_not_replayable" : "webhook_replay_unavailable" },
      { status: notReplayable ? 409 : 503 },
    );
  }

  return NextResponse.json({ status: "queued", deliveryId }, { status: 202 });
}
