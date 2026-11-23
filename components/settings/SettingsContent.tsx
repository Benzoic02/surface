"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import type { AuthenticatedUser } from "@/lib/auth/get-current-user";
import { BILLING_PLANS, type BillingPlan } from "@/lib/billing/plans";
import type { BillingSnapshot } from "@/lib/billing/entitlements";

type SettingsSection = "profile" | "billing" | "authentication" | "security" | "github" | "danger";
type SettingsIconName = SettingsSection;
type BillingCycle = "monthly" | "yearly";
type WorkRole = string;
type GitHubConnectionStatus = {
  connected: boolean;
  installation: { exists: boolean; installationId: string | null; accountLogin: string | null; accountType: "User" | "Organization" | null; repositorySelection: "all" | "selected" | null; active: boolean };
  repositories: { count: number; accessible: number; surfaceSynced: number };
  webhook: { configuredInApp: boolean | null; lastReceivedAt: string | null; lastEventType: string | null; lastDeliveryId: string | null; lastProcessingStatus: string | null; lastFailureReason: string | null };
  analysis: { lastJobAt: string | null; lastCompletedAt: string | null; lastRepository: string | null; lastPrNumber: number | null; lastHeadSha: string | null };
};

type SectionNavItem = {
  id: SettingsSection;
  title: string;
  icon: SettingsIconName;
};

const ACCOUNT_SECTIONS: SectionNavItem[] = [
  { id: "profile", title: "Profile", icon: "profile" },
  { id: "billing", title: "Billing", icon: "billing" },
  { id: "authentication", title: "Authentication", icon: "authentication" },
  { id: "security", title: "Security", icon: "security" },
];

const INTEGRATION_SECTIONS: SectionNavItem[] = [{ id: "github", title: "GitHub", icon: "github" }];
const DANGER_SECTIONS: SectionNavItem[] = [{ id: "danger", title: "Danger zone", icon: "danger" }];

const WORK_ROLE_GROUPS: Array<{ label: string; options: Array<{ value: string; label: string }> }> = [
  {
    label: "Software Engineering",
    options: [
      { value: "software-engineer-full-stack-developer", label: "Software Engineer / Full-Stack Developer" },
      { value: "frontend-backend-engineer", label: "Frontend / Backend Engineer" },
      { value: "mobile-app-developer", label: "Mobile App Developer (iOS / Android)" },
      { value: "game-developer", label: "Game Developer" },
      { value: "embedded-systems-firmware-developer", label: "Embedded Systems / Firmware Developer" },
    ],
  },
  {
    label: "AI, Data & Analytics",
    options: [
      { value: "ai-ml-engineer", label: "AI / ML Engineer" },
      { value: "data-scientist-data-engineer", label: "Data Scientist / Data Engineer" },
      { value: "prompt-engineer", label: "Prompt Engineer" },
      { value: "quantitative-analyst-data-analyst", label: "Quantitative Analyst / Data Analyst" },
    ],
  },
  {
    label: "DevOps, Infrastructure & Security",
    options: [
      { value: "devops-site-reliability-engineer", label: "DevOps / Site Reliability Engineer (SRE)" },
      { value: "cloud-infrastructure-engineer", label: "Cloud Infrastructure Engineer" },
      { value: "cybersecurity-analyst-security-researcher", label: "Cybersecurity Analyst / Security Researcher (Ethical Hacker)" },
      { value: "systems-administrator", label: "Systems Administrator" },
    ],
  },
  {
    label: "Product, Design & Content",
    options: [
      { value: "technical-product-manager-product-owner", label: "Technical Product Manager / Product Owner" },
      { value: "ux-ui-designer-design-system-engineer", label: "UX/UI Designer / Design System Engineer" },
      { value: "technical-writer-documentation-specialist", label: "Technical Writer / Documentation Specialist" },
      { value: "open-source-maintainer-community-manager", label: "Open Source Maintainer / Community Manager" },
    ],
  },
  {
    label: "Executive, Business & Operations",
    options: [
      { value: "cto-vp-engineering", label: "CTO / VP of Engineering" },
      { value: "engineering-manager-tech-lead", label: "Engineering Manager / Tech Lead" },
      { value: "enterprise-it-administrator", label: "Enterprise IT Administrator" },
      { value: "developer-relations-developer-advocate", label: "Developer Relations (DevRel) / Developer Advocate" },
    ],
  },
  {
    label: "Academia, Research & Non-Traditional",
    options: [
      { value: "student-computer-science-major", label: "Student / Computer Science Major" },
      { value: "academic-researcher-educator", label: "Academic Researcher / Educator" },
      { value: "web3-blockchain-developer", label: "Web3 / Blockchain Developer" },
      { value: "hobbyist-self-taught-developer", label: "Hobbyist / Self-Taught Developer" },
    ],
  },
  {
    label: "Other",
    options: [{ value: "other", label: "Others" }],
  },
];

