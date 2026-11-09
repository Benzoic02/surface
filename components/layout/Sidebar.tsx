"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  FolderGit2,
  FileText,
  Github,
  Settings,
} from "lucide-react";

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
  { label: "GitHub access", icon: Github, href: "/onboarding?manage=1" },
  { label: "Settings", icon: Settings, href: "/settings" },
];

const SIDEBAR_MODE_KEY = "sidebarMode";
type SidebarMode = "expanded" | "collapsed" | "hover";

function getSidebarModeSnapshot(): SidebarMode {
  if (typeof window === "undefined") {
    return "collapsed";
  }

  const stored = window.localStorage.getItem(SIDEBAR_MODE_KEY);
  if (stored === "expanded" || stored === "collapsed" || stored === "hover") {
    return stored;
  }

  return "hover";
}

function subscribeToSidebarMode(callback: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleStorage = () => callback();
  const handleCustom = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener("surface:sidebar-mode", handleCustom);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("surface:sidebar-mode", handleCustom);
  };
}

export default function Sidebar() {
  const pathname = usePathname();
  const sidebarMode = useSyncExternalStore(
    subscribeToSidebarMode,
    getSidebarModeSnapshot,
    () => "hover",
  );
  const [isHoveringSidebar, setIsHoveringSidebar] = useState(false);
  const [showSidebarControl, setShowSidebarControl] = useState(false);
  const [sidebarControlVisible, setSidebarControlVisible] = useState(false);
  const [sidebarControlClosing, setSidebarControlClosing] = useState(false);
  const sidebarControlRef = useRef<HTMLDivElement>(null);

  const closeSidebarControl = useCallback(() => {
    setSidebarControlClosing(true);
    window.setTimeout(() => {
      setShowSidebarControl(false);
      setSidebarControlVisible(false);
      setSidebarControlClosing(false);
    }, 400);
  }, []);

  useEffect(() => {
    if (!showSidebarControl) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (sidebarControlRef.current && !sidebarControlRef.current.contains(event.target as Node)) {
        closeSidebarControl();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [closeSidebarControl, showSidebarControl]);

  const expanded = sidebarMode === "expanded" || (sidebarMode === "hover" && isHoveringSidebar);

  const setSidebarMode = (mode: SidebarMode) => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(SIDEBAR_MODE_KEY, mode);
    window.dispatchEvent(new Event("surface:sidebar-mode"));
    closeSidebarControl();
  };

  const handleNavItemClick = () => {
    // Allow navigation to happen normally.
    // The sidebar state is persisted locally so collapsed mode stays collapsed.
  };

  const handleToggleSidebar = () => {
    const nextMode = sidebarMode === "expanded" ? "collapsed" : "expanded";
    setSidebarMode(nextMode);
  };

  const handleSidebarMouseEnter = () => {
    if (sidebarMode === "hover") {
      setIsHoveringSidebar(true);
    }
  };

  const handleSidebarMouseLeave = () => {
    if (sidebarMode === "hover") {
      setIsHoveringSidebar(false);
    }
  };

  return (
    <aside
      onMouseEnter={handleSidebarMouseEnter}
      onMouseLeave={handleSidebarMouseLeave}
      className={`flex h-screen flex-shrink-0 flex-col justify-between border-r border-border bg-bg-primary transition-all duration-400 ease-out ${
        expanded ? "w-[240px]" : "w-[72px]"
      }`}
    >
      <div>
        <div className="flex items-center gap-3 px-5 py-4">
          <div className="flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center overflow-hidden">
            <Image
              src="/surface_logo.svg"
              alt="Surface logo"
              width={28}
              height={28}
              className="h-full w-full object-contain"
            />
          </div>
          {expanded && (
            <div className="min-w-0 flex-1">
              <h1 className="font-mono text-xl font-bold leading-tight text-content-primary">
                Surface
              </h1>
              <p className="font-mono text-[10px] font-[200] text-teal">by Benzoic AI</p>
            </div>
          )}
        </div>

        <nav className="flex flex-col gap-1 p-3">
          {NAV_ITEMS.map(({ label, icon: Icon, href }) => {
            const route = href.split("?")[0];
            const active = route === "/" ? pathname === "/" : pathname.startsWith(route);

            return (
              <Link
                key={label}
                href={href}
                onClick={handleNavItemClick}
                className={`group relative flex items-center gap-3 rounded-[4px] px-3 py-2.5 text-left text-small transition-colors duration-150 ${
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
                {sidebarMode === "collapsed" && (
                  <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-[4px] border border-white/5 bg-[#1d1d1d]/95 px-2 py-1 text-[10px] font-medium tracking-[0.02em] text-content-secondary opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-all duration-200 ease-out invisible -translate-x-1 group-hover:visible group-hover:translate-x-0 group-hover:opacity-100">
                    {label}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="relative border-t border-border p-3">
        <div className="flex justify-start">
          <div className="group relative inline-flex">
            <button
              type="button"
              onClick={() => {
                if (showSidebarControl) {
                  closeSidebarControl();
                  return;
                }

                setSidebarControlClosing(false);
                setShowSidebarControl(true);
                requestAnimationFrame(() => setSidebarControlVisible(true));
              }}
              className="flex items-center justify-center rounded-[4px] p-2 text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary"
              aria-label="Sidebar control"
            >
              {expanded ? (
                <SidebarToggleOutIcon className="h-[18px] w-[18px]" />
              ) : (
                <SidebarToggleInIcon className="h-[18px] w-[18px]" />
              )}
            </button>
            {sidebarMode === "collapsed" && (
              <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-[4px] border border-white/5 bg-[#1d1d1d]/95 px-2 py-1 text-[10px] font-medium tracking-[0.02em] text-content-secondary opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-all duration-200 ease-out invisible -translate-x-1 group-hover:visible group-hover:translate-x-0 group-hover:opacity-100">
                Sidebar control
              </span>
            )}
          </div>
        </div>

        {showSidebarControl ? (
          <div
            ref={sidebarControlRef}
              className={`absolute bottom-14 left-3 w-[180px] rounded-[4px] border border-border bg-[#141414]/95 p-2 shadow-[0_12px_30px_rgba(0,0,0,0.25)] backdrop-blur-xl transition-all duration-400 ease-out ${
                sidebarControlClosing || !sidebarControlVisible ? "pointer-events-none translate-y-1 opacity-0" : "translate-y-0 opacity-100"
              }`}
          >
            <div className="mb-2 px-1 text-[13px] font-medium text-content-secondary">Sidebar control</div>

            <div className="space-y-1">
              {[
                { label: "Expanded", value: "expanded" },
                { label: "Collapsed", value: "collapsed" },
                { label: "Expand on hover", value: "hover" },
              ].map(({ label, value }) => {
                const checked = sidebarMode === value;

                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setSidebarMode(value as SidebarMode)}
                    className={`flex w-full items-center gap-3 rounded-[4px] px-2 py-2 text-left text-[14px] transition-colors duration-150 ${
                      checked ? "bg-bg-hover text-content-primary" : "text-content-muted hover:bg-bg-hover hover:text-content-primary"
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full border ${
                        checked ? "border-teal bg-teal" : "border-content-muted bg-transparent"
                      }`}
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
