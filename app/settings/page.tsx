import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import SettingsContent from "@/components/settings/SettingsContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requireRepositoryOnboarding } from "@/lib/auth/require-repository-onboarding";
import { getBillingSnapshot } from "@/lib/billing/entitlements";

export default async function SettingsPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  await requireRepositoryOnboarding(user.id);
  const billing = await getBillingSnapshot(user.id);

  return (
    <AppShell
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    >
      <SettingsContent user={user} billing={billing} />
    </AppShell>
  );
}
