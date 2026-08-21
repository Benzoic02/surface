import type { RecentSearchItem } from "./types";

const STORAGE_KEY = "surface.search.recent";
const MAX_RECENT = 5;

export function readRecentSearchItems(): RecentSearchItem[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isRecentSearchItem).slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function writeRecentSearchItem(item: RecentSearchItem) {
  if (typeof window === "undefined") {
    return;
  }

  const next = [
    item,
    ...readRecentSearchItems().filter((entry) => entry.id !== item.id),
  ].slice(0, MAX_RECENT);

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

function isRecentSearchItem(value: unknown): value is RecentSearchItem {
  if (!value || typeof value !== "object") {
    return false;
  }

  const item = value as Record<string, unknown>;
  return (
    (item.kind === "pr" ||
      item.kind === "repository" ||
      item.kind === "report" ||
      item.kind === "page") &&
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.subtitle === "string" &&
    typeof item.href === "string"
  );
}
