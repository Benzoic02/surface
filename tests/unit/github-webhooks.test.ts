import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  normalizeGitHubEvent,
  processNextGitHubWebhookDelivery,
  replayGitHubWebhookDelivery,
  saveGitHubWebhookDelivery,
  verifyGitHubWebhookSignature,
} from "@/lib/github/webhooks";

const { mockedCreateAdminClient } = vi.hoisted(() => ({ mockedCreateAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: mockedCreateAdminClient }));

function query(result: { data: unknown; error: { code?: string; message?: string } | null }) {
  const builder = {
    insert: vi.fn(() => builder),
    update: vi.fn(() => builder),
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    not: vi.fn(() => builder),
    maybeSingle: vi.fn().mockResolvedValue(result),
  };
  return builder;
}

function delivery(overrides: Record<string, unknown> = {}) {
  return {
    id: "delivery-row-1",
    delivery_id: "delivery-1",
    event_type: "pull_request",
    payload: { action: "opened", repository: { full_name: "acme/api" } },
    attempt_count: 1,
    max_attempts: 8,
    claim_token: "claim-token-1",
    ...overrides,
  };
}

describe("GitHub webhook verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("accepts a valid HMAC-SHA256 signature using the raw payload", () => {
    const secret = "surface-webhook-secret";
    const body = JSON.stringify({ action: "opened", installation: { id: 42 } });
    const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

    expect(verifyGitHubWebhookSignature(body, signature, secret)).toBe(true);
    expect(verifyGitHubWebhookSignature(body, "sha256=deadbeef", secret)).toBe(false);
  });

  it("normalizes a pull request event into a stable internal shape", () => {
    const payload = {
      action: "synchronize",
      installation: { id: 12 },
      repository: { id: 99, full_name: "acme/surface" },
      pull_request: { number: 7, head: { sha: "abc123" }, base: { sha: "def456" } },
    };

    expect(normalizeGitHubEvent("pull_request", payload, "delivery-1")).toEqual({
      deliveryId: "delivery-1",
      eventType: "pull_request",
      action: "synchronize",
      installationId: 12,
      repositoryId: 99,
      repositoryOwner: "acme",
      repositoryName: "surface",
      repositoryFullName: "acme/surface",
      pullRequestNumber: 7,
      headSha: "abc123",
      baseSha: "def456",
      pullRequestId: null,
      senderLogin: null,
    });
  });

  it("persists the full payload and queues a delivery before acknowledging it", async () => {
    const insertQuery = query({ data: { delivery_id: "delivery-1", status: "queued" }, error: null });
    mockedCreateAdminClient.mockReturnValue({ from: vi.fn(() => insertQuery) } as never);
    const payload = { action: "opened", repository: { full_name: "acme/api" } };

    await expect(saveGitHubWebhookDelivery({
      deliveryId: "delivery-1",
      eventType: "pull_request",
      payload,
    })).resolves.toMatchObject({ accepted: true, status: "queued" });

    expect(insertQuery.insert).toHaveBeenCalledWith([expect.objectContaining({
      delivery_id: "delivery-1",
      event_type: "pull_request",
      payload,
      status: "queued",
    })]);
  });

  it("treats a repeated delivery ID as a duplicate without creating another queue row", async () => {
    const insertQuery = query({ data: null, error: { code: "23505", message: "duplicate key" } });
    const existingQuery = query({ data: { status: "processed" }, error: null });
    const from = vi.fn().mockReturnValueOnce(insertQuery).mockReturnValueOnce(existingQuery);
    mockedCreateAdminClient.mockReturnValue({ from } as never);

    await expect(saveGitHubWebhookDelivery({
      deliveryId: "delivery-1",
      eventType: "pull_request",
      payload: {},
    })).resolves.toMatchObject({ accepted: false, status: "processed" });

    expect(from).toHaveBeenCalledTimes(2);
    expect(insertQuery.insert).toHaveBeenCalledTimes(1);
  });

  it("does not accept a delivery when durable storage fails", async () => {
    const insertQuery = query({ data: null, error: { code: "08006", message: "database unavailable" } });
    mockedCreateAdminClient.mockReturnValue({ from: vi.fn(() => insertQuery) } as never);

    await expect(saveGitHubWebhookDelivery({
      deliveryId: "delivery-1",
      eventType: "pull_request",
      payload: {},
    })).rejects.toThrow("GitHub webhook delivery persistence failed");
  });
});

