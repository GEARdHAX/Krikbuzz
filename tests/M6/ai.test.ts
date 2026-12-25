import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../backend/src/app.js";
import {
  generateAndSaveCommentary,
  resetCommentaryCache,
  type BallCommentaryInput,
} from "../../backend/src/modules/ai/ai.commentary.js";
import type { AiProvider } from "../../backend/src/modules/ai/ai.provider.js";

const { mockDb } = vi.hoisted(() => {
  const sampleMatch = {
    id: "demo",
    battingTeam: "IND",
    bowlingTeam: "AUS",
    totalRuns: 24,
    wickets: 1,
    legalBalls: 12,
  };

  const sampleBalls = [
    {
      id: "b1",
      matchId: "demo",
      seq: 1,
      innings: 1,
      over: 0,
      ballInOver: 1,
      batter: "R. Sharma",
      bowler: "M. Starc",
      batterRuns: 6,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      commentary: null as string | null,
    },
    {
      id: "b2",
      matchId: "demo",
      seq: 2,
      innings: 1,
      over: 0,
      ballInOver: 2,
      batter: "R. Sharma",
      bowler: "M. Starc",
      batterRuns: 4,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      commentary: null as string | null,
    },
    {
      id: "b3",
      matchId: "demo",
      seq: 3,
      innings: 1,
      over: 1,
      ballInOver: 1,
      batter: "V. Kohli",
      bowler: "P. Cummins",
      batterRuns: 4,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      commentary: null as string | null,
    },
    {
      id: "b4",
      matchId: "demo",
      seq: 4,
      innings: 1,
      over: 1,
      ballInOver: 2,
      batter: "R. Sharma",
      bowler: "P. Cummins",
      batterRuns: 0,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: true,
      wicketType: "CAUGHT",
      commentary: null as string | null,
    },
  ];

  const mockDb = {
    match: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        return where.id === "demo" ? sampleMatch : null;
      },
    },
    ball: {
      findMany: async ({ where }: { where: { matchId: string } }) => {
        return sampleBalls.filter((b) => b.matchId === where.matchId);
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { commentary: string };
      }) => {
        const target = sampleBalls.find((b) => b.id === where.id);
        if (target) {
          target.commentary = data.commentary;
        }
        return target;
      },
    },
  };

  return { mockDb };
});

vi.mock("../../backend/src/config/db.js", () => {
  return { prisma: mockDb };
});

const sampleBall: BallCommentaryInput = {
  id: "ball-101",
  matchId: "demo",
  seq: 101,
  over: 2,
  ballInOver: 3,
  batter: "V. Kohli",
  bowler: "M. Starc",
  batterRuns: 4,
  extras: 0,
  extraType: "NONE",
  isWicket: false,
  wicketType: null,
};

describe("M6 — AI Features and Grounding", () => {
  const app = createApp();

  beforeEach(() => {
    resetCommentaryCache();
  });

  it("generates commentary for a ball using deterministic fallback", async () => {
    const event = await generateAndSaveCommentary(sampleBall, null);

    expect(event.type).toBe("commentary");
    expect(event.seq).toBe(101);
    expect(event.commentary).toContain("FOUR!");
    expect(event.commentary).toContain("V. Kohli");
  });

  it("handles AI provider failure gracefully without blocking ball delivery", async () => {
    const failingProvider: AiProvider = {
      name: "failing-mock",
      generateText: async () => {
        throw new Error("Upstream API down");
      },
    };

    const event = await generateAndSaveCommentary(sampleBall, failingProvider);
    expect(event.commentary).toContain("FOUR!");
  });

  it("does not duplicate commentary generation for the same ball (idempotent)", async () => {
    let callCount = 0;
    const countingProvider: AiProvider = {
      name: "counting-mock",
      generateText: async () => {
        callCount += 1;
        return "2.3 Cracking boundary off the back foot by Kohli.";
      },
    };

    const first = await generateAndSaveCommentary(sampleBall, countingProvider);
    const second = await generateAndSaveCommentary(sampleBall, countingProvider);

    expect(callCount).toBe(1);
    expect(first.commentary).toBe(second.commentary);
  });

  it("handles AI provider timeout safely", async () => {
    const slowProvider: AiProvider = {
      name: "slow-mock",
      generateText: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve("Too late"), 5000);
        }),
    };

    const event = await generateAndSaveCommentary(sampleBall, slowProvider);
    expect(event.commentary).toContain("FOUR!");
  });

  it("answers top scorer and run statistics accurately from database", async () => {
    const topScorer = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "Who is the top scorer?" });

    expect(topScorer.status).toBe(200);
    expect(topScorer.body.grounded).toBe(true);
    expect(topScorer.body.answer).toContain("R. Sharma");
    expect(topScorer.body.answer).toContain("10 runs");

    const playerRuns = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "How many runs has Kohli scored?" });

    expect(playerRuns.status).toBe(200);
    expect(playerRuns.body.grounded).toBe(true);
    expect(playerRuns.body.answer).toContain("4 runs");

    const runRate = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the current run rate?" });

    expect(runRate.status).toBe(200);
    expect(runRate.body.answer).toContain("12");
  });

  it("refuses unsupported questions without inventing facts", async () => {
    const res = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What will the weather be like tomorrow?" });

    expect(res.status).toBe(200);
    expect(res.body.grounded).toBe(false);
    expect(res.body.intent).toBe("UNSUPPORTED");
  });
});
