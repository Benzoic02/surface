import { ReactNode } from "react";
import Sidebar, { type SidebarUser } from "./Sidebar";
import Topbar from "./Topbar";

export default function AppShell({
  children,
  user,
}: {
  children: ReactNode;
  user?: SidebarUser | null;
}) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-bg-primary">
      <Sidebar user={user} />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar user={user} />
        <main className="flex-1 overflow-y-auto px-8 py-8">{children}</main>
      </div>
    </div>
  );
}
