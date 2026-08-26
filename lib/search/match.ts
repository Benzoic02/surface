import { SEARCHABLE_PAGES } from "./pages";
import type {
  GroupedSearchResults,
  RankedSearchHit,
  SearchCatalog,
  SearchPage,
  SearchPullRequest,
  SearchReport,
  SearchRepository,
} from "./types";

export const SEARCH_LIMITS = {
  pullRequests: 5,
  repositories: 3,
  reports: 3,
  pages: 3,
} as const;

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function tokenize(query: string) {
  return normalize(query)
    .replace(/[#/]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function extractPrNumbers(query: string) {
  const matches = query.match(/#?\d+/g) ?? [];
  return matches
    .map((value) => Number.parseInt(value.replace("#", ""), 10))
    .filter((value) => Number.isFinite(value));
}

function includesNormalized(haystack: string | null | undefined, needle: string) {
  if (!haystack) {
    return false;
  }

  return normalize(haystack).includes(needle);
}

function scoreTokens(haystack: string, tokens: string[]) {
  const value = normalize(haystack);
  let score = 0;

  for (const token of tokens) {
    if (value === token) {
      score += 40;
    } else if (value.startsWith(token)) {
      score += 24;
    } else if (value.includes(token)) {
      score += 12;
    }
  }

  return score;
}

function allTokensMatch(fields: Array<string | null | undefined>, tokens: string[]) {
  return tokens.every((token) => fields.some((field) => includesNormalized(field, token)));
}

function scorePullRequest(pr: SearchPullRequest, query: string, tokens: string[]) {
  const numbers = extractPrNumbers(query);
  const numberMatch = numbers.includes(pr.number);
  const title = normalize(pr.title);
  const repoName = normalize(pr.repositoryName);
  const repoFull = normalize(pr.repositoryFullName);
  const exactTitle = title === normalize(query);
  const exactRepo = repoName === normalize(query) || repoFull === normalize(query);

  const fields = [
    pr.title,
    pr.repositoryName,
    pr.repositoryFullName,
    pr.author,
    pr.branch,
    pr.status,
    pr.reviewState,
    String(pr.number),
    `#${pr.number}`,
  ];

  if (!numberMatch && tokens.length > 0 && !allTokensMatch(fields, tokens)) {
    return 0;
  }

  let score = 0;

  if (exactTitle) score += 100;
  if (exactRepo) score += 90;
  if (numberMatch) score += 80;
  score += scoreTokens(pr.title, tokens);
  score += Math.floor(scoreTokens(pr.repositoryName, tokens) * 0.8);
  score += Math.floor(scoreTokens(pr.repositoryFullName, tokens) * 0.7);
  if (pr.author && tokens.some((token) => includesNormalized(pr.author, token))) score += 25;
  if (pr.branch && tokens.some((token) => includesNormalized(pr.branch, token))) score += 12;
  if (tokens.some((token) => includesNormalized(pr.status, token))) score += 10;
  if (pr.reviewState && tokens.some((token) => includesNormalized(pr.reviewState, token))) score += 10;

  return score;
}

function scoreRepository(repo: SearchRepository, query: string, tokens: string[]) {
  const name = normalize(repo.name);
  const fullName = normalize(repo.fullName);
  const needle = normalize(query);
  const exactName = name === needle || fullName === needle;
  const fields = [repo.name, repo.owner, repo.fullName, repo.description];

  if (tokens.length > 0 && !allTokensMatch(fields, tokens)) {
    return 0;
  }

  let score = 0;
  if (exactName) score += 100;
  score += scoreTokens(repo.name, tokens);
  score += Math.floor(scoreTokens(repo.fullName, tokens) * 0.9);
  score += Math.floor(scoreTokens(repo.owner, tokens) * 0.5);
  if (repo.description) score += Math.floor(scoreTokens(repo.description, tokens) * 0.35);

  return score;
}

function scoreReport(report: SearchReport, query: string, tokens: string[]) {
  const numbers = extractPrNumbers(query);
  const numberMatch = report.prNumber !== null && numbers.includes(report.prNumber);
  const fields = [
    report.title,
    report.repositoryName,
    report.prNumber !== null ? String(report.prNumber) : null,
    report.prNumber !== null ? `#${report.prNumber}` : null,
  ];

  if (!numberMatch && tokens.length > 0 && !allTokensMatch(fields, tokens)) {
    return 0;
  }

  let score = 0;
  if (normalize(report.title) === normalize(query)) score += 100;
  if (numberMatch) score += 80;
  score += scoreTokens(report.title, tokens);
  score += Math.floor(scoreTokens(report.repositoryName, tokens) * 0.8);

  return score;
}

function scorePage(page: SearchPage, query: string, tokens: string[]) {
  const fields = [page.label, page.href, ...page.keywords];

  if (tokens.length > 0 && !allTokensMatch(fields, tokens)) {
    return 0;
  }

  let score = 0;
  if (normalize(page.label) === normalize(query)) score += 70;
  score += scoreTokens(page.label, tokens);
  for (const keyword of page.keywords) {
    score += Math.floor(scoreTokens(keyword, tokens) * 0.6);
  }

  return score;
}

function sortHits(hits: RankedSearchHit[]) {
  return [...hits].sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }

    return a.title.localeCompare(b.title);
  });
}

