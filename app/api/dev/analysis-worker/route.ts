import { NextResponse } from "next/server";

import {
  claimNextQueuedAnalysisJob,
  executeAnalysisJob,
  recoverExpiredRunningJobs,
} from "@/lib/analysis/worker";
import { isAnalysisWorkerAuthorized } from "@/lib/analysis/worker-auth";
import { processNextGitHubWebhookDelivery } from "@/lib/github/webhooks";

export const dynamic = "force-dynamic";

async function runWorker(request: Request) {
  if (!isAnalysisWorkerAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const webhookDelivery = await processNextGitHubWebhookDelivery();
  await recoverExpiredRunningJobs("api-worker");
  const job = await claimNextQueuedAnalysisJob("api-worker");
  if (!job) {
    return NextResponse.json({
      status: webhookDelivery.status === "idle" ? "idle" : "webhook_processed",
      webhookDelivery,
    }, { status: 200 });
  }

  const result = await executeAnalysisJob(job);
  return NextResponse.json({
    status: result.ok ? "completed" : "failed",
    jobId: result.job?.id ?? job.id,
    reason: result.reason ?? null,
    webhookDelivery,
  });
}

export async function POST(request: Request) {
  return runWorker(request);
}

export async function GET(request: Request) {
  return runWorker(request);
}
