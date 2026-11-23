"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SurfaceRepository } from "@/lib/github/types";
import { REPOSITORY_CONTEXT_COOKIE, REPOSITORY_CONTEXT_PARAM } from "@/lib/repositories/context-constants";
import { beginSurfaceLoadingTransition } from "@/components/layout/SurfaceLoadingTransition";

export default function RepositoryContextSwitcher({
  repositories,
  selectedRepository,
}: {
  repositories: SurfaceRepository[];
  selectedRepository?: SurfaceRepository | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const closeMenu = useCallback(() => {
    setMenuClosing(true);
    window.setTimeout(() => {
      setOpen(false);
      setMenuVisible(false);
      setMenuClosing(false);
    }, 200);
  }, []);

  const selectRepository = useCallback((repository: SurfaceRepository | null) => {
    const params = new URLSearchParams(window.location.search);
    if (repository) {
      params.set(REPOSITORY_CONTEXT_PARAM, repository.fullName);
      document.cookie = `${REPOSITORY_CONTEXT_COOKIE}=${encodeURIComponent(repository.fullName)}; path=/; max-age=31536000; samesite=lax`;
    } else {
      params.delete(REPOSITORY_CONTEXT_PARAM);
      document.cookie = `${REPOSITORY_CONTEXT_COOKIE}=; path=/; max-age=0; samesite=lax`;
    }

    const queryString = params.toString();
    beginSurfaceLoadingTransition(queryString ? `${pathname}?${queryString}` : pathname);
    router.push(queryString ? `${pathname}?${queryString}` : pathname);
    closeMenu();
    setQuery("");
  }, [closeMenu, pathname, router]);

  const options = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const filtered = repositories.filter((repository) =>
      normalizedQuery.length === 0 || repository.fullName.toLowerCase().includes(normalizedQuery),
    );

    return [null, ...filtered];
  }, [query, repositories]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) closeMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightedIndex((current) => Math.min(current + 1, options.length - 1));
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightedIndex((current) => Math.max(current - 1, 0));
      }
      if (event.key === "Enter") {
        event.preventDefault();
        selectRepository(options[highlightedIndex] ?? null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeMenu, highlightedIndex, open, options, selectRepository]);

  useEffect(() => {
    if (open) {
      window.requestAnimationFrame(() => {
        setMenuVisible(true);
        inputRef.current?.focus();
      });
    }
  }, [open]);

  const selectedLabel = selectedRepository
    ? `${selectedRepository.owner} > ${selectedRepository.name}`
    : "All repositories";

  return (
    <div ref={ref} className="relative hidden shrink-0 md:block">
      <button
        type="button"
        onClick={() => {
          if (open) {
            closeMenu();
          } else {
            setMenuClosing(false);
            setOpen(true);
          }
          setHighlightedIndex(0);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-9 max-w-[220px] items-center gap-2 rounded-[4px] px-2.5 text-caption text-content-muted transition-colors hover:bg-bg-hover hover:text-content-primary focus:outline-none focus:ring-1 focus:ring-teal/50"
      >
        <img src="/git-repo-forked-svgrepo-com.svg" alt="" aria-hidden="true" className="h-3.5 w-3.5 shrink-0 invert" />
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown size={13} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div className={`absolute left-0 top-full z-50 mt-2 w-[280px] rounded-[4px] border border-border bg-bg-elevated p-2 shadow-dialog transition-all duration-200 ease-out ${
          menuClosing || !menuVisible ? "pointer-events-none -translate-y-1 opacity-0" : "translate-y-0 opacity-100"
        }`}>
          <p className="px-2 pb-2 pt-1 text-caption uppercase tracking-[0.16em] text-content-muted">Repositories</p>
          <div className="relative mb-2">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-content-muted" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setHighlightedIndex(0);
              }}
              placeholder="Search repositories..."
              aria-label="Search repositories"
              className="h-8 w-full rounded-[4px] border border-border bg-bg-secondary pl-8 pr-2 text-caption text-content-primary placeholder:text-content-muted focus:border-teal/50 focus:outline-none"
            />
          </div>
          <div role="listbox" aria-label="Available repositories" className="max-h-64 overflow-y-auto">
            {options.map((repository, index) => {
              const selected = repository?.fullName === selectedRepository?.fullName || (!repository && !selectedRepository);
              const highlighted = index === highlightedIndex;

              return (
                <button
                  key={repository?.id ?? "all"}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onClick={() => selectRepository(repository)}
                  className={`flex w-full items-center gap-2 rounded-[4px] px-2 py-2 text-left transition-colors ${
                    highlighted ? "bg-bg-hover" : ""
                  }`}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border text-[0.58rem] font-semibold ${selected ? "border-teal/40 text-teal" : "border-border text-content-muted"}`}>
                    {repository ? repository.name.slice(0, 2).toUpperCase() : "ALL"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-caption ${selected ? "text-content-primary" : "text-content-secondary"}`}>
                      {repository ? `${repository.owner} > ${repository.name}` : "All repositories"}
                    </span>
                    {repository ? <span className="mt-0.5 block text-[0.65rem] text-content-muted">{repository.fullName}</span> : null}
                  </span>
                  {selected ? <Check size={14} className="shrink-0 text-teal" /> : null}
                </button>
              );
            })}
            {options.length === 1 ? <p className="px-2 py-3 text-caption text-content-muted">No repositories found.</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
