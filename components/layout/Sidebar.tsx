"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useState, useSyncExternalStore } from "react";
import {
  FolderGit2,
  FileText,
  Settings,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type SidebarUser = {
  displayName: string;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

const SidebarToggleInIcon = ({ className = "" }) => (
  <svg
    viewBox="0 0 64 64"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    fill="currentColor"
  >
    <path d="M50.008,56l-35.989,0c-3.309,0 -5.995,-2.686 -5.995,-5.995l0,-36.011c0,-3.308 2.686,-5.995 5.995,-5.995l35.989,0c3.309,0 5.995,2.687 5.995,5.995l0,36.011c0,3.309 -2.686,5.995 -5.995,5.995Zm-25.984,-4.001l0,-39.999l-9.012,0c-1.65,0 -2.989,1.339 -2.989,2.989l0,34.021c0,1.65 1.339,2.989 2.989,2.989l9.012,0Zm24.991,-39.999l-20.991,0l0,39.999l20.991,0c1.65,0 2.989,-1.339 2.989,-2.989l0,-34.021c0,-1.65 -1.339,-2.989 -2.989,-2.989Z" />
    <path d="M16.024,38.774l6.828,-6.828l-6.828,-6.829l-2.829,2.829l4,4l-4,4l2.829,2.828Z" />
  </svg>
);

const SidebarToggleOutIcon = ({ className = "" }) => (
  <svg
    viewBox="0 0 64 64"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    fill="currentColor"
  >
    <path d="M49.984,56l-35.989,0c-3.309,0 -5.995,-2.686 -5.995,-5.995l0,-36.011c0,-3.308 2.686,-5.995 5.995,-5.995l35.989,0c3.309,0 5.995,2.687 5.995,5.995l0,36.011c0,3.309 -2.686,5.995 -5.995,5.995Zm-25.984,-4.001l0,-39.999l-9.012,0c-1.65,0 -2.989,1.339 -2.989,2.989l0,34.021c0,1.65 1.339,2.989 2.989,2.989l9.012,0Zm24.991,-39.999l-20.991,0l0,39.999l20.991,0c1.65,0 2.989,-1.339 2.989,-2.989l0,-34.021c0,-1.65 -1.339,-2.989 -2.989,-2.989Z" />
    <path d="M19.999,38.774l-6.828,-6.828l6.828,-6.829l2.829,2.829l-4,4l4,4l-2.829,2.828Z" />
  </svg>
);

const DashboardIcon = ({ size = 18, className = "" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M13 12C13 11.4477 13.4477 11 14 11H19C19.5523 11 20 11.4477 20 12V19C20 19.5523 19.5523 20 19 20H14C13.4477 20 13 19.5523 13 19V12Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M4 5C4 4.44772 4.44772 4 5 4H9C9.55228 4 10 4.44772 10 5V12C10 12.5523 9.55228 13 9 13H5C4.44772 13 4 12.5523 4 12V5Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M4 17C4 16.4477 4.44772 16 5 16H9C9.55228 16 10 16.4477 10 17V19C10 19.5523 9.55228 20 9 20H5C4.44772 20 4 19.5523 4 19V17Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M13 5C13 4.44772 13.4477 4 14 4H19C19.5523 4 20 4.44772 20 5V7C20 7.55228 19.5523 8 19 8H14C13.4477 8 13 7.55228 13 7V5Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

const AnalyticsIcon = ({ size = 18, className = "" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M3 3V21"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M21 21H3"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7 16L12.25 10.75L15.75 14.25L21 9"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NAV_ITEMS = [
  { label: "Dashboard", icon: DashboardIcon, href: "/dashboard" },
  { label: "Repositories", icon: FolderGit2, href: "/repositories" },
  { label: "Reports", icon: FileText, href: "/reports" },
  { label: "Analytics", icon: AnalyticsIcon, href: "/analytics" },
  { label: "Settings", icon: Settings, href: "/settings" },
];

const SIDEBAR_STORAGE_KEY = "sidebarExpanded";

function getSidebarExpandedSnapshot() {
  if (typeof window === "undefined") {
    return true;
  }

  const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
  return stored === null ? true : stored === "true";
}

function subscribeToSidebarExpanded(callback: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleStorage = () => callback();
  const handleCustom = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener("surface:sidebar-expanded", handleCustom);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("surface:sidebar-expanded", handleCustom);
  };
}

export default function Sidebar({ user }: { user?: SidebarUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const expanded = useSyncExternalStore(
    subscribeToSidebarExpanded,
    getSidebarExpandedSnapshot,
    () => true,
  );

  const handleNavItemClick = () => {
    // Allow navigation to happen normally.
    // The sidebar state is persisted locally so collapsed mode stays collapsed.
  };

  const handleToggleSidebar = () => {
    if (typeof window === "undefined") {
      return;
    }

    const nextValue = !expanded;
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(nextValue));
    window.dispatchEvent(new Event("surface:sidebar-expanded"));
  };

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();

      if (!error) {
        router.replace("/login");
        return;
      }
    } catch {
      // Preserve the UI and allow the user to retry.
    }

    setSigningOut(false);
  }, [router]);

  return (
    <aside
      className={`flex h-screen flex-shrink-0 flex-col justify-between border-r border-border bg-bg-primary transition-all duration-200 ${
        expanded ? "w-[240px]" : "w-[72px]"
      }`}
    >
      <div>
        <div className="flex items-center gap-3 px-5 py-4">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden">
            <Image
              src="/surface_logo.svg"
              alt="Surface logo"
              width={30}
              height={30}
              className="h-full w-full object-contain"
            />
          </div>
          {expanded && (
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold leading-tight text-content-primary">
                Surface
              </h1>
              <p className="font-mono text-[10px] font-[200] text-teal">by Benzoic AI</p>
            </div>
          )}
        </div>

        <nav className="flex flex-col gap-1 p-3">
          {NAV_ITEMS.map(({ label, icon: Icon, href }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);

            return (
              <Link
                key={label}
                href={href}
                onClick={handleNavItemClick}
                className={`flex items-center gap-3 rounded-[4px] px-3 py-2.5 text-left text-small transition-colors duration-150 ${
                  active
                    ? "bg-bg-elevated text-content-primary"
                    : "text-content-muted hover:bg-bg-hover hover:text-content-secondary"
                }`}
              >
                <Icon
                  size={18}
                  className={`flex-shrink-0 ${active ? "text-teal" : ""}`}
                />
                {expanded && <span>{label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-border p-3">
        {expanded ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-[4px] px-3 py-2">
              <div className="flex h-8 w-8 flex-shrink-0 overflow-hidden rounded-full bg-bg-primary">
                {user?.avatarUrl ? (
                  <Image
                    src={user.avatarUrl}
                    alt={`${user.displayName} avatar`}
                    width={32}
                    height={32}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-bg-hover text-[10px] font-semibold text-content-secondary">
                    {user?.displayName?.slice(0, 2).toUpperCase() || "SU"}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-small font-medium text-content-primary">{user?.displayName || "Surface user"}</p>
                <p className="truncate text-xs text-content-muted">{user?.username ? `@${user.username}` : user?.email || "Authenticated"}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/settings"
                className="rounded-[4px] border border-border bg-bg-secondary px-2 py-1.5 text-[10px] uppercase tracking-wide text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary"
              >
                Profile
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="rounded-[4px] border border-border bg-bg-secondary px-2 py-1.5 text-[10px] uppercase tracking-wide text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {signingOut ? "Signing out" : "Log out"}
              </button>
              <button
                type="button"
                onClick={handleToggleSidebar}
                className="flex items-center justify-center rounded-[4px] px-3 py-2.5 text-small text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary"
              >
                {expanded ? (
                  <SidebarToggleOutIcon className="h-[18px] w-[18px]" />
                ) : (
                  <SidebarToggleInIcon className="h-[18px] w-[18px]" />
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleToggleSidebar}
              className="flex items-center justify-center rounded-[4px] px-3 py-2.5 text-small text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary"
            >
              <SidebarToggleInIcon className="h-[18px] w-[18px]" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
