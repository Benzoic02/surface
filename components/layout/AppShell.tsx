import { ReactNode } from "react";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import type { SidebarUser } from "./Sidebar";
import type { SurfaceRepository } from "@/lib/github/types";

export default function AppShell({
  children,
  user,
  repositories = [],
  selectedRepository = null,
}: {
  children: ReactNode;
  user?: SidebarUser | null;
  repositories?: SurfaceRepository[];
  selectedRepository?: SurfaceRepository | null;
}) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-bg-primary">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar user={user} repositories={repositories} selectedRepository={selectedRepository} />
        <main className="flex-1 overflow-y-auto px-8 py-8">{children}</main>
      </div>
    </div>
  );
}
