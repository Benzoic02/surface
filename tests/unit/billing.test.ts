import { describe, expect, it } from "vitest";
import { BILLING_PLANS } from "@/lib/billing/plans";
import { canMonitorPullRequest, canMonitorRepository, claimPullRequestKey } from "@/lib/billing/usage";

describe("billing plan entitlements", () => {
  it("uses the launch prices and monitoring limits", () => {
    expect(BILLING_PLANS.free).toMatchObject({ monthlyPriceCents: 0, prMonitoringLimit: 10, repositoryLimit: 1 });
    expect(BILLING_PLANS.pro).toMatchObject({ monthlyPriceCents: 1000, yearlyPriceCents: 9600, prMonitoringLimit: 100, repositoryLimit: null });
    expect(BILLING_PLANS.teams).toMatchObject({ monthlyPriceCents: 2500, yearlyPriceCents: 24000, prMonitoringLimit: null, minimumSeats: 2 });
  });

  it("allows an existing monitored PR after the limit", () => {
    expect(canMonitorPullRequest("free", 10, true)).toBe(true);
    expect(canMonitorPullRequest("free", 10, false)).toBe(false);
    expect(canMonitorPullRequest("pro", 100, false)).toBe(false);
    expect(canMonitorPullRequest("teams", 10000, false)).toBe(true);
  });

  it("limits Free monitoring to one repository without affecting paid plans", () => {
    expect(canMonitorRepository("free", 0, false)).toBe(true);
    expect(canMonitorRepository("free", 1, false)).toBe(false);
    expect(canMonitorRepository("free", 1, true)).toBe(true);
    expect(canMonitorRepository("pro", 20, false)).toBe(true);
    expect(canMonitorRepository("teams", 20, false)).toBe(true);
  });
});

describe("unique monitored PR accounting", () => {
  it("counts updates, commits, and reassessments once", () => {
    const monitored = new Set<string>();
    const first = claimPullRequestKey(monitored, "acme/surface", 142);
    const update = claimPullRequestKey(monitored, "acme/surface", 142);
    const commit = claimPullRequestKey(monitored, "acme/surface", 142);
    const reassessment = claimPullRequestKey(monitored, "acme/surface", 142);

    expect(first.alreadyMonitored).toBe(false);
    expect(update.alreadyMonitored).toBe(true);
    expect(commit.alreadyMonitored).toBe(true);
    expect(reassessment.alreadyMonitored).toBe(true);
    expect(monitored.size).toBe(1);
    expect(claimPullRequestKey(monitored, "acme/surface", 143).alreadyMonitored).toBe(false);
    expect(monitored.size).toBe(2);
  });
});
