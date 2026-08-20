"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { Bell, ChevronDown, Search } from "lucide-react";
import type { SidebarUser } from "./Sidebar";

export default function Topbar({ user }: { user?: SidebarUser | null }) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <header className="flex h-16 flex-shrink-0 items-center justify-between border-b border-border bg-bg-primary px-6">
      <button className="flex items-center gap-2 rounded-[4px] px-2 py-1.5 text-small transition-colors duration-150 hover:bg-bg-hover">
        <span className="text-content-muted">Benzoic AI</span>
        <span className="text-content-muted">/</span>
        <span className="font-medium text-content-primary">All Repositories</span>
        <ChevronDown size={16} strokeWidth={2} className="text-content-muted" />
      </button>

      <div className="flex items-center gap-3">
        {user ? (
          <div className="hidden items-center gap-2 rounded-[4px] border border-border bg-bg-elevated px-2.5 py-1.5 sm:flex">
            {user.avatarUrl ? (
              <div className="relative h-7 w-7 overflow-hidden rounded-full">
                <Image
                  src={user.avatarUrl}
                  alt={`${user.displayName} avatar`}
                  width={28}
                  height={28}
                  className="h-7 w-7 object-cover"
                />
              </div>
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-bg-hover text-[10px] font-semibold text-content-secondary">
                {user.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <span className="text-small font-medium text-content-primary">{user.displayName}</span>
          </div>
        ) : null}

        <label className="flex items-center gap-2 rounded-[4px] border border-border bg-bg-elevated px-3 py-2 text-small text-content-muted">
          <Search size={16} strokeWidth={2} className="text-content-muted" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search PR reports"
            className="w-40 border-0 bg-transparent text-small text-content-primary outline-none placeholder:text-content-muted sm:w-48"
          />
          <span className="ml-1 hidden text-[10px] uppercase tracking-wide text-content-muted sm:block">
            Ctrl+K
          </span>
        </label>

        <button className="relative rounded-[4px] p-2 text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary">
          <Bell size={18} strokeWidth={2} />
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-teal" />
        </button>
      </div>
    </header>
  );
}
