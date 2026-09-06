import { NextResponse } from "next/server";

import {
  claimNextQueuedAnalysisJob,
  executeAnalysisJob,
  recoverExpiredRunningJobs,
} from "@/lib/analysis/worker";

export const dynamic = "force-dynamic";

function isAuthorized(request: Request) {
  const expected = process.env.ANALYSIS_WORKER_SECRET ?? process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return Boolean(expected && provided && provided === expected);
}

async function runWorker(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  await recoverExpiredRunningJobs("api-worker");
  const job = await claimNextQueuedAnalysisJob("api-worker");
  if (!job) {
    return NextResponse.json({ status: "idle" }, { status: 200 });
  }

  const result = await executeAnalysisJob(job);
  return NextResponse.json({
    status: result.ok ? "completed" : "failed",
    jobId: result.job?.id ?? job.id,
    reason: result.reason ?? null,
  });
}

export async function POST(request: Request) {
  return runWorker(request);
}

export async function GET(request: Request) {
  return runWorker(request);
}
