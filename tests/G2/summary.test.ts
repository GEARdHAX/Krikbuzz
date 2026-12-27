import { describe, it, expect, vi } from "vitest";
import {
  generateInningsSummary,
  summaryEventEmitter,
  type InningsSummary,
} from "../../backend/src/modules/ai/ai.summary.js";
import type { AiProvider } from "../../backend/src/modules/ai/ai.provider.js";

const { sampleBalls } = vi.hoisted(() => {
  const sampleBalls = [
    { seq: 1, innings: 1, over: 0, batter: "R. Sharma", bowler: "M. Starc", batterRuns: 4, extras: 0, isLegal: true, isWicket: false },
    { seq: 2, innings: 1, over: 0, batter: "R. Sharma", bowler: "M. Starc", batterRuns: 6, extras: 0, isLegal: true, isWicket: false },
    { seq: 3, innings: 1, over: 0, batter: "R. Sharma", bowler: "M. Starc", batterRuns: 0, extras: 0, isLegal: true, isWicket: true },
    { seq: 4, innings: 1, over: 1, batter: "V. Kohli", bowler: "P. Cummins", batterRuns: 2, extras: 0, isLegal: true, isWicket: false },
    { seq: 5, innings: 1, over: 1, batter: "V. Kohli", bowler: "P. Cummins", batterRuns: 4, extras: 0, isLegal: true, isWicket: false },
    { seq: 6, innings: 1, over: 1, batter: "V. Kohli", bowler: "P. Cummins", batterRuns: 1, extras: 0, isLegal: true, isWicket: false },
  ];
  return { sampleBalls };
});

vi.mock("../../backend/src/config/db.js", () => {
  return {
    prisma: {
      ball: {
        findMany: async () => sampleBalls,
      },
    },
  };
});

describe("G2 — AI Innings Summary", () => {
  it("generates three grounded highlights matching innings statistics", async () => {
    const emitted: InningsSummary[] = [];
    const listener = (s: InningsSummary) => emitted.push(s);
    summaryEventEmitter.on("innings_summary", listener);

    const summary = await generateInningsSummary("demo", 1, null);
    summaryEventEmitter.off("innings_summary", listener);

    expect(summary.totalRuns).toBe(17);
    expect(summary.wickets).toBe(1);
    expect(summary.overs).toBe("1.0");
    expect(summary.highlights.length).toBe(3);
    expect(summary.highlights[1]).toContain("R. Sharma");
    expect(summary.highlights[1]).toContain("10 runs");
    expect(summary.highlights[2]).toContain("M. Starc");
    expect(emitted.length).toBe(1);
  });

  it("falls back cleanly to deterministic highlights when AI provider fails", async () => {
    const failingProvider: AiProvider = {
      name: "failing",
      generateText: async () => {
        throw new Error("Provider error");
      },
    };

    const summary = await generateInningsSummary("demo", 1, failingProvider);
    expect(summary.highlights.length).toBe(3);
    expect(summary.highlights[0]).toContain("17/1");
  });

  it("does not call the model unless INNINGS_SUMMARY_AI is true", async () => {
    const generateText = vi.fn(async () => "a\nb\nc");
    const provider: AiProvider = { name: "spy", generateText };

    await generateInningsSummary("demo", 1, provider);
    expect(generateText).not.toHaveBeenCalled();
  });
});
