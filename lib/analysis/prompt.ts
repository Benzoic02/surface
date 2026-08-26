import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

export function buildReviewPrompt(context: SurfacePullRequestAnalysisInput): string {
  const files = context.changedFiles.map((file) => {
    const patchState = file.patchOmitted
      ? "PATCH OMITTED: no patch was supplied. Do not infer its contents."
      : file.patchTruncated
        ? "PATCH TRUNCATED: only the supplied prefix is available. Do not claim to have reviewed the omitted portion."
        : file.patch
          ? "PATCH:\n" + file.patch
          : "PATCH UNAVAILABLE: no patch was supplied. Do not infer its contents.";

    return [
      `FILE: ${file.path}`,
      `STATUS: ${file.status}`,
      `ADDITIONS: ${file.additions}`,
      `DELETIONS: ${file.deletions}`,
      file.previousFilename ? `PREVIOUS FILENAME: ${file.previousFilename}` : null,
      file.isBinary ? "BINARY OR PATCHLESS FILE: true" : null,
      patchState,
    ]
      .filter(Boolean)
      .join("\n");
  });

  const completeness = context.completeness.complete
    ? "The supplied context is complete."
    : `The supplied context is INCOMPLETE. filesTruncated=${context.completeness.filesTruncated}, patchesTruncated=${context.completeness.patchesTruncated}, filesOmitted=${context.completeness.filesOmitted}. Do not claim to have reviewed omitted or unavailable content.`;

  return [
    "You are performing a focused code review for Surface.",
    "Review only the supplied pull request changes and return structured findings.",
    "Focus on bugs, regressions, security problems, correctness issues, and meaningful maintainability risks.",
    "High-value findings include authentication or authorization flaws, data leakage, incorrect business logic, race conditions, broken error handling, security vulnerabilities, backwards compatibility problems, obvious performance regressions, and destructive database behavior.",
    "Do not report formatting preferences, subjective naming, generic refactoring suggestions, requests for comments, praise, or speculative issues without evidence.",
    "Do not invent files, code, behavior, or evidence that is not present in the supplied context.",
    "Distinguish certainty from speculation. Cite the affected file and line information when available.",
    completeness,
    "Return JSON matching the requested schema. Return an empty findings array when there is no evidence-based finding.",
    "",
    `REPOSITORY: ${context.repository.fullName}`,
    `PULL REQUEST: #${context.pullRequest.number} ${context.pullRequest.title}`,
    `AUTHOR: ${context.pullRequest.author ?? "unknown"}`,
    `BASE: ${context.pullRequest.baseBranch ?? "unknown"}`,
    `HEAD: ${context.pullRequest.headBranch ?? "unknown"}`,
    `DESCRIPTION:\n${context.pullRequest.body ?? "(none supplied)"}`,
    "",
    "CHANGED FILES:",
    files.length > 0 ? files.join("\n\n---\n\n") : "(none supplied)",
  ].join("\n");
}