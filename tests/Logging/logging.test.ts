import { describe, it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import { createApp } from "../../backend/src/app.js";
import { logAiUsage } from "../../backend/src/modules/ai/ai.usage.js";

afterEach(() => {
  vi.restoreAllMocks();
});

function capturedLines(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls.map((call) => String(call[0]));
}

describe("Logging — request log", () => {
  it("logs method, path, status and duration, but not the query string or headers", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    await request(createApp())
      .get("/api/auth/me?token=super-secret-query")
      .set("Authorization", "Bearer super-secret-token");

    const lines = capturedLines(spy).filter((line) => line.includes('"type":"request"'));
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(entry).toMatchObject({ type: "request", method: "GET", path: "/api/auth/me", status: 401 });
    expect(typeof entry.ms).toBe("number");
    expect(lines[0]).not.toContain("super-secret");
    expect(lines[0]).not.toContain("Bearer");
  });
});

describe("Logging — AI usage log", () => {
  it("writes one JSON line with the call details and no prompt or key fields", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    logAiUsage({
      feature: "INNINGS_SUMMARY",
      matchId: "demo",
      provider: "groq",
      model: "openai/gpt-oss-20b",
      latencyMs: 412,
      status: "SUCCESS",
    });

    const lines = capturedLines(spy);
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(entry).toMatchObject({
      type: "ai_usage",
      feature: "INNINGS_SUMMARY",
      matchId: "demo",
      provider: "groq",
      status: "SUCCESS",
      latencyMs: 412,
    });
    expect(lines[0]).not.toMatch(/prompt|apiKey|api_key|Authorization/i);
  });
});
