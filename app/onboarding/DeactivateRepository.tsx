"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeactivateRepository({ repositoryId, fullName }: { repositoryId: number; fullName: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function deactivate() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/github/deactivate-repository", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryId }),
      });
      if (!response.ok) {
        setError("Couldn’t suspend this repository. Please retry.");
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
      <button type="button" onClick={deactivate} disabled={pending} className="text-sm text-content-muted hover:text-content-primary disabled:opacity-60">
        {pending ? "Suspending…" : "Suspend"}
      </button>
      {error ? <p role="alert" className="mt-1 text-xs text-red-300">{fullName}: {error}</p> : null}
    </div>
  );
}
