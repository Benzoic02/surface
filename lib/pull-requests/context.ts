import type {
  SurfaceChangedFile,
  SurfacePullRequestDetails,
} from "@/lib/github/types";
import { getPullRequest, getPullRequestFiles, type PullRequestFilesResult } from "./service";
import type { AuthenticatedGitHubIntegration } from "@/lib/github/service";

export const DEFAULT_MAX_TOTAL_PATCH_CHARACTERS = 200_000;
export const DEFAULT_MAX_FILE_PATCH_CHARACTERS = 40_000;

export type SurfaceAnalysisFile = SurfaceChangedFile & {
  patchTruncated: boolean;
  patchOmitted: boolean;
};

export type PullRequestAnalysisContext = {
  repository: {
    owner: string;
    name: string;
    fullName: string;
  };
  pullRequest: SurfacePullRequestDetails;
  changedFiles: SurfaceAnalysisFile[];
  commits: null;
  completeness: {
    complete: boolean;
    filesTruncated: boolean;
    patchesTruncated: boolean;
    filesOmitted: number;
  };
};

export type SurfacePullRequestAnalysisInput = PullRequestAnalysisContext;

export type AnalysisContextOptions = {
  maxTotalPatchCharacters?: number;
  maxFilePatchCharacters?: number;
};

export async function getPullRequestAnalysisContext(
  integration: AuthenticatedGitHubIntegration,
  owner: string,
  repository: string,
  number: number,
  options: AnalysisContextOptions = {},
): Promise<PullRequestAnalysisContext> {
  const pullRequest = await getPullRequest(integration, owner, repository, number);
  const files = await getPullRequestFiles(integration, owner, repository, number);
  const context = buildPullRequestAnalysisContext(pullRequest, files, options);

  if (
    context.pullRequest.number !== number ||
    context.repository.owner !== owner ||
    context.repository.name !== repository ||
    context.changedFiles.length !== files.files.length ||
    context.changedFiles.length !== pullRequest.changedFiles
  ) {
    throw new Error("GitHub returned an inconsistent pull request analysis context");
  }

  return context;
}

export function buildPullRequestAnalysisContext(
  pullRequest: SurfacePullRequestDetails,
  filesResult: PullRequestFilesResult,
  options: AnalysisContextOptions = {},
): SurfacePullRequestAnalysisInput {
  const maxTotal = options.maxTotalPatchCharacters ?? DEFAULT_MAX_TOTAL_PATCH_CHARACTERS;
  const maxFile = options.maxFilePatchCharacters ?? DEFAULT_MAX_FILE_PATCH_CHARACTERS;
  let totalPatchCharacters = 0;
  let patchesTruncated = false;
  let filesOmitted = 0;

  const changedFiles = filesResult.files.map((file) => {
    if (file.isBinary) {
      return { ...file, patchTruncated: false, patchOmitted: true };
    }

    if (!file.patch) {
      filesOmitted += 1;
      return { ...file, patchTruncated: false, patchOmitted: true };
    }

    if (totalPatchCharacters >= maxTotal) {
      filesOmitted += 1;
      return { ...file, patch: null, patchTruncated: false, patchOmitted: true };
    }

    const remaining = maxTotal - totalPatchCharacters;
    const allowedCharacters = Math.min(maxFile, remaining);
    const patch = file.patch.slice(0, allowedCharacters);
    const patchTruncated = patch.length < file.patch.length;
    totalPatchCharacters += patch.length;
    patchesTruncated ||= patchTruncated;

    return { ...file, patch, patchTruncated, patchOmitted: false };
  });

  const complete = !filesResult.pagination.truncated
    && !patchesTruncated
    && filesOmitted === 0;

  return {
    repository: {
      owner: pullRequest.repositoryOwner,
      name: pullRequest.repositoryName,
      fullName: pullRequest.repositoryFullName,
    },
    pullRequest,
    changedFiles,
    commits: null,
    completeness: {
      complete,
      filesTruncated: filesResult.pagination.truncated,
      patchesTruncated,
      filesOmitted,
    },
  };
}