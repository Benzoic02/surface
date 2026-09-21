import type {
  SurfaceChangedFile,
  SurfacePullRequestDetails,
} from "@/lib/github/types";
import type { PullRequestFilesResult } from "./service";

export const DEFAULT_MAX_TOTAL_PATCH_CHARACTERS = 200_000;
export const DEFAULT_MAX_FILE_PATCH_CHARACTERS = 40_000;

export type SurfaceAnalysisFile = SurfaceChangedFile & {
  patchTruncated: boolean;
  patchOmitted: boolean;
};

export type SurfacePullRequestAnalysisInput = {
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

export type AnalysisContextOptions = {
  maxTotalPatchCharacters?: number;
  maxFilePatchCharacters?: number;
};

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

  const complete = !filesResult.pagination.truncated && !patchesTruncated && filesOmitted === 0;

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