import { describe, it, expect, beforeEach, vi } from "vitest";
import { logAiUsage, recordAiCacheHit, getAiUsageSnapshot } from "../../backend/src/modules/ai/ai.usage.js";

describe("AI usage counters", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  it("counts outcomes, cache hits and average latency per feature", () => {
    const base = { feature: "TEST_FEATURE_COUNTS", matchId: "demo", provider: "x" };
    logAiUsage({ ...base, latencyMs: 100, status: "SUCCESS" });
    logAiUsage({ ...base, latencyMs: 300, status: "TIMEOUT" });
    logAiUsage({ ...base, latencyMs: 50, status: "FAILED" });
    recordAiCacheHit("TEST_FEATURE_COUNTS");

    const row = getAiUsageSnapshot().find((r) => r.feature === "TEST_FEATURE_COUNTS");
    expect(row).toEqual({
      feature: "TEST_FEATURE_COUNTS",
      requests: 3,
      success: 1,
      failed: 1,
      timeout: 1,
      cacheHits: 1,
      avgLatencyMs: 150,
    });
  });
});
