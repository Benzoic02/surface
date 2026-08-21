import { createClient } from "@/lib/supabase/server";
import { normalizeUser } from "@/lib/auth/get-current-user";
import type { SearchCatalog, SearchPullRequest, SearchRepository } from "@/lib/search/types";

const CACHE_TTL_MS = 60_000;
const catalogCache = new Map<string, { expiresAt: number; catalog: SearchCatalog }>();

type GitHubRepo = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  owner: { login: string } | null;
};

type GitHubIssueSearchItem = {
  id: number;
  number: number;
  title: string;
  state: string;
  html_url: string;
  user: { login: string } | null;
  repository_url: string;
  draft?: boolean;
  pull_request?: { url: string };
};

type GitHubIssueSearchResponse = {
  items: GitHubIssueSearchItem[];
};

async function githubJson<T>(token: string, url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "surface-app",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`GitHub request failed with ${response.status}`);
  }

  return (await response.json()) as T;
}

function repositoryFromUrl(repositoryUrl: string) {
  const marker = "/repos/";
  const index = repositoryUrl.indexOf(marker);
  if (index === -1) {
    return { owner: "", name: "", fullName: "" };
  }

  const fullName = repositoryUrl.slice(index + marker.length);
  const [owner, name] = fullName.split("/");
  return {
    owner: owner ?? "",
    name: name ?? "",
    fullName,
  };
}

function mapRepositories(repos: GitHubRepo[]): SearchRepository[] {
  return repos.map((repo) => {
    const owner = repo.owner?.login ?? repo.full_name.split("/")[0] ?? "";
    return {
      id: `repo-${repo.id}`,
      name: repo.name,
      owner,
      fullName: repo.full_name,
      description: repo.description,
      href: `/repositories?repo=${encodeURIComponent(repo.full_name)}`,
    };
  });
}

function mapPullRequests(items: GitHubIssueSearchItem[]): SearchPullRequest[] {
  return items
    .filter((item) => Boolean(item.pull_request))
    .map((item) => {
      const repository = repositoryFromUrl(item.repository_url);
      const status = item.draft ? "draft" : item.state;

      return {
        id: `pr-${item.id}`,
        number: item.number,
        title: item.title,
        repositoryName: repository.name,
        repositoryFullName: repository.fullName,
        author: item.user?.login ?? null,
        branch: null,
        status,
        reviewState: null,
        href: `/reports?pr=${item.number}&repo=${encodeURIComponent(repository.fullName)}`,
      };
    });
}

async function fetchGitHubCatalog(token: string): Promise<SearchCatalog> {
  const githubUser = await githubJson<{ login: string }>(token, "https://api.github.com/user");
  const [repos, issues] = await Promise.all([
    githubJson<GitHubRepo[]>(
      token,
      "https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member",
    ),
    githubJson<GitHubIssueSearchResponse>(
      token,
      `https://api.github.com/search/issues?q=${encodeURIComponent(`is:pr involves:${githubUser.login} archived:false`)}&per_page=50`,
    ),
  ]);

  return {
    repositories: mapRepositories(repos),
    pullRequests: mapPullRequests(issues.items),
    reports: [],
    github: { available: true, reason: "ok" },
  };
}

export async function getAuthenticatedSearchCatalog(): Promise<
  | { ok: true; catalog: SearchCatalog }
  | { ok: false; status: 401 | 500 }
> {
  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();

  if (error || !userData.user) {
    return { ok: false, status: 401 };
  }

  const user = normalizeUser(userData.user);
  if (!user) {
    return { ok: false, status: 401 };
  }

  const cached = catalogCache.get(user.id);
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, catalog: cached.catalog };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.provider_token ?? null;

  if (!token) {
    const catalog: SearchCatalog = {
      pullRequests: [],
      repositories: [],
      reports: [],
      github: { available: false, reason: "no_token" },
    };
    catalogCache.set(user.id, { expiresAt: Date.now() + CACHE_TTL_MS, catalog });
    return { ok: true, catalog };
  }

  try {
    const catalog = await fetchGitHubCatalog(token);
    catalogCache.set(user.id, { expiresAt: Date.now() + CACHE_TTL_MS, catalog });
    return { ok: true, catalog };
  } catch {
    return {
      ok: true,
      catalog: {
        pullRequests: [],
        repositories: [],
        reports: [],
        github: { available: false, reason: "github_error" },
      },
    };
  }
}
