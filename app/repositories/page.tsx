import { redirect } from "next/navigation";
import RepositoriesContent from "@/components/repositories/RepositoriesContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";

export default async function RepositoriesPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const result = await getAuthenticatedGitHubData();

  return (
    <RepositoriesContent
      data={result.data}
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    />
  );
}
