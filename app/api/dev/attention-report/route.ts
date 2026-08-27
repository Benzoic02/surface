import { NextResponse } from "next/server";
import { buildSurfaceAttentionResult, formatAttentionReport } from "@/lib/analysis/attention-engine";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 });
  }

  try {
    const context = await request.json() as SurfacePullRequestAnalysisInput;
    const result = buildSurfaceAttentionResult(context);
    return NextResponse.json({ result, report: formatAttentionReport(result) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid analysis context" }, { status: 400 });
  }
}
