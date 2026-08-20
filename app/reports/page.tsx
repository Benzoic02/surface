import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import SurfaceScore from "@/components/ui/SurfaceScore";
import { getCurrentUser } from "@/lib/auth/get-current-user";

const report = {
  prNumber: 1492,
  title: "Authentication Middleware Hardening",
  repository: "api-server",
  branch: "refactor/auth-middleware",
  summary:
    "This PR adjusts the shared auth path used by session refresh, OAuth callbacks, and the middleware chain that gates API access. The diff is compact, but the behavioral change sits at the front door of the platform and deserves a careful manual pass.",
  surfaceScore: 9.4,
  confidence: 96,
  whyItMatters:
    "Touches shared authentication middleware, changes token handling, and influences every authenticated request path in the platform.",
  blastRadius: [
    { name: "Authentication", value: 92, note: "High trust boundary" },
    { name: "Database", value: 34, note: "Session state reads" },
    { name: "UI", value: 18, note: "Login and refresh flows" },
  ],
  reviewOrder: [
    {
      title: "middleware/auth.ts",
      reason: "Start here because this file owns the decision tree for request admission.",
    },
    {
      title: "services/session.ts",
      reason: "Confirm that refresh and expiry semantics remain consistent after the new branch.",
    },
    {
      title: "handlers/oauth.ts",
      reason: "Check that callback and redirect behavior still match the existing contract.",
    },
  ],
  files: [
    {
      name: "src/middleware/auth.ts",
      reason: "New guard conditions alter how requests are admitted before the rest of the stack runs.",
    },
    {
      name: "src/services/session.ts",
      reason: "Refresh and rotation logic changed in a way that can invalidate stale sessions silently.",
    },
    {
      name: "src/handlers/oauth.ts",
      reason: "Callback handling now depends on the updated middleware contract.",
    },
  ],
  estimate: "18 min",
  reviewCompression: "63% smaller than the raw diff",
  reasoning: [
    "The change introduces an early-return branch before the legacy token fallback is invoked.",
    "That branch is used by both session refresh and OAuth callbacks, which raises the odds of subtle regressions in production.",
    "The code change is small, but the risk is concentrated in a shared trust boundary rather than a single feature path.",
  ],
  questions: [
    "Could this invalidate long-lived sessions unexpectedly?",
    "Does the new path preserve OAuth callback behavior across refresh tokens?",
    "What happens when a token expires during a concurrent request?",
  ],
  timeline: [
    {
      time: "09:12",
      title: "Auth path refactor introduced",
      detail: "Initial middleware branch added to short-circuit legacy handling.",
    },
    {
      time: "09:41",
      title: "Session refresh edge case flagged",
      detail: "Surface identified a risk around stale session rehydration.",
    },
    {
      time: "10:06",
      title: "OAuth callback contract review requested",
      detail: "The updated guard now mediates callback handling as well as normal traffic.",
    },
  ],
};

