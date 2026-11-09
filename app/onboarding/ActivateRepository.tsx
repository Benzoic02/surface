"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ActivateRepository({ repositoryId, fullName }: { repositoryId: number; fullName: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function activate() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/github/activate-repository", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        const messages: Record<string, string> = {
          permission_required: "Surface needs the GitHub App permission “Pull requests: Read”. Update the App permissions, then try again.",
          repository_limit_reached: "You’ve reached your plan’s active repository limit. Upgrade your plan or deactivate another repository.",
          installation_scope_exceeds_plan: "This installation includes more repositories than your plan allows. Update repository access on GitHub, then try again.",
          repository_access_unavailable: "Surface couldn’t verify access to this repository’s pull requests and changed files.",
          repository_not_installed: "This repository is no longer included in the GitHub App installation.",
        };
        setError(messages[result.error ?? ""] ?? "Repository setup failed. Please retry.");
        return;
      }
      router.refresh();
    } catch {
      setError("Surface couldn’t reach the server. Please retry.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={activate}
        disabled={pending}
        className="inline-flex items-center rounded-[4px] bg-teal px-3 py-2 text-sm font-semibold text-black transition hover:bg-teal/90 disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? "Verifying access…" : "Connect repository"}
      </button>
      {error ? <p role="alert" className="mt-2 max-w-md text-sm text-red-300">{fullName}: {error}</p> : null}
    </div>
  );
}
