import type { SearchPage } from "./types";

export const SEARCHABLE_PAGES: SearchPage[] = [
  { id: "page-dashboard", label: "Dashboard", href: "/dashboard", keywords: ["home", "overview", "queue"] },
  { id: "page-repositories", label: "Repositories", href: "/repositories", keywords: ["repos", "github", "codebase"] },
  { id: "page-reports", label: "Reports", href: "/reports", keywords: ["pr", "analysis", "surface report"] },
  { id: "page-analytics", label: "Analytics", href: "/analytics", keywords: ["metrics", "charts", "trends"] },
  { id: "page-settings", label: "Settings", href: "/settings", keywords: ["account", "profile", "github"] },
];
