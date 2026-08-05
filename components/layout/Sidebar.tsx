"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  FolderGit2,
  FileText,
  Settings,
} from "lucide-react";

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

const AnalyticsIcon = ({ size = 18, strokeWidth = 2, className = "" }) => (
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
  { label: "Dashboard", icon: LayoutDashboard, href: "/" },
  { label: "Repositories", icon: FolderGit2, href: "/repositories" },
  { label: "Reports", icon: FileText, href: "/reports" },
  { label: "Analytics", icon: AnalyticsIcon, href: "/analytics" },
  { label: "Settings", icon: Settings, href: "/settings" },
];

const getInitialSidebarExpanded = () => {
  if (typeof window === "undefined") {
    return true;
  }

  const stored = window.localStorage.getItem("sidebarExpanded");
  return stored !== null ? stored === "true" : true;
};

export default function Sidebar() {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(getInitialSidebarExpanded);

  useEffect(() => {
    window.localStorage.setItem("sidebarExpanded", expanded.toString());
  }, [expanded]);

  const handleNavItemClick = () => {
    // Allow navigation to happen normally.
    // The sidebar state is persisted locally so collapsed mode stays collapsed.
  };

  const handleToggleSidebar = () => {
    setExpanded((current) => !current);
  };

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
                  strokeWidth={2}
                  className={`flex-shrink-0 ${active ? "text-teal" : ""}`}
                />
                {expanded && <span>{label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-border p-3">
        <div className="flex items-center justify-between">
          {expanded && (
            <div className="flex items-center gap-3 rounded-[4px] px-3 py-2">
              <div className="flex h-8 w-8 flex-shrink-0 overflow-hidden rounded-full bg-bg-primary">
                <Image
                  src="/profile-photo.png"
                  alt="Profile photo"
                  width={768}
                  height={768}
                  className="h-full w-full object-cover"
                  style={{ imageRendering: "pixelated" }}
                  unoptimized
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-small font-medium text-content-primary">Sushant B.</p>
                <p className="truncate text-xs text-content-muted">Admin</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleToggleSidebar}
            className="ml-auto flex items-center justify-center rounded-[4px] px-3 py-2.5 text-small text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-secondary"
          >
            {expanded ? (
              <SidebarToggleOutIcon className="h-[18px] w-[18px]" />
            ) : (
              <SidebarToggleInIcon className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