function ProfileIcon() {
  return (
    <img src="/profile.svg" alt="" aria-hidden="true" className="h-4 w-4 invert" />
  );
}

function AuthenticationIcon() {
  return (
    <img src="/lock-open.svg" alt="" aria-hidden="true" className="h-4 w-4 invert" />
  );
}

function BillingIcon() {
  return (
    <img src="/credit-card-svgrepo-com.svg" alt="" aria-hidden="true" className="h-4 w-4 invert" />
  );
}

function SecurityIcon() {
  return (
    <img src="/security-verified.svg" alt="" aria-hidden="true" className="h-4 w-4 invert" />
  );
}

function GitHubIcon() {
  return (
    <img src="/github.svg" alt="" aria-hidden="true" className="h-4 w-4 invert" />
  );
}

function DangerIcon() {
  return (
    <img src="/risk-skull.svg" alt="" aria-hidden="true" className="h-4 w-4 invert" />
  );
}

function ConnectionStatusDot() {
  return <span className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-teal" aria-hidden="true" />;
}

const ICON_MAP: Record<SettingsIconName, () => ReactNode> = {
  profile: ProfileIcon,
  billing: BillingIcon,
  authentication: AuthenticationIcon,
  security: SecurityIcon,
  github: GitHubIcon,
  danger: DangerIcon,
};

