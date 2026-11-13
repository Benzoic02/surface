"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { GitHubConnecting } from "@/components/auth/GithubConnecting";
import { GitHubConnect } from "@/components/auth/GithubConnect";
import { GitHubError } from "@/components/auth/GithubError";
import { GitHubReady } from "@/components/auth/GitHubReady";
import { createClient } from "@/lib/supabase/client";
import { getAppOrigin } from "@/lib/url/origin";

export const dynamic = "force-dynamic";

const STATES = {
  login: "login",
  connecting: "connecting",
  connect: "connect",
  ready: "ready",
  error: "error",
} as const;

type AuthState = (typeof STATES)[keyof typeof STATES];

export default function LoginPage() {
  const router = useRouter();
  const [authState, setAuthState] = useState<AuthState>(STATES.login);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const loginInFlight = useRef(false);

  useEffect(() => {
    let isMounted = true;

    const redirectIfSignedIn = async () => {
      try {
        const requiresGitHubReauth = new URLSearchParams(window.location.search).get("reason") === "github_reauth";
        if (requiresGitHubReauth) {
          setLoginNotice("Your GitHub session needs to be refreshed. Sign in again to continue.");
        }

        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!isMounted) {
          return;
        }

        if (session && !requiresGitHubReauth) {
          router.replace("/dashboard");
        }
      } catch {
      }
    };

    void redirectIfSignedIn();

    return () => {
      isMounted = false;
    };
  }, [router]);

  const handleGitHubLogin = useCallback(async () => {
    if (loginInFlight.current) {
      return;
    }

    loginInFlight.current = true;
    setAuthState(STATES.connecting);

    try {
      const supabase = createClient();
      const redirectTo = `${getAppOrigin(window.location.origin)}/auth/callback`;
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
    } finally {
      loginInFlight.current = false;
    }
  }, []);

  const handleGitHubAppInstall = useCallback(() => {
    window.location.assign("/api/github/install");
  }, []);

  const visibleContent = useMemo(() => {
    switch (authState) {
      case STATES.connecting:
        return (
          <GitHubConnecting
            onNext={handleGitHubAppInstall}
            onCancel={() => setAuthState(STATES.login)}
          />
        );
      case STATES.connect:
        return (
          <GitHubConnect
            onConnect={handleGitHubAppInstall}
            onContinueWithout={() => setAuthState(STATES.ready)}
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
          return <LoginScreen onContinue={handleGitHubLogin} notice={loginNotice} />;
    }
  }, [authState, handleGitHubAppInstall, handleGitHubLogin, loginNotice, router]);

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
