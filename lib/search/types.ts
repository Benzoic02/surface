export type SearchResultKind = "pr" | "repository" | "report" | "page";

export type SearchPullRequest = {
  id: string;
  number: number;
  title: string;
  repositoryName: string;
  repositoryFullName: string;
  author: string | null;
  branch: string | null;
  status: string;
  reviewState: string | null;
  href: string;
};

export type SearchRepository = {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  description: string | null;
  href: string;
};

export type SearchReport = {
  id: string;
  title: string;
  repositoryName: string;
  prNumber: number | null;
  href: string;
};

export type SearchPage = {
  id: string;
  label: string;
  href: string;
  keywords: string[];
};

export type SearchCatalog = {
  pullRequests: SearchPullRequest[];
  repositories: SearchRepository[];
  reports: SearchReport[];
  github: {
    available: boolean;
    reason: "ok" | "no_token" | "github_error" | null;
  };
};

export type RankedSearchHit = {
  kind: SearchResultKind;
  id: string;
  title: string;
  subtitle: string;
  href: string;
  score: number;
  meta?: string[];
};

export type GroupedSearchResults = {
  pullRequests: RankedSearchHit[];
  repositories: RankedSearchHit[];
  reports: RankedSearchHit[];
  pages: RankedSearchHit[];
  truncated: boolean;
};

export type RecentSearchItem = {
  kind: SearchResultKind;
  id: string;
  title: string;
  subtitle: string;
  href: string;
};
