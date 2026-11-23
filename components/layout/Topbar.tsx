"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import GlobalSearch from "@/components/search/GlobalSearch";
import { createClient } from "@/lib/supabase/client";
import RepositoryContextSwitcher from "@/components/layout/RepositoryContextSwitcher";
import type { SurfaceRepository } from "@/lib/github/types";

type TopbarUser = {
  displayName: string;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

export default function Topbar({
  user,
  repositories = [],
  selectedRepository = null,
}: {
  user?: TopbarUser | null;
  repositories?: SurfaceRepository[];
  selectedRepository?: SurfaceRepository | null;
}) {
  const router = useRouter();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const closeAccountMenu = useCallback(() => {
    setMenuClosing(true);
    window.setTimeout(() => {
      setAccountMenuOpen(false);
      setMenuVisible(false);
      setMenuClosing(false);
    }, 400);
  }, []);

  const handleSignOut = useCallback(async () => {
    closeAccountMenu();
    setSigningOut(true);

    try {
      const { error } = await createClient().auth.signOut();
      if (!error) {
        router.replace("/login");
        return;
      }
    } catch {
      // Keep the action available when sign-out fails.
    }

    setSigningOut(false);
  }, [closeAccountMenu, router]);

  useEffect(() => {
    if (!accountMenuOpen) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        closeAccountMenu();
      }
    };

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, [accountMenuOpen, closeAccountMenu]);

  return (
    <header className="flex h-16 flex-shrink-0 items-center justify-between border-b border-border bg-bg-primary px-6">
      <RepositoryContextSwitcher repositories={repositories} selectedRepository={selectedRepository} />
      <div className="flex items-center gap-2">
        <GlobalSearch />

        <div className="group relative inline-flex">
          <button type="button" aria-label="Notifications" className="relative rounded-[4px] p-2 text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary">
            <Bell size={18} strokeWidth={2} />
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-teal" />
          </button>
          <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-[4px] border border-white/5 bg-[#1d1d1d]/95 px-2 py-1 text-[10px] font-medium tracking-[0.02em] text-content-secondary opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-all duration-200 ease-out group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 invisible translate-y-1">
            Notifications
          </span>
        </div>

        <div className="group relative inline-flex">
          <button type="button" aria-label="Help" className="rounded-[4px] p-2 text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary">
            <img src="/help-alt-svgrepo-com.svg" alt="" aria-hidden="true" className="h-[18px] w-[18px] invert" />
          </button>
          <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-[4px] border border-white/5 bg-[#1d1d1d]/95 px-2 py-1 text-[10px] font-medium tracking-[0.02em] text-content-secondary opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-all duration-200 ease-out group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 invisible translate-y-1">
            Help
          </span>
        </div>

        <div ref={accountMenuRef} className="relative ml-1">
          <button
            type="button"
            aria-label="Open account menu"
            aria-expanded={accountMenuOpen}
            onClick={() => {
              if (accountMenuOpen) {
                closeAccountMenu();
                return;
              }

              setMenuClosing(false);
              setAccountMenuOpen(true);
              requestAnimationFrame(() => setMenuVisible(true));
            }}
            className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[#42f5c8] bg-bg-secondary transition-opacity hover:opacity-85"
          >
            {user?.avatarUrl ? (
              <Image src={user.avatarUrl} alt={`${user.displayName} avatar`} width={36} height={36} className="h-full w-full object-cover" />
            ) : (
              <span className="text-[10px] font-semibold text-content-secondary">{user?.displayName?.slice(0, 2).toUpperCase() || "SU"}</span>
            )}
          </button>

          {accountMenuOpen ? (
            <div
              className={`absolute right-0 top-full z-20 mt-2 w-[252px] rounded-[4px] border border-border bg-[#141414]/95 p-2 shadow-[0_12px_30px_rgba(0,0,0,0.25)] backdrop-blur-xl transition-all duration-400 ease-out ${
                menuClosing || !menuVisible ? "pointer-events-none translate-y-1 opacity-0" : "translate-y-0 opacity-100"
              }`}
            >
              <div className="px-1 pb-2 pt-1">
                <p className="text-[14px] text-content-secondary">{user?.email || user?.username || "Surface user"}</p>
              </div>

              <div className="h-px w-full bg-border/80" />

              <div className="py-1">
                <Link
                  href="/settings"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2 rounded-[4px] px-2 py-1.5 text-[14px] text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-primary"
                >
                  <img src="/profile.svg" alt="" aria-hidden="true" className="h-4 w-4 brightness-0 invert-[0.72]" />
                  <span>Account</span>
                </Link>
                <Link
                  href="https://docs.surface.run/"
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2 rounded-[4px] px-2 py-1.5 text-[14px] text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-primary"
                >
                  <img src="/docs-svgrepo-com.svg" alt="" aria-hidden="true" className="h-4 w-4 brightness-0 invert-[0.72]" />
                  <span>Docs</span>
                </Link>
              </div>

              <div className="mt-1 pb-1.5">
                <button
                  type="button"
                  className="w-full rounded-[4px] border border-[#42F5C8] bg-[#008966] px-3 py-2 text-center text-[14px] font-bold text-white"
                >
                  Upgrade to Pro
                </button>
              </div>

              <div className="h-px w-full bg-border/80" />

              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="mt-2 flex w-full items-center justify-start rounded-[4px] px-2 py-1.5 text-left text-[14px] text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{signingOut ? "Signing out" : "Log out"}</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