describe("GitHub webhook delivery processing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("records processing failure and schedules a bounded retry", async () => {
    const updateQuery = query({ data: { delivery_id: "delivery-1" }, error: null });
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: [delivery()], error: null }),
      from: vi.fn(() => updateQuery),
    };
    mockedCreateAdminClient.mockReturnValue(client as never);
    const handleEvent = vi.fn().mockRejectedValue(new Error("temporary GitHub outage"));

    await expect(processNextGitHubWebhookDelivery({ handleEvent })).resolves.toMatchObject({
      status: "retry_scheduled",
      deliveryId: "delivery-1",
      attemptCount: 1,
    });

    expect(client.rpc).toHaveBeenCalledWith("claim_next_github_webhook_delivery", { p_lease_seconds: 300 });
    expect(updateQuery.update).toHaveBeenCalledWith(expect.objectContaining({
      status: "queued",
      error_code: "WEBHOOK_PROCESSING_FAILED",
      error_message: "Error: temporary GitHub outage",
      next_attempt_at: expect.any(String),
    }));
    expect(updateQuery.eq).toHaveBeenCalledWith("claim_token", "claim-token-1");
  });

  it("moves exhausted attempts to a replayable failed state", async () => {
    const updateQuery = query({ data: { delivery_id: "delivery-1" }, error: null });
    mockedCreateAdminClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [delivery({ attempt_count: 8, max_attempts: 8 })],
        error: null,
      }),
      from: vi.fn(() => updateQuery),
    } as never);

    await expect(processNextGitHubWebhookDelivery({
      handleEvent: vi.fn().mockRejectedValue(new Error("permanent failure")),
    })).resolves.toMatchObject({ status: "failed", attemptCount: 8 });

    expect(updateQuery.update).toHaveBeenCalledWith(expect.objectContaining({
      status: "failed",
      next_attempt_at: null,
      failed_at: expect.any(String),
      error_message: "Error: permanent failure",
    }));
  });

  it("reclaims an interrupted processing attempt and marks it processed after successful work", async () => {
    const updateQuery = query({ data: { delivery_id: "delivery-1" }, error: null });
    const client = {
      rpc: vi.fn().mockResolvedValue({
        data: [delivery({ status: "processing", attempt_count: 2, claim_token: "new-claim-token" })],
        error: null,
      }),
      from: vi.fn(() => updateQuery),
    };
    mockedCreateAdminClient.mockReturnValue(client as never);
    const handleEvent = vi.fn().mockResolvedValue({
      ok: true,
      handled: true,
      eventType: "pull_request",
      jobId: "analysis-job-1",
    });

    await expect(processNextGitHubWebhookDelivery({ handleEvent })).resolves.toEqual({
      status: "processed",
      deliveryId: "delivery-1",
      jobId: "analysis-job-1",
    });

    expect(client.rpc).toHaveBeenCalledWith("claim_next_github_webhook_delivery", { p_lease_seconds: 300 });
    expect(handleEvent).toHaveBeenCalledWith(expect.objectContaining({ deliveryId: "delivery-1" }));
    expect(updateQuery.update).toHaveBeenCalledWith(expect.objectContaining({
      status: "processed",
      processed_at: expect.any(String),
      analysis_job_id: "analysis-job-1",
    }));
  });

  it("defines atomic database claims that recover expired leases and exclude concurrent workers", () => {
    const migration = readFileSync(
      new URL("../../supabase/migrations/20261130_000001_surface_durable_github_webhooks.sql", import.meta.url),
      "utf8",
    );

    expect(migration).toContain("for update skip locked");
    expect(migration).toContain("status = 'processing'");
    expect(migration).toContain("lease_expires_at <= now()");
    expect(migration).toContain("attempt_count < max_attempts");
    expect(migration).toContain("claim_token = gen_random_uuid()");
  });

  it("keeps a delivery recoverable when a worker loses its lease before completion", async () => {
    const updateQuery = query({ data: null, error: null });
    mockedCreateAdminClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: [delivery()], error: null }),
      from: vi.fn(() => updateQuery),
    } as never);

    await expect(processNextGitHubWebhookDelivery({
      handleEvent: vi.fn().mockResolvedValue({ ok: true, handled: true, eventType: "pull_request" }),
    })).resolves.toMatchObject({ status: "lease_lost", deliveryId: "delivery-1" });
  });

  it("allows an operator to replay a terminal failure and process it successfully", async () => {
    const replayQuery = query({ data: { delivery_id: "delivery-1" }, error: null });
    const processQuery = query({ data: { delivery_id: "delivery-1" }, error: null });
    const client = {
      from: vi.fn().mockReturnValueOnce(replayQuery).mockReturnValueOnce(processQuery),
      rpc: vi.fn().mockResolvedValue({ data: [delivery({ attempt_count: 1 })], error: null }),
    };
    mockedCreateAdminClient.mockReturnValue(client as never);

    await expect(replayGitHubWebhookDelivery("delivery-1")).resolves.toBeUndefined();
    await expect(processNextGitHubWebhookDelivery({
      handleEvent: vi.fn().mockResolvedValue({ ok: true, handled: true, eventType: "pull_request" }),
    })).resolves.toMatchObject({ status: "processed", deliveryId: "delivery-1" });

    expect(replayQuery.update).toHaveBeenCalledWith(expect.objectContaining({
      status: "queued",
      attempt_count: 0,
      processed_at: null,
    }));
    expect(replayQuery.eq).toHaveBeenCalledWith("status", "failed");
    expect(replayQuery.not).toHaveBeenCalledWith("payload", "is", null);
    expect(processQuery.update).toHaveBeenCalledWith(expect.objectContaining({ status: "processed" }));
  });
});
