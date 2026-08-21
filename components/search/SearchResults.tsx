"use client";

import type { GroupedSearchResults, RankedSearchHit, RecentSearchItem } from "@/lib/search/types";
import { SEARCHABLE_PAGES } from "@/lib/search/pages";
import { SearchEmptyState } from "./SearchEmptyState";
import { SearchResultItem } from "./SearchResultItem";

type PanelMode = "recent" | "results";

export function SearchResults({
  mode,
  query,
  results,
  recent,
  activeId,
  onHover,
  onSelect,
  onViewAll,
  truncated,
  githubReason,
}: {
  mode: PanelMode;
  query: string;
  results: GroupedSearchResults;
  recent: RecentSearchItem[];
  activeId: string | null;
  onHover: (id: string) => void;
  onSelect: (item: RankedSearchHit | RecentSearchItem) => void;
  onViewAll: () => void;
  truncated: boolean;
  githubReason: "ok" | "no_token" | "github_error" | null;
}) {
  if (mode === "recent") {
    const pages = SEARCHABLE_PAGES.map((page) => ({
      kind: "page" as const,
      id: page.id,
      title: page.label,
      subtitle: "Page",
      href: page.href,
    }));

    return (
      <div className="max-h-[min(28rem,calc(100vh-6rem))] overflow-y-auto py-2">
        {recent.length > 0 ? (
          <ResultGroup
            label="Recent"
            items={recent}
            activeId={activeId}
            onHover={onHover}
            onSelect={onSelect}
          />
        ) : null}
        <ResultGroup
          label="Quick navigation"
          items={pages}
          activeId={activeId}
          onHover={onHover}
          onSelect={onSelect}
        />
        {githubReason === "no_token" ? (
          <p className="px-3 pt-2 text-caption text-content-muted">
            Repository and pull request search needs a GitHub session token. Sign in with GitHub again if results are missing.
          </p>
        ) : null}
      </div>
    );
  }

  const groups = [
    { label: "Pull requests", items: results.pullRequests },
    { label: "Repositories", items: results.repositories },
    { label: "Reports", items: results.reports },
    { label: "Pages", items: results.pages },
  ].filter((group) => group.items.length > 0);

  if (groups.length === 0) {
    return <SearchEmptyState query={query} />;
  }

  return (
    <div className="max-h-[min(28rem,calc(100vh-6rem))] overflow-y-auto py-2">
      <p className="px-3 pb-2 text-caption uppercase tracking-[0.18em] text-content-muted">Search results</p>
      {groups.map((group) => (
        <ResultGroup
          key={group.label}
          label={group.label}
          items={group.items}
          activeId={activeId}
          onHover={onHover}
          onSelect={onSelect}
        />
      ))}
      {truncated ? (
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onViewAll}
          className="mx-2 mt-1 w-[calc(100%-1rem)] rounded-[4px] px-3 py-2 text-left text-small text-teal transition-colors duration-150 hover:bg-bg-hover"
        >
          View all results
        </button>
      ) : null}
    </div>
  );
}

function ResultGroup({
  label,
  items,
  activeId,
  onHover,
  onSelect,
}: {
  label: string;
  items: Array<RankedSearchHit | RecentSearchItem>;
  activeId: string | null;
  onHover: (id: string) => void;
  onSelect: (item: RankedSearchHit | RecentSearchItem) => void;
}) {
  return (
    <div className="px-2">
      <p className="px-1 pb-1 pt-2 text-caption uppercase tracking-[0.18em] text-content-muted">{label}</p>
      <ul role="presentation" className="space-y-0.5">
        {items.map((item) => (
          <SearchResultItem
            key={item.id}
            item={item}
            optionId={`search-option-${item.id}`}
            active={activeId === item.id}
            onHover={() => onHover(item.id)}
            onSelect={() => onSelect(item)}
          />
        ))}
      </ul>
    </div>
  );
}