export default function SettingsContent({ user, billing }: { user: AuthenticatedUser; billing: BillingSnapshot }) {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<SettingsSection>("profile");
  const [signingOut, setSigningOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [billingNotice, setBillingNotice] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [draftDisplayName, setDraftDisplayName] = useState(user.displayName || "User");
  const [savedDisplayName, setSavedDisplayName] = useState(user.displayName || "User");
  const [companyName, setCompanyName] = useState(user.companyName || "");
  const [workRole, setWorkRole] = useState<WorkRole | "">(user.workRole || "");
  const [workEmail, setWorkEmail] = useState(user.workEmail || "");
  const [savingWorkDetails, setSavingWorkDetails] = useState(false);
  const [workDetailsNotice, setWorkDetailsNotice] = useState<string | null>(null);
  const [githubStatus, setGithubStatus] = useState<GitHubConnectionStatus | null>(null);
  const [githubStatusLoading, setGithubStatusLoading] = useState(false);
  const [githubStatusError, setGithubStatusError] = useState<string | null>(null);

  const displayName = savedDisplayName;
  const username = user.username || "github-user";
  const email = user.email || "No email on file";
  const avatarUrl = user.avatarUrl || null;
  const provider = user.provider ? user.provider.charAt(0).toUpperCase() + user.provider.slice(1) : "GitHub";

  const loadGitHubStatus = async () => {
    setGithubStatusLoading(true);
    setGithubStatusError(null);
    try {
      const response = await fetch("/api/github/connection-status", { cache: "no-store" });
      if (!response.ok) throw new Error("GitHub connection status is unavailable");
      setGithubStatus(await response.json() as GitHubConnectionStatus);
    } catch (error) {
      setGithubStatusError(error instanceof Error ? error.message : "GitHub connection status is unavailable");
    } finally {
      setGithubStatusLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void loadGitHubStatus(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const startCheckout = async (plan: Exclude<BillingPlan, "free">) => {
    setBillingBusy(true);
    setBillingNotice(null);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan, interval: billingCycle, seats: plan === "teams" ? 2 : 1 }),
      });
      const payload = await response.json();
      if (!response.ok || typeof payload.url !== "string") {
        setBillingNotice(payload.error === "billing_not_configured" ? "Billing is not configured yet." : "Checkout could not be started.");
        return;
      }
      window.location.assign(payload.url);
    } catch {
      setBillingNotice("Checkout could not be started.");
    } finally {
      setBillingBusy(false);
    }
  };

  const openBillingPortal = async () => {
    setBillingBusy(true);
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const payload = await response.json();
      if (!response.ok || typeof payload.url !== "string") {
        setBillingNotice("Billing management is not available yet.");
        return;
      }
      window.location.assign(payload.url);
    } catch {
      setBillingNotice("Billing management is not available yet.");
    } finally {
      setBillingBusy(false);
    }
  };

  const handleSaveDisplayName = async () => {
    const trimmed = draftDisplayName.trim();
    const next = trimmed.length > 0 ? trimmed : "User";

    try {
      const supabase = createClient();
      const { error } = await supabase.from("profiles").upsert(
        {
          id: user.id,
          display_name: next,
        },
        { onConflict: "id" },
      );

      if (error) {
        throw error;
      }

      setSavedDisplayName(next);
      setDraftDisplayName(next);
      router.refresh();
    } catch {
      return;
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();

      if (!error) {
        router.replace("/login");
        return;
      }
    } catch {
      // Keep the action visible so the user can retry if sign-out fails.
    }

    setSigningOut(false);
  };

  const handleSaveWorkDetails = async () => {
    setSavingWorkDetails(true);
    setWorkDetailsNotice(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.from("profiles").upsert(
        {
          id: user.id,
          display_name: savedDisplayName,
          company_name: companyName.trim() || null,
          work_role: workRole || null,
          work_email: workEmail.trim() || null,
        },
        { onConflict: "id" },
      );

      if (error) {
        throw error;
      }

      setWorkDetailsNotice("Work details saved.");
      router.refresh();
    } catch {
      setWorkDetailsNotice("Work details could not be saved.");
    } finally {
      setSavingWorkDetails(false);
    }
  };

  const renderProfile = () => (
    <section className="space-y-8">
      <div className="flex items-center gap-3 border-b border-border pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-content-primary">
          <ProfileIcon />
        </div>
        <div>
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Profile</p>
          <h2 className="text-h3 font-semibold text-content-primary">Your personal information</h2>
        </div>
      </div>

      <div className="flex flex-col gap-6 pt-2 sm:flex-row sm:items-center">
        <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-[#42f5c8] bg-bg-secondary">
          {avatarUrl ? (
            <img src={avatarUrl} alt={`${displayName} avatar`} className="h-full w-full rounded-full object-cover" />
          ) : (
            <span className="text-xl font-semibold text-content-primary">{displayName.slice(0, 1).toUpperCase()}</span>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-card-title font-semibold text-content-primary">{displayName}</p>
          <p className="text-small text-content-muted">@{username}</p>
          <p className="text-small text-content-muted">GitHub profile</p>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="grid gap-4 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Display name</p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              value={draftDisplayName}
              onChange={(event) => setDraftDisplayName(event.target.value)}
              className="w-full rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-primary outline-none placeholder:text-content-muted focus:border-teal"
              placeholder="Your display name"
            />
            <button
              type="button"
              onClick={handleSaveDisplayName}
              className="inline-flex items-center justify-center rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-primary transition-colors duration-150 hover:bg-bg-hover"
            >
              Save
            </button>
          </div>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Email address</p>
          <div className="flex items-center justify-between gap-4">
            <span className="text-small text-content-primary">{email}</span>
            <span className="text-small text-content-muted">Managed by GitHub</span>
          </div>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">GitHub username</p>
          <div className="flex items-center justify-between gap-4">
            <span className="text-small text-content-primary">@{username}</span>
            <span className="text-small text-content-muted">Connected</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="border-b border-border pb-3 text-h3 font-semibold text-content-primary">Work details</h3>
        <div className="border-t border-border">
          <div className="grid gap-4 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
            <label htmlFor="company-name" className="text-caption uppercase tracking-[0.18em] text-content-muted">Company name</label>
            <input
              id="company-name"
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              className="w-full rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-primary outline-none placeholder:text-content-muted focus:border-teal"
              placeholder="Ocelot Inc."
            />
          </div>

          <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
            <label htmlFor="work-role" className="text-caption uppercase tracking-[0.18em] text-content-muted">Work role</label>
            <div className="relative">
              <select
                id="work-role"
                value={workRole}
                onChange={(event) => setWorkRole(event.target.value as WorkRole)}
                className="w-full appearance-none rounded-[4px] border border-border bg-bg-secondary px-3 py-2 pr-10 text-small text-content-primary outline-none focus:border-teal"
              >
                <option value="" disabled>Select your work role</option>
                {WORK_ROLE_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.options.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 h-2 w-2 -translate-y-1/2 rotate-45 border-b border-r border-content-primary" aria-hidden="true" />
            </div>
          </div>

          <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
            <label htmlFor="work-email" className="text-caption uppercase tracking-[0.18em] text-content-muted">Work email</label>
            <input
              id="work-email"
              type="email"
              value={workEmail}
              onChange={(event) => setWorkEmail(event.target.value)}
              className="w-full rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-primary outline-none placeholder:text-content-muted focus:border-teal"
              placeholder="email@ocelotinc.com"
            />
          </div>
        </div>
        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end">
          {workDetailsNotice ? <span role="status" className="text-small text-content-muted">{workDetailsNotice}</span> : null}
          <button
            type="button"
            onClick={() => void handleSaveWorkDetails()}
            disabled={savingWorkDetails}
            className="inline-flex items-center justify-center rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-primary transition-colors duration-150 hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {savingWorkDetails ? "Saving" : "Save work details"}
          </button>
        </div>
      </div>
    </section>
  );

  const renderAuthentication = () => (
    <section className="space-y-8">
      <div className="flex items-center gap-3 border-b border-border pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-content-primary">
          <AuthenticationIcon />
        </div>
        <div>
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Authentication</p>
          <h2 className="text-h3 font-semibold text-content-primary">Manage how you sign in</h2>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="grid gap-4 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Surface authentication</p>
          <span className="text-small text-content-primary">You sign in to Surface using your GitHub account.</span>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">GitHub connection</p>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ConnectionStatusDot />
              <span className="text-small text-content-primary">@{username}</span>
            </div>
            <span className="text-small text-content-muted">Connected</span>
          </div>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">GitHub repository access</p>
          <span className="text-small text-content-primary">Surface uses your authorized GitHub connection to read repositories, pull requests, and changed files for analysis.</span>
        </div>
      </div>
    </section>
  );

  const renderBilling = () => {
    const plans = (Object.keys(BILLING_PLANS) as BillingPlan[]).map((key) => {
      const plan = BILLING_PLANS[key];
      return {
        ...plan,
        icon: key === "free" ? "/leaf-svgrepo-com.svg" : key === "pro" ? "/brain-bold-svgrepo-com.svg" : "/team-svgrepo-com.svg",
        description: key === "free" ? "For exploring Surface in your personal workflow." : key === "pro" ? "For developers who want Surface to continuously watch their work." : "For teams sharing engineering attention.",
      };
    });
    const currentPlan = BILLING_PLANS[billing.plan];
    const usageLimit = currentPlan.prMonitoringLimit;
    const usagePercent = usageLimit === null ? 0 : Math.min(100, (billing.usage / usageLimit) * 100);
    const usageResetDate = new Date(billing.usagePeriodEnd).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const currentPrice = billing.plan === "free"
      ? "$0/month"
      : billing.interval === "yearly"
        ? `$${(currentPlan.yearlyPriceCents / 100).toFixed(0)}${billing.plan === "teams" ? "/user" : ""}/year`
        : `$${(currentPlan.monthlyPriceCents / 100).toFixed(0)}${billing.plan === "teams" ? "/user" : ""}/month`;

    return (
      <section className="space-y-8">
        <div className="flex items-center gap-3 border-b border-border pb-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-content-primary">
            <BillingIcon />
          </div>
          <div>
            <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Billing</p>
            <h2 className="text-h3 font-semibold text-content-primary">Choose the right pace for your reviews</h2>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <div className="rounded-[4px] border border-teal/40 bg-bg-secondary p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-caption uppercase tracking-[0.18em] text-teal">Current plan</p>
                <h3 className="mt-2 text-h2 font-semibold text-content-primary">{currentPlan.name}</h3>
                <p className="mt-1 font-mono text-small text-content-secondary">{currentPrice}</p>
                <p className="mt-2 max-w-md text-small text-content-secondary">{billing.plan === "free" ? "A useful starting point for solo developers." : "Surface is helping you watch your engineering work."}</p>
              </div>
                <span className="inline-flex w-fit items-center rounded-[4px] border border-teal/30 bg-teal/10 px-3 py-1.5 text-small text-teal">{billing.status === "past_due" ? "Payment due" : "Active"}</span>
            </div>

            <div className="mt-6 border-t border-border pt-5">
              <div className="flex items-center justify-between text-small">
                <span className="text-content-secondary">PR monitoring</span>
                <span className="font-mono text-content-primary">{usageLimit === null ? "Unlimited" : `${billing.usage} / ${usageLimit}`}</span>
              </div>
              {usageLimit === null ? <p className="mt-3 text-small text-content-muted">∞ Unlimited PR monitoring</p> : <>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-bg-hover"><div className="h-full bg-teal" style={{ width: `${usagePercent}%` }} /></div>
                <p className="mt-3 text-small text-content-muted">{billing.usage >= usageLimit ? "You have reached this month's limit. Existing monitored PRs continue receiving updates." : `${usageLimit - billing.usage} PRs monitored remain this month.`}</p>
                <p className="mt-2 text-small text-content-muted">Usage resets {usageResetDate}.</p>
                {billing.usage >= usageLimit && billing.plan === "free" ? <button type="button" onClick={() => void startCheckout("pro")} disabled={billingBusy} className="mt-3 text-small font-semibold text-teal hover:text-content-primary">Upgrade to Pro</button> : null}
              </>}
            </div>
          </div>

          <div className="border-y border-border py-2">
            <div className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-small font-semibold text-content-primary">Billing cadence</p>
                <p className="mt-1 text-small text-content-muted">Save 20% with annual billing.</p>
              </div>
              <div className="flex shrink-0 rounded-[4px] border border-border bg-bg-secondary p-1">
                {(["monthly", "yearly"] as BillingCycle[]).map((cycle) => (
                  <button
                    key={cycle}
                    type="button"
                    onClick={() => setBillingCycle(cycle)}
                    className={`rounded-[4px] px-3 py-1.5 text-small transition-colors duration-150 ${billingCycle === cycle ? "bg-bg-hover text-content-primary" : "text-content-muted hover:text-content-secondary"}`}
                  >
                    {cycle === "monthly" ? "Monthly" : "Yearly"}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border py-4 text-small">
              <span className="text-content-muted">{billing.plan === "free" ? "No payment method on file" : `${billing.seats} active seat${billing.seats === 1 ? "" : "s"}`}</span>
              {billing.plan === "free" ? <span className="text-content-secondary">Free plan</span> : <button type="button" onClick={openBillingPortal} disabled={billingBusy} className="text-teal hover:text-content-primary">Manage billing</button>}
            </div>
          </div>
        </div>

        <div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Plans</p>
              <h3 className="mt-2 text-card-title font-semibold text-content-primary">Pay for time saved, not AI usage.</h3>
            </div>
            <p className="text-small text-content-muted">No surprise overages. Upgrade when you are ready.</p>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            {plans.map((plan) => {
              const isCurrent = plan.key === billing.plan;
              return (
                <article key={plan.name} className={`flex flex-col rounded-[4px] border p-5 ${isCurrent ? "border-teal/40 bg-bg-secondary" : "border-border bg-bg-elevated"}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {"icon" in plan ? <img src={plan.icon} alt="" aria-hidden="true" className="h-6 w-6 invert opacity-80" /> : null}
                        <h4 className="text-card-title font-semibold text-content-primary">{plan.name}</h4>
                      </div>
                      {isCurrent ? <span className="text-caption text-teal">Current</span> : null}
                    </div>
                    <p className="mt-2 min-h-10 text-small text-content-muted">{plan.description}</p>
                    <p className="mt-5 font-mono text-h3 text-content-primary">
                      {plan.key === "free" ? "$0" : `$${((billingCycle === "monthly" ? plan.monthlyPriceCents : plan.yearlyPriceCents) / 100).toFixed(0)}`}
                      <span className="font-sans text-small text-content-muted">{plan.key === "teams" ? billingCycle === "yearly" ? " / user / year" : " / user / month" : plan.key === "pro" ? billingCycle === "yearly" ? " / year" : " / month" : " / month"}</span>
                    </p>
                    {plan.key !== "free" && billingCycle === "yearly" ? <p className="mt-1 text-small font-medium text-teal">Save 20% annually</p> : null}
                    <p className="mt-3 text-small text-content-secondary">{plan.prMonitoringLimit === null ? "∞ Unlimited PR monitoring" : `${plan.prMonitoringLimit} PRs monitored / month`}</p>
                    <ul className="mt-5 flex-1 space-y-2 border-t border-border pt-4">
                      {plan.features.map((feature) => {
                        const inheritsPlan = feature.startsWith("Everything in ");
                        return <li key={feature} className={`text-small ${inheritsPlan ? "font-medium text-teal" : "text-content-muted"}`}>{inheritsPlan ? `+ ${feature}` : feature}</li>;
                      })}
                    </ul>
                    <button
                      type="button"
                      disabled={isCurrent || billingBusy}
                      onClick={() => { if (!isCurrent) void startCheckout(plan.key as Exclude<BillingPlan, "free">); }}
                      className={`mt-5 inline-flex h-11 items-center justify-center rounded-[4px] px-4 text-small font-semibold transition-colors duration-150 ${isCurrent ? "cursor-default border border-border text-content-muted" : "bg-teal text-black hover:bg-teal/90"}`}
                    >
                      {isCurrent ? "Current plan" : `Choose ${plan.name}`}
                    </button>
                  </article>
              );
            })}
          </div>
        </div>

        {billingNotice ? (
          <div role="status" className="flex items-center justify-between gap-4 border border-teal/30 bg-teal/10 px-4 py-3 text-small text-content-secondary">
            <span>{billingNotice}</span>
            <button type="button" onClick={() => setBillingNotice(null)} className="shrink-0 text-teal hover:text-content-primary">Dismiss</button>
          </div>
        ) : null}
      </section>
    );
  };

  const renderSecurity = () => (
    <section className="space-y-8">
      <div className="flex items-center gap-3 border-b border-border pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-content-primary">
          <SecurityIcon />
        </div>
        <div>
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Security</p>
          <h2 className="text-h3 font-semibold text-content-primary">Session and account access</h2>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="grid gap-4 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Authentication provider</p>
          <span className="text-small text-content-primary">{provider} OAuth</span>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Last authentication</p>
          <span className="text-small text-content-primary">Recently</span>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Active session</p>
          <span className="text-small text-content-primary">This browser</span>
        </div>
      </div>
    </section>
  );

  const renderGitHub = () => (
    <section className="space-y-8">
      <div className="flex items-center gap-3 border-b border-border pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-content-primary">
          <GitHubIcon />
        </div>
        <div>
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Integrations</p>
          <h2 className="text-h3 font-semibold text-content-primary">GitHub</h2>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="grid gap-4 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">GitHub account</p>
          <div className="flex items-center justify-between gap-4">
            <span className="text-small text-content-primary">{githubStatus?.installation.accountLogin ? `@${githubStatus.installation.accountLogin}` : `@${username}`}</span>
            <span className="inline-flex items-center gap-2 text-small text-content-muted">
              <ConnectionStatusDot /> {githubStatus?.connected ? "Connected" : "Not connected"}
            </span>
          </div>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Installation</p>
          <div className="text-small text-content-primary">
            <p>{githubStatus?.installation.active ? "Active" : githubStatus?.installation.exists ? "Inactive" : "GitHub not connected"}</p>
            <p className="mt-1 text-content-muted">{githubStatus ? `${githubStatus.repositories.accessible} repositories available` : githubStatusLoading ? "Checking connection..." : "Connection status unavailable"}</p>
          </div>
        </div>

        <div className="grid gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Activity</p>
          <div className="text-small text-content-primary">
            <p>Last webhook: {githubStatus?.webhook.lastReceivedAt ? new Date(githubStatus.webhook.lastReceivedAt).toLocaleString() : "None received"}</p>
            <p className="mt-1">Last analysis: {githubStatus?.analysis.lastCompletedAt ? new Date(githubStatus.analysis.lastCompletedAt).toLocaleString() : "None completed"}</p>
            {githubStatus?.analysis.lastRepository ? <p className="mt-1">Last analyzed: {githubStatus.analysis.lastRepository} #{githubStatus.analysis.lastPrNumber}</p> : null}
            {githubStatus?.analysis.lastHeadSha ? <p className="mt-1 text-content-muted">Head: {githubStatus.analysis.lastHeadSha.slice(0, 7)}</p> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-border py-4">
          <button type="button" onClick={() => void loadGitHubStatus()} disabled={githubStatusLoading} className="inline-flex items-center rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small font-medium text-content-primary hover:bg-bg-hover disabled:opacity-60">
            {githubStatusLoading ? "Testing connection" : "Test connection"}
          </button>
          {!githubStatus?.connected ? <a href="/login?reason=github_reauth" className="text-small text-teal hover:text-teal/80">Sign in again</a> : null}
          {githubStatus?.connected ? <a href="/repositories" className="text-small text-teal hover:text-teal/80">Manage GitHub repositories</a> : null}
          {githubStatusError ? <span className="text-small text-danger">{githubStatusError}</span> : null}
        </div>
      </div>
    </section>
  );

  const renderDanger = () => (
    <section className="space-y-8">
      <div className="flex items-center gap-3 border-b border-border pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-danger">
          <DangerIcon />
        </div>
        <div>
          <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Danger zone</p>
          <h2 className="text-h3 font-semibold text-content-primary">Account access</h2>
        </div>
      </div>

      <div className="space-y-4 border-t border-border pt-4">
        <div className="flex flex-col gap-3 rounded-[4px] border border-border bg-bg-secondary p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-small font-semibold text-content-primary">Sign out</p>
            <p className="mt-1 text-small text-content-muted">Sign out of Surface on this browser.</p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex items-center justify-center rounded-[4px] border border-border bg-bg-primary px-4 py-2 text-small font-medium text-content-primary transition-colors duration-150 hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {signingOut ? "Signing out" : "Sign out"}
          </button>
        </div>

        <div className="flex flex-col gap-3 rounded-[4px] border border-border bg-bg-secondary p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-small font-semibold text-content-primary">Delete account</p>
            <p className="mt-1 text-small text-content-muted">Permanently remove this Surface account. UI only for now.</p>
          </div>

          <button
            type="button"
            onClick={() => setDeletingAccount(true)}
            disabled={deletingAccount}
            className="inline-flex items-center justify-center rounded-[4px] border border-danger bg-bg-primary px-4 py-2 text-small font-medium text-danger transition-colors duration-150 hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {deletingAccount ? "Pending" : "Delete account"}
          </button>
        </div>
      </div>
    </section>
  );

  const contentMap: Record<SettingsSection, ReactNode> = {
    profile: renderProfile(),
    billing: renderBilling(),
    authentication: renderAuthentication(),
    security: renderSecurity(),
    github: renderGitHub(),
    danger: renderDanger(),
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
        <aside className="h-fit self-start rounded-[4px] bg-bg-secondary p-3">
          <nav aria-label="Settings navigation" className="space-y-4">
            <div className="space-y-2">
              <p className="px-1 text-caption uppercase tracking-[0.18em] text-content-muted">Account</p>
              <div className="space-y-1">
                {ACCOUNT_SECTIONS.map(({ id, title, icon }) => {
                  const Icon = ICON_MAP[icon];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveSection(id)}
                      className={`flex w-full items-center gap-3 rounded-[4px] px-3 py-2 text-left text-body transition-colors duration-150 ${
                        activeSection === id
                          ? "bg-bg-elevated text-content-primary"
                          : "text-content-muted hover:bg-bg-hover hover:text-content-secondary"
                      }`}
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-content-primary">
                        <Icon />
                      </span>
                      <span>{title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="px-1 text-caption uppercase tracking-[0.18em] text-content-muted">Integrations</p>
              <div className="space-y-1">
                {INTEGRATION_SECTIONS.map(({ id, title, icon }) => {
                  const Icon = ICON_MAP[icon];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveSection(id)}
                      className={`flex w-full items-center gap-3 rounded-[4px] px-3 py-2 text-left text-body transition-colors duration-150 ${
                        activeSection === id
                          ? "bg-bg-elevated text-content-primary"
                          : "text-content-muted hover:bg-bg-hover hover:text-content-secondary"
                      }`}
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-content-primary">
                        <Icon />
                      </span>
                      <span>{title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="px-1 text-caption uppercase tracking-[0.18em] text-content-muted">Account access</p>
              <div className="space-y-1">
                {DANGER_SECTIONS.map(({ id, title, icon }) => {
                  const Icon = ICON_MAP[icon];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveSection(id)}
                      className={`flex w-full items-center gap-3 rounded-[4px] px-3 py-2 text-left text-body transition-colors duration-150 ${
                        activeSection === id
                          ? "bg-bg-elevated text-danger"
                          : "text-content-muted hover:bg-bg-hover hover:text-content-secondary"
                      }`}
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-current">
                        <Icon />
                      </span>
                      <span>{title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        </aside>

        <main className="min-w-0 pb-8">{contentMap[activeSection]}</main>
      </div>
    </div>
  );
}
