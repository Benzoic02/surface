import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import SettingsContent from "@/components/settings/SettingsContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";

export default async function SettingsPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <AppShell
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    >
      <SettingsContent user={user} />
    </AppShell>
  );
}
