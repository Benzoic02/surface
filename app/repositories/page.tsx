import { redirect } from "next/navigation";
import RepositoriesContent from "@/components/repositories/RepositoriesContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";

export default async function RepositoriesPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <RepositoriesContent
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    />
  );
}