function toPrHit(pr: SearchPullRequest, score: number): RankedSearchHit {
  const meta = [pr.status];
  if (pr.reviewState) {
    meta.push(pr.reviewState);
  }

  return {
    kind: "pr",
    id: pr.id,
    title: pr.title,
    subtitle: `${pr.repositoryName} #${pr.number}`,
    href: pr.href,
    score,
    meta,
  };
}

function toRepoHit(repo: SearchRepository, score: number): RankedSearchHit {
  return {
    kind: "repository",
    id: repo.id,
    title: repo.name,
    subtitle: repo.fullName,
    href: repo.href,
    score,
  };
}

function toReportHit(report: SearchReport, score: number): RankedSearchHit {
  return {
    kind: "report",
    id: report.id,
    title: report.title,
    subtitle:
      report.prNumber !== null
        ? `${report.repositoryName} #${report.prNumber}`
        : report.repositoryName,
    href: report.href,
    score,
  };
}

function toPageHit(page: SearchPage, score: number): RankedSearchHit {
  return {
    kind: "page",
    id: page.id,
    title: page.label,
    subtitle: "Page",
    href: page.href,
    score,
  };
}

export function searchCatalog(catalog: SearchCatalog, query: string): GroupedSearchResults {
  const trimmed = query.trim();
  const tokens = tokenize(trimmed);

  if (!trimmed) {
    return {
      pullRequests: [],
      repositories: [],
      reports: [],
      pages: [],
      truncated: false,
    };
  }

  const pullRequests = sortHits(
    catalog.pullRequests
      .map((pr) => ({ pr, score: scorePullRequest(pr, trimmed, tokens) }))
      .filter((item) => item.score > 0)
      .map((item) => toPrHit(item.pr, item.score)),
  );

  const repositories = sortHits(
    catalog.repositories
      .map((repo) => ({ repo, score: scoreRepository(repo, trimmed, tokens) }))
      .filter((item) => item.score > 0)
      .map((item) => toRepoHit(item.repo, item.score)),
  );

  const reports = sortHits(
    catalog.reports
      .map((report) => ({ report, score: scoreReport(report, trimmed, tokens) }))
      .filter((item) => item.score > 0)
      .map((item) => toReportHit(item.report, item.score)),
  );

  const pages = sortHits(
    SEARCHABLE_PAGES.map((page) => ({ page, score: scorePage(page, trimmed, tokens) }))
      .filter((item) => item.score > 0)
      .map((item) => toPageHit(item.page, item.score)),
  );

  const truncated =
    pullRequests.length > SEARCH_LIMITS.pullRequests ||
    repositories.length > SEARCH_LIMITS.repositories ||
    reports.length > SEARCH_LIMITS.reports ||
    pages.length > SEARCH_LIMITS.pages;

  return {
    pullRequests: pullRequests.slice(0, SEARCH_LIMITS.pullRequests),
    repositories: repositories.slice(0, SEARCH_LIMITS.repositories),
    reports: reports.slice(0, SEARCH_LIMITS.reports),
    pages: pages.slice(0, SEARCH_LIMITS.pages),
    truncated,
  };
}

export function flattenResults(results: GroupedSearchResults): RankedSearchHit[] {
  return [
    ...results.pullRequests,
    ...results.repositories,
    ...results.reports,
    ...results.pages,
  ];
}
