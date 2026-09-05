import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { normalizeGitHubEvent, verifyGitHubWebhookSignature } from "@/lib/github/webhooks";

describe("GitHub webhook verification", () => {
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
});
