import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "@/lib/github/map-with-concurrency";

describe("mapWithConcurrency", () => {
  it("limits simultaneous tasks and preserves input order", async () => {
    let active = 0;
    let maximumActive = 0;

    const results = await mapWithConcurrency([0, 1, 2, 3, 4], 2, async (value) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      return value * 2;
    });

    expect(maximumActive).toBe(2);
    expect(results).toEqual([0, 2, 4, 6, 8]);
  });
});
