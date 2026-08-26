import { redirect } from "next/navigation";
import AnalyticsContent from "@/components/analytics/AnalyticsContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";

export default async function AnalyticsPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <AnalyticsContent
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    />
  );
}
