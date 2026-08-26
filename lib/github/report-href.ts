import type { SurfacePullRequest } from "@/lib/github/types";

export function buildReportHref(item: Pick<SurfacePullRequest, "repositoryOwner" | "repositoryName" | "number">) {
  return `/reports/${encodeURIComponent(item.repositoryOwner)}/${encodeURIComponent(item.repositoryName)}/${item.number}`;
}
