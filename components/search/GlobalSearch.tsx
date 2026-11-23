"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { SEARCHABLE_PAGES } from "@/lib/search/pages";
import { flattenResults, searchCatalog } from "@/lib/search/match";
import { readRecentSearchItems, writeRecentSearchItem } from "@/lib/search/recent";
import type { RankedSearchHit, RecentSearchItem, SearchCatalog } from "@/lib/search/types";
import { SearchResults } from "./SearchResults";

const EMPTY_CATALOG: SearchCatalog = {
  pullRequests: [],
  repositories: [],
  reports: [],
  github: { available: false, reason: null },
};

const subscribeToPlatform = () => () => {};
const getIsMacSnapshot = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
const getServerIsMacSnapshot = () => false;

export default function GlobalSearch() {
  const router = useRouter();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [panelVisible, setPanelVisible] = useState(false);
  const [panelClosing, setPanelClosing] = useState(false);
  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState<SearchCatalog>(EMPTY_CATALOG);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [recent, setRecent] = useState<RecentSearchItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [panelRect, setPanelRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const isMac = useSyncExternalStore(subscribeToPlatform, getIsMacSnapshot, getServerIsMacSnapshot);

  const trimmedQuery = query.trim();
  const grouped = useMemo(() => searchCatalog(catalog, trimmedQuery), [catalog, trimmedQuery]);
  const mode = trimmedQuery ? "results" : "recent";

  const visibleItems = useMemo(() => {
    if (mode === "recent") {
      const recentHrefs = new Set(recent.map((item) => item.href));
      const pages: RecentSearchItem[] = SEARCHABLE_PAGES.filter((page) => !recentHrefs.has(page.href)).map(
        (page) => ({
          kind: "page",
          id: page.id,
          title: page.label,
          subtitle: "Page",
          href: page.href,
        }),
      );
      return [...recent, ...pages];
    }

    return flattenResults(grouped);
  }, [grouped, mode, recent]);

  const updatePanelPosition = useCallback(() => {
    const node = rootRef.current;
    if (!node) {
      return;
    }

    const rect = node.getBoundingClientRect();
    const viewportPadding = 16;
    const maxWidth = Math.min(420, window.innerWidth - viewportPadding * 2);
    const width = Math.max(rect.width, maxWidth);
    const left = Math.min(
      Math.max(viewportPadding, rect.right - width),
      window.innerWidth - width - viewportPadding,
    );

    setPanelRect({
      top: rect.bottom + 8,
      left,
      width,
    });
  }, []);

  const loadCatalog = useCallback(async () => {
    setStatus("loading");

    try {
      const response = await fetch("/api/search/catalog", {
        method: "GET",
        credentials: "same-origin",
      });

      if (response.status === 401) {
        router.replace("/login?reason=github_reauth");
        return;
      }

      if (!response.ok) {
        setStatus("error");
        return;
      }

      const data = (await response.json()) as SearchCatalog;
      setCatalog(data);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [router]);

  const openPanel = useCallback(() => {
    setOpen(true);
    setPanelClosing(false);
    setRecent(readRecentSearchItems());
    setActiveId((visibleItems[0]?.id ?? null) || null);
    updatePanelPosition();
    requestAnimationFrame(() => setPanelVisible(true));

    if (status === "idle" || status === "error") {
      void loadCatalog();
    }
  }, [loadCatalog, status, updatePanelPosition, visibleItems]);

  const closePanel = useCallback(() => {
    setPanelClosing(true);
    setActiveId(null);
    window.setTimeout(() => {
      setOpen(false);
      setPanelVisible(false);
      setPanelClosing(false);
    }, 400);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        openPanel();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openPanel]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }

      closePanel();
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [closePanel, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    updatePanelPosition();
    window.addEventListener("resize", updatePanelPosition);
    window.addEventListener("scroll", updatePanelPosition, true);
    return () => {
      window.removeEventListener("resize", updatePanelPosition);
      window.removeEventListener("scroll", updatePanelPosition, true);
    };
  }, [open, updatePanelPosition]);

  const selectItem = useCallback(
    (item: RankedSearchHit | RecentSearchItem) => {
      writeRecentSearchItem({
        kind: item.kind,
        id: item.id,
        title: item.title,
        subtitle: item.subtitle,
        href: item.href,
      });
      setRecent(readRecentSearchItems());
      closePanel();
      setQuery("");
      router.push(item.href);
    },
    [closePanel, router],
  );

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePanel();
      inputRef.current?.blur();
      return;
    }

    if (!open) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        openPanel();
      }
      return;
    }

    if (visibleItems.length === 0) {
      return;
    }

    const currentIndex = activeId ? visibleItems.findIndex((item) => item.id === activeId) : -1;
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = visibleItems[Math.min(safeIndex + 1, visibleItems.length - 1)];
      if (next) {
        setActiveId(next.id);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      const previous = visibleItems[Math.max(safeIndex - 1, 0)];
      if (previous) {
        setActiveId(previous.id);
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const selected = visibleItems[currentIndex >= 0 ? currentIndex : 0];
      if (selected) {
        selectItem(selected);
      }
    }
  };

  const handleViewAll = () => {
    closePanel();
    if (grouped.repositories.length >= grouped.pullRequests.length) {
      router.push(`/repositories?q=${encodeURIComponent(trimmedQuery)}`);
      return;
    }

    router.push(`/reports?q=${encodeURIComponent(trimmedQuery)}`);
  };

  return (
    <div ref={rootRef} className="relative">
      <label className="flex items-center gap-1.5 rounded-[4px] border border-border bg-bg-elevated px-2.5 py-1.5 text-small text-content-muted">
        <Search size={16} strokeWidth={2} className="flex-shrink-0 text-content-muted" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Search repositories, pull requests, and pages"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeId ? `search-option-${activeId}` : undefined}
          placeholder="Search..."
          value={query}
          onChange={(event) => {
            const nextQuery = event.target.value;
            setQuery(nextQuery);
            setActiveId(nextQuery.trim() ? visibleItems[0]?.id ?? null : null);
            if (!open) {
              openPanel();
            }
          }}
          onFocus={openPanel}
          onKeyDown={handleKeyDown}
          className="w-28 border-0 bg-transparent text-small text-content-primary outline-none placeholder:text-content-muted sm:w-36"
        />
        <span className="ml-0.5 hidden text-[10px] tracking-wide text-content-muted sm:block">
          {isMac ? "⌘+K" : "Ctrl+K"}
        </span>
      </label>

      {open && panelRect && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              id={listboxId}
              role="listbox"
              aria-label="Search results"
              style={{ top: panelRect.top, left: panelRect.left, width: panelRect.width }}
              className={`fixed z-50 overflow-hidden rounded-[4px] border border-border bg-bg-elevated shadow-card transition-all duration-400 ease-out ${
                panelClosing || !panelVisible ? "pointer-events-none translate-y-1 opacity-0" : "translate-y-0 opacity-100"
              }`}
            >
              {status === "error" ? (
                <div className="px-3 py-4">
                  <p className="text-small text-content-primary">Unable to search right now.</p>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void loadCatalog()}
                    className="mt-3 rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5 text-small text-content-secondary transition-colors duration-150 hover:bg-bg-hover"
                  >
                    Try again
                  </button>
                </div>
              ) : null}

              {status !== "error" ? (
                <>
                  {status === "loading" && trimmedQuery ? (
                    <div className="flex items-center gap-2 border-b border-border px-3 py-3 text-small text-content-muted">
                      <Loader2 size={16} className="animate-spin text-teal" />
                      Searching...
                    </div>
                  ) : null}
                  {!(status === "loading" && trimmedQuery) ? (
                    <SearchResults
                      mode={mode}
                      query={trimmedQuery}
                      results={grouped}
                      recent={recent}
                      activeId={activeId}
                      truncated={grouped.truncated}
                      githubReason={catalog.github.reason}
                      onHover={setActiveId}
                      onSelect={selectItem}
                      onViewAll={handleViewAll}
                    />
                  ) : null}
                </>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
