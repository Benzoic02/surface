"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { GitHubConnecting } from "@/components/auth/GithubConnecting";
import { GitHubConnect } from "@/components/auth/GithubConnect";
import { GitHubError } from "@/components/auth/GithubError";
import { GitHubReady } from "@/components/auth/GitHubReady";
import { RepositorySelector } from "@/components/auth/RepositorySelector";
import { createClient } from "@/lib/supabase/client";
import { normalizeAppOrigin } from "@/lib/url/origin";

const STATES = {
  login: "login",
  connecting: "connecting",
  connect: "connect",
  repositorySelector: "repositorySelector",
  ready: "ready",
  error: "error",
} as const;

type AuthState = (typeof STATES)[keyof typeof STATES];

export default function LoginPage() {
  const router = useRouter();
  const [authState, setAuthState] = useState<AuthState>(STATES.login);
  const [selectedRepos, setSelectedRepos] = useState<string[]>(["api-server"]);

  useEffect(() => {
    let isMounted = true;

    const redirectIfSignedIn = async () => {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!isMounted) {
        return;
      }

      if (session) {
        router.replace("/dashboard");
      }
    };

    void redirectIfSignedIn();

    return () => {
      isMounted = false;
    };
  }, [router]);

  const handleGitHubLogin = useCallback(async () => {
    setAuthState(STATES.connecting);

    try {
      const supabase = createClient();
      const redirectTo = `${normalizeAppOrigin(window.location.origin)}/auth/callback`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo,
          scopes: "read:user user:email repo read:org",
        },
      });

      if (error) {
        setAuthState(STATES.error);
      }
    } catch {
      setAuthState(STATES.error);
    }
  }, []);

  const visibleContent = useMemo(() => {
    switch (authState) {
      case STATES.connecting:
        return (
          <GitHubConnecting
            onNext={() => setAuthState(STATES.connect)}
            onCancel={() => setAuthState(STATES.login)}
          />
        );
      case STATES.connect:
        return (
          <GitHubConnect
            onConnect={() => setAuthState(STATES.repositorySelector)}
            onContinueWithout={() => setAuthState(STATES.ready)}
          />
        );
      case STATES.repositorySelector:
        return (
          <RepositorySelector
            selected={selectedRepos}
            onToggle={(repoName) => {
              setSelectedRepos((current) =>
                current.includes(repoName)
                  ? current.filter((item) => item !== repoName)
                  : [...current, repoName],
              );
            }}
            onSelectAll={() => {
              setSelectedRepos((current) =>
                current.length === 3 ? [] : ["api-server", "web-frontend", "mobile-app"],
              );
            }}
            onContinue={() => setAuthState(STATES.ready)}
          />
        );
      case STATES.ready:
        return <GitHubReady onContinue={() => router.push("/dashboard")} />;
      case STATES.error:
        return (
          <GitHubError
            onRetry={() => setAuthState(STATES.connecting)}
            onBack={() => setAuthState(STATES.login)}
          />
        );
      default:
        return <LoginScreen onContinue={handleGitHubLogin} />;
    }
  }, [authState, handleGitHubLogin, router, selectedRepos]);

  return (
    <main className="login-grid-background grid min-h-screen place-items-center bg-bg-primary px-4 py-6 text-content-secondary sm:px-5">
      <div className="relative z-10 w-full">
        <div className="mx-auto max-w-4xl">
          {visibleContent}
        </div>
      </div>
    </main>
  );
}
