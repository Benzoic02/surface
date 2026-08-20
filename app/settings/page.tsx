import Image from "next/image";
import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import { getCurrentUser } from "@/lib/auth/get-current-user";

export default async function SettingsPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const displayName = user.displayName || "User";
  const username = user.username || "github-user";
  const email = user.email || "No email on file";
  const avatarUrl = user.avatarUrl || "/surface_logo.svg";
  const providerLabel = user.provider ? user.provider.charAt(0).toUpperCase() + user.provider.slice(1) : "GitHub";

  return (
    <AppShell
      user={{
        displayName,
        username,
        email,
        avatarUrl,
      }}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-caption uppercase tracking-[0.25em] text-content-muted">Settings</p>
              <h1 className="text-h2 font-semibold text-content-primary">Account settings</h1>
            </div>
            <div className="rounded-[4px] border border-border bg-bg-secondary px-4 py-3 text-small text-content-muted">
              Connected to your authenticated {providerLabel} account.
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="rounded-[4px] border border-border bg-bg-elevated p-5 shadow-card">
            <div className="flex items-center gap-3 border-b border-border pb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-teal/10 text-teal">
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="h-5 w-5">
                  <path d="M19.4 13a7.7 7.7 0 0 1 .1 1.3v.1A7.6 7.6 0 0 1 12 20.5 7.6 7.6 0 0 1 4.5 14.4v-.1a7.7 7.7 0 0 1 .1-1.3L3.8 12a1 1 0 0 1 0-1.4l.8-.8a1 1 0 0 1 1.4 0l.7.7a7 7 0 0 1 9.9 0l.7-.7a1 1 0 0 1 1.4 0l.8.8a1 1 0 0 1 0 1.4l-.8.8Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M12 8.5A3.5 3.5 0 1 1 12 15.5A3.5 3.5 0 0 1 12 8.5Z" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-content-primary">Settings sections</p>
                <p className="text-small text-content-muted">Account overview</p>
              </div>
            </div>
            <nav className="mt-5 flex flex-col gap-2">
              {[
                "Profile",
                "Authentication",
                "Security",
                "Preferences",
              ].map((section) => (
                <button
                  key={section}
                  type="button"
                  className="text-left rounded-[4px] px-3 py-3 text-small text-content-muted transition-colors duration-150 hover:bg-bg-hover hover:text-content-primary"
                >
                  {section}
                </button>
              ))}
            </nav>
          </aside>

          <main className="space-y-6">
            <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Profile</p>
                  <h2 className="mt-2 text-h4 font-semibold text-content-primary">Authenticated GitHub account</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                  Connected with {providerLabel}
                </div>
              </div>

              <div className="mt-6 grid gap-6 lg:grid-cols-[240px_1fr]">
                <div className="space-y-3 rounded-[4px] border border-border bg-bg-secondary p-4">
                  <p className="text-small font-semibold text-content-primary">Profile photo</p>
                  <div className="relative mx-auto h-28 w-28 overflow-hidden rounded-full bg-bg-primary">
                    {avatarUrl ? (
                      <Image
                        src={avatarUrl}
                        alt={`${displayName} avatar`}
                        width={112}
                        height={112}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-bg-hover text-xl font-semibold text-content-primary">
                        {displayName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <p className="text-xs leading-5 text-content-muted">Avatar sourced from your GitHub profile.</p>
                </div>

                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                      <p className="text-small text-content-muted">Display name</p>
                      <p className="mt-2 text-base font-semibold text-content-primary">{displayName}</p>
                    </div>
                    <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                      <p className="text-small text-content-muted">Email address</p>
                      <p className="mt-2 text-base font-semibold text-content-primary">{email}</p>
                    </div>
                  </div>
                  <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                    <p className="text-small text-content-muted">GitHub username</p>
                    <p className="mt-2 text-base font-semibold text-content-primary">@{username}</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Authentication</p>
                  <h2 className="mt-2 text-h4 font-semibold text-content-primary">Provider details</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                  GitHub OAuth session
                </div>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                  <p className="text-small text-content-muted">Authentication provider</p>
                  <p className="mt-2 text-base font-semibold text-content-primary">{providerLabel}</p>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                  <p className="text-small text-content-muted">GitHub profile</p>
                  <p className="mt-2 text-base font-semibold text-content-primary">github.com/{username}</p>
                </div>
              </div>
            </section>

            <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Actions</p>
                  <h2 className="mt-2 text-h4 font-semibold text-content-primary">Account management</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                  GitHub-authenticated Surface account.
                </div>
              </div>
              <div className="mt-6 space-y-4">
                <div className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-muted">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-content-primary">Log out</p>
                      <p>Ends the active Supabase GitHub session for this browser.</p>
                    </div>
                    <a href="/login" className="inline-flex items-center justify-center rounded-[4px] border border-border bg-bg-primary px-4 py-2 text-small text-content-muted transition-colors duration-150 hover:border-rose-400/40 hover:text-rose-500">
                      Log out
                    </a>
                  </div>
                </div>
              </div>
            </section>
          </main>
        </div>
      </div>
    </AppShell>
  );
}