export default async function ReportsPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <AppShell
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-2 py-2 sm:px-4 lg:px-0">
        <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
                Surface Analysis
              </p>
              <h1 className="mt-3 text-h2 font-semibold text-content-primary">
                PR #{report.prNumber} • {report.title}
              </h1>
              <p className="mt-4 text-body text-content-secondary">
                {report.summary}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3 text-small text-content-muted">
                <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">
                  {report.repository}
                </span>
                <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">
                  {report.branch}
                </span>
              </div>
            </div>

            <div className="rounded-[4px] border border-border bg-bg-secondary p-5 sm:min-w-[260px]">
              <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
                Surface Score
              </p>
              <div className="mt-3 flex items-baseline gap-3">
                <SurfaceScore score={report.surfaceScore} size="lg" />
              </div>
              <div className="mt-6 space-y-3">
                <div className="flex items-center justify-between text-small text-content-secondary">
                  <span>Confidence</span>
                  <span className="font-semibold text-content-primary">{report.confidence}%</span>
                </div>
                <div className="flex items-center justify-between text-small text-content-secondary">
                  <span>Estimated review time</span>
                  <span className="font-semibold text-content-primary">{report.estimate}</span>
                </div>
                <div className="flex items-center justify-between text-small text-content-secondary">
                  <span>Review compression</span>
                  <span className="font-semibold text-content-primary">{report.reviewCompression}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <article className="rounded-[4px] border border-border bg-bg-elevated p-7 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
              Why this matters
            </p>
            <p className="mt-4 text-body text-content-secondary">{report.whyItMatters}</p>
            <div className="mt-6 rounded-[4px] border border-border bg-bg-secondary p-5">
              <p className="text-small font-semibold text-content-primary">Pull request summary</p>
              <p className="mt-3 text-small text-content-secondary">
                The change is narrow in code size, but it sits in a shared pathway that decides whether a request is trusted. That makes it the kind of edit that can look safe in a diff while still warranting a human check.
              </p>
            </div>
          </article>

          <article className="rounded-[4px] border border-border bg-bg-elevated p-7 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
              Blast radius
            </p>
            <div className="mt-5 space-y-4">
              {report.blastRadius.map((item) => (
                <div key={item.name}>
                  <div className="flex items-center justify-between text-small text-content-secondary">
                    <span>{item.name}</span>
                    <span className="font-semibold text-content-primary">{item.value}%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-[4px] bg-bg-secondary">
                    <div
                      className="h-2 rounded-[4px] bg-teal"
                      style={{ width: `${item.value}%` }}
                    />
                  </div>
                  <p className="mt-2 text-small text-content-muted">{item.note}</p>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <article className="rounded-[4px] border border-border bg-bg-elevated p-7 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
              Suggested review order
            </p>
            <div className="mt-5 space-y-3">
              {report.reviewOrder.map((item, index) => (
                <div key={item.title} className="rounded-[4px] border border-border bg-bg-secondary p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal/10 text-small font-semibold text-teal">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-small font-semibold text-content-primary">{item.title}</p>
                      <p className="mt-1 text-small text-content-secondary">{item.reason}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="rounded-[4px] border border-border bg-bg-elevated p-7 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
              Files requiring attention
            </p>
            <div className="mt-5 space-y-3">
              {report.files.map((file) => (
                <div key={file.name} className="rounded-[4px] border border-border bg-bg-secondary p-4">
                  <p className="font-mono text-small text-content-primary">{file.name}</p>
                  <p className="mt-2 text-small text-content-secondary">{file.reason}</p>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <article className="rounded-[4px] border border-border bg-bg-elevated p-7 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
              AI reasoning
            </p>
            <div className="mt-5 space-y-4">
              {report.reasoning.map((item) => (
                <p key={item} className="text-small leading-7 text-content-secondary">
                  {item}
                </p>
              ))}
            </div>
          </article>

          <article className="rounded-[4px] border border-border bg-bg-elevated p-7 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
              Suggested reviewer questions
            </p>
            <div className="mt-5 space-y-3">
              {report.questions.map((question) => (
                <div key={question} className="rounded-[4px] border border-border bg-bg-secondary p-4">
                  <p className="text-small text-content-secondary">{question}</p>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="rounded-[4px] border border-border bg-bg-elevated p-7 shadow-card">
          <p className="text-caption uppercase tracking-[0.2em] text-content-muted">
            Timeline of changes
          </p>
          <div className="mt-5 space-y-4">
            {report.timeline.map((entry) => (
              <div key={entry.time} className="flex gap-4 rounded-[4px] border border-border bg-bg-secondary p-4">
                <div className="min-w-[72px]">
                  <p className="font-mono text-small text-content-muted">{entry.time}</p>
                </div>
                <div>
                  <p className="text-small font-semibold text-content-primary">{entry.title}</p>
                  <p className="mt-1 text-small text-content-secondary">{entry.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
