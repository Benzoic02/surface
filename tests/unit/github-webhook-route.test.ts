import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/github/webhook/route";
import { normalizeGitHubEvent, saveGitHubWebhookDelivery, verifyGitHubWebhookSignature } from "@/lib/github/webhooks";

const { mockedNormalize, mockedSave, mockedVerify } = vi.hoisted(() => ({
  mockedNormalize: vi.fn(),
  mockedSave: vi.fn(),
  mockedVerify: vi.fn(),
}));

vi.mock("@/lib/github/webhooks", () => ({
  normalizeGitHubEvent: mockedNormalize,
  saveGitHubWebhookDelivery: mockedSave,
  verifyGitHubWebhookSignature: mockedVerify,
}));

const mockedNormalized = vi.mocked(normalizeGitHubEvent);
const mockedDeliverySave = vi.mocked(saveGitHubWebhookDelivery);
const mockedSignature = vi.mocked(verifyGitHubWebhookSignature);

function request(body: string, deliveryId = "delivery-1") {
  const signature = `sha256=${createHmac("sha256", "webhook-secret").update(body).digest("hex")}`;
  return new Request("https://surface.example/api/github/webhook", {
    method: "POST",
    headers: {
      "x-github-event": "pull_request",
      "x-github-delivery": deliveryId,
      "x-hub-signature-256": signature,
    },
    body,
  });
}

describe("GitHub webhook intake route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GITHUB_WEBHOOK_SECRET = "webhook-secret";
    mockedSignature.mockReturnValue(true);
    mockedNormalized.mockReturnValue({
      deliveryId: "delivery-1",
      eventType: "pull_request",
      action: "opened",
      installationId: 42,
      repositoryId: 99,
      repositoryOwner: "acme",
      repositoryName: "api",
      repositoryFullName: "acme/api",
      pullRequestNumber: 7,
      headSha: "head-sha",
      baseSha: "base-sha",
      pullRequestId: null,
      senderLogin: null,
    });
  });

  it("only acknowledges after durable delivery storage succeeds", async () => {
    let deliveryPersisted = false;
    mockedDeliverySave.mockImplementation(async () => {
      deliveryPersisted = true;
      return { accepted: true, deliveryId: "delivery-1", status: "queued" };
    });
    const body = JSON.stringify({ action: "opened" });

    const response = await POST(request(body));

    expect(response.status).toBe(202);
    expect(deliveryPersisted).toBe(true);
    expect(mockedDeliverySave).toHaveBeenCalledWith(expect.objectContaining({
      deliveryId: "delivery-1",
      payload: { action: "opened" },
    }));
    await expect(response.json()).resolves.toMatchObject({ status: "queued" });
  });

  it("returns 503 instead of acknowledging a delivery that could not be persisted", async () => {
    mockedDeliverySave.mockRejectedValue(new Error("database unavailable"));

    const response = await POST(request(JSON.stringify({ action: "opened" })));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: "webhook_persistence_unavailable" });
  });

  it("acknowledges duplicate delivery IDs without scheduling another processing attempt", async () => {
    mockedDeliverySave.mockResolvedValue({ accepted: false, deliveryId: "delivery-1", status: "processed" });

    const response = await POST(request(JSON.stringify({ action: "opened" })));

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ status: "processed", deliveryId: "delivery-1" });
    expect(mockedDeliverySave).toHaveBeenCalledTimes(1);
  });

  it("rejects requests without a GitHub delivery ID", async () => {
    const response = await POST(request(JSON.stringify({ action: "opened" }), ""));

    expect(response.status).toBe(400);
    expect(mockedDeliverySave).not.toHaveBeenCalled();
  });
});
