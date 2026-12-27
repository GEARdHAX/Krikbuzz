import { describe, it, expect } from "vitest";
import { computeMatchStats } from "../../frontend/src/lib/matchStats";
import type { Ball } from "../../frontend/src/types";

function ball(overrides: Partial<Ball>): Ball {
  return {
    id: "x", matchId: "demo", seq: 1, innings: 1, over: 0, ballInOver: 1,
    batter: "A", bowler: "B", batterRuns: 0, extras: 0, extraType: "NONE",
    isLegal: true, isWicket: false, wicketType: null, commentary: null,
    ...overrides,
  };
}

describe("M7 — match statistics", () => {
  it("counts fours, sixes, dot balls, extras and wickets", () => {
    const stats = computeMatchStats([
      ball({ batterRuns: 4 }),
      ball({ batterRuns: 6 }),
      ball({ batterRuns: 0 }),
      ball({ batterRuns: 0, extras: 1, extraType: "WIDE", isLegal: false }),
      ball({ batterRuns: 0, isWicket: true, wicketType: "BOWLED" }),
    ]);

    expect(stats).toEqual({ fours: 1, sixes: 1, dotBalls: 2, extras: 1, wickets: 1 });
  });

  it("does not count a wide as a dot ball", () => {
    const stats = computeMatchStats([ball({ batterRuns: 0, extras: 1, extraType: "WIDE", isLegal: false })]);
    expect(stats.dotBalls).toBe(0);
  });

  it("returns zeros for no balls", () => {
    expect(computeMatchStats([])).toEqual({ fours: 0, sixes: 0, dotBalls: 0, extras: 0, wickets: 0 });
  });
});
