"use client";

import { FileText, FolderGit2, GitPullRequest, LayoutDashboard, type LucideIcon } from "lucide-react";
import type { RankedSearchHit, RecentSearchItem, SearchResultKind } from "@/lib/search/types";

const ICONS: Record<SearchResultKind, LucideIcon> = {
  pr: GitPullRequest,
  repository: FolderGit2,
  report: FileText,
  page: LayoutDashboard,
};

export function SearchResultItem({
  item,
  active,
  optionId,
  onHover,
  onSelect,
}: {
  item: RankedSearchHit | RecentSearchItem;
  active: boolean;
  optionId: string;
  onHover: () => void;
  onSelect: () => void;
}) {
  const Icon = ICONS[item.kind];
  const meta = "meta" in item ? item.meta : undefined;

  return (
    <li>
      <button
        id={optionId}
        type="button"
        role="option"
        aria-selected={active}
        onMouseEnter={onHover}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onSelect}
        className={`flex w-full items-start gap-3 rounded-[4px] px-3 py-2.5 text-left transition-colors duration-150 ${
          active ? "bg-bg-hover text-content-primary" : "text-content-secondary hover:bg-bg-hover"
        }`}
      >
        <Icon
          size={16}
          strokeWidth={2}
          className={`mt-0.5 flex-shrink-0 ${active ? "text-teal" : "text-content-muted"}`}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-small font-medium text-content-primary">{item.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-2 text-caption text-content-muted">
            <span className="truncate">{item.subtitle}</span>
            {meta?.map((value) => (
              <span key={value} className="rounded-[4px] border border-border px-1.5 py-0.5 uppercase tracking-[0.12em]">
                {value}
              </span>
            ))}
          </span>
        </span>
      </button>
    </li>
  );
}
