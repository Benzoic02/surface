import AppShell from "@/components/layout/AppShell";
import Image from "next/image";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  LogOut,
  Lock,
  Mail,
  Settings as SettingsIcon,
  Shield,
  Sparkles,
  User,
} from "lucide-react";

const profilePhotoSrc = "/profile-photo.png";

const CameraPlusIcon = ({ className = "" }: { className?: string }) => (
  <svg
    viewBox="0 0 22 22"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M166,3855 L168,3855 L168,3857 L166,3857 L166,3859 L164,3859 L164,3857 L162,3857 L162,3855 L164,3855 L164,3853 L166,3853 L166,3855 Z M174,3854.5 C172.897,3854.5 172,3853.603 172,3852.5 C172,3851.397 172.897,3850.5 174,3850.5 C175.103,3850.5 176,3851.397 176,3852.5 C176,3853.603 175.103,3854.5 174,3854.5 L174,3854.5 Z M174,3848.5 C171.791,3848.5 170,3850.291 170,3852.5 C170,3854.709 171.791,3856.5 174,3856.5 C176.209,3856.5 178,3854.709 178,3852.5 C178,3850.291 176.209,3848.5 174,3848.5 L174,3848.5 Z M171,3843 L177,3843 L177,3841 L171,3841 L171,3843 Z M183,3843 L183,3841 L181,3841 L181,3843 L179,3843 L179,3839 L169,3839 L169,3843 L164,3843 L164,3851 L166,3851 L166,3845 L182,3845 L182,3855 L180,3855 L180,3857 L184,3857 L184,3843 L183,3843 Z"
      fill="currentColor"
      transform="translate(-162 -3839)"
    />
  </svg>
);

const inputStyles =
  "w-full rounded-[4px] border border-border bg-bg-primary px-3 py-2 text-small text-content-primary outline-none transition-all duration-150 focus:border-teal focus:ring-2 focus:ring-teal/20";

