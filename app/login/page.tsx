"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { GitHubConnecting } from "@/components/auth/GithubConnecting";
import { GitHubConnect } from "@/components/auth/GithubConnect";
import { GitHubError } from "@/components/auth/GithubError";
import { GitHubReady } from "@/components/auth/GitHubReady";
import { createClient, getBrowserSupabaseConfigurationError } from "@/lib/supabase/client";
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
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const loginInFlight = useRef(false);

  useEffect(() => {
    let isMounted = true;

    const redirectIfSignedIn = async () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const requiresGitHubReauth = searchParams.get("reason") === "github_reauth";
        if (requiresGitHubReauth) {
          setLoginNotice("Your GitHub session needs to be refreshed. Sign in again to continue.");
        }

        if (searchParams.has("error")) {
          setAuthErrorMessage("GitHub sign-in could not be completed. Please try again.");
          setAuthState(STATES.error);
          return;
        }

        if (getBrowserSupabaseConfigurationError()) {
          return;
        }

        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!isMounted) {
          return;
        }

        if (session) {
          if (searchParams.get("connect") === "github") {
            setAuthState(STATES.connect);
          } else if (!requiresGitHubReauth) {
            router.replace("/dashboard");
          }
        }
      } catch (error) {
        console.error("Unable to restore the existing Supabase session", {
          error: error instanceof Error ? error.message : String(error),
        });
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
    setAuthErrorMessage(null);
    setAuthState(STATES.connecting);

    try {
      const configurationError = getBrowserSupabaseConfigurationError();
      if (configurationError) {
        setAuthErrorMessage(configurationError);
        setAuthState(STATES.error);
        return;
      }

      const supabase = createClient();
      const redirectTo = `${getAppOrigin(window.location.origin)}/auth/callback`;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo,
          scopes: "read:user user:email repo read:org",
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        console.error("GitHub OAuth sign-in request failed", { error: error.message });
        setAuthErrorMessage("GitHub sign-in could not be started. Please try again.");
        setAuthState(STATES.error);
        return;
      }

      if (!data.url) {
        console.error("GitHub OAuth sign-in did not return an authorization URL");
        setAuthErrorMessage("GitHub sign-in could not be started. Please try again.");
        setAuthState(STATES.error);
        return;
      }

      window.location.href = data.url;
    } catch (error) {
      console.error("Unable to start GitHub OAuth sign-in", {
        error: error instanceof Error ? error.message : String(error),
      });
      setAuthErrorMessage("GitHub sign-in could not be started. Please try again.");
      setAuthState(STATES.error);
    } finally {
      loginInFlight.current = false;
    }
  }, []);

  const handleGitHubAppInstall = useCallback(() => {
    const installUrl = new URL("/api/github/install", window.location.origin);
    window.location.assign(installUrl.toString());
  }, []);

  const visibleContent = useMemo(() => {
    switch (authState) {
      case STATES.connecting:
        return (
          <GitHubConnecting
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
            message={authErrorMessage}
            onRetry={handleGitHubLogin}
            onBack={() => {
              setAuthErrorMessage(null);
              setAuthState(STATES.login);
            }}
          />
        );
      default:
        return <LoginScreen onContinue={handleGitHubLogin} notice={loginNotice} />;
    }
  }, [authErrorMessage, authState, handleGitHubAppInstall, handleGitHubLogin, loginNotice, router]);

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
