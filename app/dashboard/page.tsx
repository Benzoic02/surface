import { redirect } from "next/navigation";
import DashboardContent from "@/components/dashboard/DashboardContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";

export default async function DashboardPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return <DashboardContent user={user} />;
}