export default function SettingsPage() {
  return (
    <AppShell>
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-caption uppercase tracking-[0.25em] text-content-muted">Settings</p>
              <h1 className="text-h2 font-semibold text-content-primary">Account settings</h1>
            </div>
            <div className="rounded-[4px] border border-border bg-bg-secondary px-4 py-3 text-small text-content-muted">
              Control your profile, security, preferences, billing, and sign-out options.
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="rounded-[4px] border border-border bg-bg-elevated p-5 shadow-card">
            <div className="flex items-center gap-3 border-b border-border pb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-teal/10 text-teal">
                <SettingsIcon size={20} />
              </div>
              <div>
                <p className="text-sm font-semibold text-content-primary">Settings sections</p>
                <p className="text-small text-content-muted">Jump to the section you need.</p>
              </div>
            </div>
            <nav className="mt-5 flex flex-col gap-2">
              {[
                "Account",
                "Security",
                "Preferences",
                "Subscription",
                "Actions",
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
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Personal info</p>
                  <h2 className="mt-2 text-h4 font-semibold text-content-primary">Account details</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                  Edit your name, email, username, and profile photo.
                </div>
              </div>

              <div className="mt-6 grid gap-6 lg:grid-cols-[240px_1fr]">
                <div className="space-y-3 rounded-[4px] border border-border bg-bg-secondary p-4">
                  <p className="text-small font-semibold text-content-primary">Profile photo</p>
                  <div className="relative mx-auto h-28 w-28 overflow-hidden rounded-full bg-bg-primary">
                    <Image
                      src={profilePhotoSrc}
                      alt="Profile preview"
                      width={768}
                      height={768}
                      className="h-full w-full object-cover"
                      style={{ imageRendering: "pixelated" }}
                      unoptimized
                    />
                    <div className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-black/0 to-black/10" />
                  </div>
                  <button className="inline-flex w-full items-center justify-center rounded-[4px] border border-border bg-bg-primary px-3 py-2 text-small text-content-primary transition-colors duration-150 hover:bg-bg-hover">
                    <CameraPlusIcon className="mr-2 h-4 w-4" />
                    Upload photo
                  </button>
                  <p className="text-xs leading-5 text-content-muted">PNG, JPG, up to 5MB.</p>
                </div>

                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="space-y-2 text-small text-content-primary">
                      Full name
                      <input className={inputStyles} defaultValue="Sushant Babbar" />
                    </label>
                    <label className="space-y-2 text-small text-content-primary">
                      Email address
                      <input className={inputStyles} type="email" defaultValue="sushant.babbar@example.com" />
                    </label>
                  </div>
                  <label className="space-y-2 text-small text-content-primary">
                    Username
                    <input className={inputStyles} defaultValue="sushant b." />
                  </label>
                  <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                    <button className="inline-flex items-center justify-center rounded-[4px] bg-teal px-4 py-2 text-small font-semibold text-black transition-colors duration-150 hover:bg-teal/90">
                      Save changes
                    </button>
                    <button className="inline-flex items-center justify-center rounded-[4px] border border-border bg-bg-secondary px-4 py-2 text-small text-content-muted transition-colors duration-150 hover:border-teal/30 hover:text-content-primary">
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Security</p>
                  <h2 className="mt-2 text-h4 font-semibold text-content-primary">Password settings</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                  Keep your account secure with a strong password.
                </div>
              </div>

              <div className="mt-6 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-2 text-small text-content-primary">
                    Current password
                    <input className={inputStyles} type="password" placeholder="••••••••" />
                  </label>
                  <label className="space-y-2 text-small text-content-primary">
                    New password
                    <input className={inputStyles} type="password" placeholder="••••••••" />
                  </label>
                </div>
                <label className="space-y-2 text-small text-content-primary">
                  Confirm new password
                  <input className={inputStyles} type="password" placeholder="••••••••" />
                </label>
                <div className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-muted">
                  Password must be at least 8 characters and include a mix of letters and numbers.
                </div>
                <div className="flex justify-end">
                  <button className="inline-flex items-center justify-center rounded-[4px] bg-teal px-4 py-2 text-small font-semibold text-black transition-colors duration-150 hover:bg-teal/90">
                    Update password
                  </button>
                </div>
              </div>
            </section>

            <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Preferences</p>
                  <h2 className="mt-2 text-h4 font-semibold text-content-primary">Notification preferences</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                  Configure your communication preferences.
                </div>
              </div>

              <div className="mt-6 grid gap-4">
                {[
                  {
                    label: "Weekly summary",
                    description: "Receive a weekly email summary of activity.",
                  },
                  {
                    label: "Product updates",
                    description: "Get notified about new features and releases.",
                  },
                  {
                    label: "Security alerts",
                    description: "Receive alerts for important account activity.",
                  },
                ].map((option) => (
                  <div key={option.label} className="flex flex-col gap-2 rounded-[4px] border border-border bg-bg-secondary p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-content-primary">{option.label}</p>
                      <p className="text-small text-content-muted">{option.description}</p>
                    </div>
                    <div className="relative inline-flex h-6 w-11 items-center rounded-full bg-bg-primary">
                      <span className="absolute left-1 h-4 w-4 rounded-full bg-white shadow-sm" />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Subscription</p>
                  <h2 className="mt-2 text-h4 font-semibold text-content-primary">Billing & plan</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                  Manage your plan and billing details.
                </div>
              </div>

              <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_280px]">
                <div className="space-y-4 rounded-[4px] border border-border bg-bg-secondary p-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-content-muted">Current plan</p>
                      <p className="mt-1 text-xl font-semibold text-content-primary">Growth</p>
                    </div>
                    <span className="rounded-full bg-teal/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-teal">
                      Annual
                    </span>
                  </div>
                  <p className="text-small text-content-muted">Includes all premium features, team analytics, and priority support.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-[4px] border border-border bg-bg-primary p-4 text-small">
                      <p className="text-content-muted">Next invoice</p>
                      <p className="mt-2 font-semibold text-content-primary">June 3, 2026</p>
                    </div>
                    <div className="rounded-[4px] border border-border bg-bg-primary p-4 text-small">
                      <p className="text-content-muted">Seats</p>
                      <p className="mt-2 font-semibold text-content-primary">12</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-[4px] border border-border bg-bg-secondary p-5">
                  <div className="flex items-center gap-3 text-small text-content-muted">
                    <CreditCard size={18} />
                    <span>Annual billing with full access to core features.</span>
                  </div>
                  <div className="mt-6 space-y-3">
                    <button className="inline-flex w-full items-center justify-center rounded-[4px] bg-teal px-4 py-2 text-small font-semibold text-black transition-colors duration-150 hover:bg-teal/90">
                      Manage subscription
                    </button>
                    <button className="inline-flex w-full items-center justify-center rounded-[4px] border border-border bg-bg-primary px-4 py-2 text-small text-content-muted transition-colors duration-150 hover:border-teal/30 hover:text-content-primary">
                      Change plan
                    </button>
                  </div>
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
                  Sign out or review account recovery options.
                </div>
              </div>
              <div className="mt-6 space-y-4">
                <div className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-muted">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-content-primary">Log out of all devices</p>
                      <p>End active sessions across every browser and device.</p>
                    </div>
                    <button className="inline-flex items-center justify-center rounded-[4px] border border-border bg-bg-primary px-4 py-2 text-small text-content-muted transition-colors duration-150 hover:border-rose-400/40 hover:text-rose-500">
                      <LogOut size={16} className="mr-2" />
                      Log out
                    </button>
                  </div>
                </div>

                <div className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-muted">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-content-primary">Account recovery</p>
                      <p>Review your recovery email and multifactor options.</p>
                    </div>
                    <button className="inline-flex items-center justify-center rounded-[4px] bg-bg-primary px-4 py-2 text-small text-content-primary transition-colors duration-150 hover:bg-bg-hover">
                      Review recovery
                    </button>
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
