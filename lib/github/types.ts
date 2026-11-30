export type SurfaceRepositoryContributor = {
  login: string;
  avatarUrl: string | null;
};

export type SurfaceRepository = {
  id: string;
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  isPrivate: boolean;
  defaultBranch: string | null;
  url: string;
  updatedAt: string;
  openIssuesCount: number;
  language: string | null;
  contributors?: SurfaceRepositoryContributor[];
};

export type SurfacePullRequest = {
  id: string;
  number: number;
  title: string;
  repositoryOwner: string;
  repositoryName: string;
  repositoryFullName: string;
  author: string | null;
  state: "open" | "closed";
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  url: string;
  labels: string[];
  headSha?: string | null;
};

export type SurfacePullRequestDetails = SurfacePullRequest & {
  githubRepositoryId: number;
  body: string | null;
  merged: boolean | null;
  baseBranch: string | null;
  headBranch: string | null;
  baseSha: string | null;
  headSha: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
};

export type SurfaceChangedFile = {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch: string | null;
  previousFilename: string | null;
  isBinary: boolean;
};

export type GitHubRepositoryResponse = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  default_branch: string | null;
  html_url: string;
  updated_at: string;
  open_issues_count: number;
  language: string | null;
  owner: { login: string } | null;
};

export type GitHubPullRequestSearchItem = {
  id: number;
  number: number;
  title: string;
  state: "open" | "closed";
  html_url: string;
  user: { login: string } | null;
  repository_url: string;
  draft?: boolean;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  labels: Array<{ name: string }>;
  pull_request?: { url: string };
};

export type GitHubPullRequestSearchResponse = {
  items: GitHubPullRequestSearchItem[];
};

export type GitHubPullRequestResponse = {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: "open" | "closed";
  draft?: boolean;
  merged?: boolean;
  html_url: string;
  user: { login: string } | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  merged_at: string | null;
  labels: Array<{ name: string }>;
  base: { ref: string; sha: string; repo?: { id: number } | null } | null;
  head: { ref: string; sha: string } | null;
  additions: number;
  deletions: number;
  changed_files: number;
  repository?: { full_name?: string; name?: string; owner?: { login?: string } | null } | null;
};

export type GitHubPullRequestFileResponse = {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
  previous_filename?: string;
};