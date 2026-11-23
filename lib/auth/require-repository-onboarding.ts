import "server-only";

import { redirect } from "next/navigation";

import { getOnboardingStatus } from "@/lib/github/onboarding";

export async function requireRepositoryOnboarding(userId: string) {
  const status = await getOnboardingStatus(userId);
  if (!status.complete) redirect("/onboarding");
  return status;
}
