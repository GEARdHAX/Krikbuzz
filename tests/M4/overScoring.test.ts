import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  predictionEventEmitter,
  scoreCompletedOver,
} from "../../backend/src/modules/predictions/predictions.service.js";
import { simulateNextBall } from "../../backend/src/modules/simulator/simulator.js";

// In-memory stand-in for the parts of Prisma the simulator and scorer use.
const { db } = vi.hoisted(() => {
  const db = {
    match: {
      id: "demo",
      currentInnings: 1,
      legalBalls: 0,
      lastSeq: 0,
      totalRuns: 0,
      wickets: 0,
      oversLimit: 20,
      teamA: "IND",
      teamB: "AUS",
    },
    predictions: [] as Array<{
      id: string;
      innings: number;
      over: number;
      bucket: string;
      points: number | null;
    }>,
    // Runs the database reports for the over being scored.
    runsInOverFromDb: 0,
  };
  return { db };
});

vi.mock("../../backend/src/config/db.js", () => {
  const tx = {
    match: {
      findUnique: async () => db.match,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(db.match, data);
        return db.match;
      },
    },
    ball: {
      create: async ({ data }: { data: Record<string, unknown> }) => ({
        id: `ball-${String(data.seq)}`,
        createdAt: new Date(),
        ...data,
      }),
    },
    outboxEvent: {
      create: async () => ({}),
    },
  };

  const prisma = {
    $transaction: async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    ball: {
      aggregate: async () => ({ _sum: { batterRuns: db.runsInOverFromDb, extras: 0 } }),
    },
    prediction: {
      findMany: async ({ where }: { where: { innings: number; over: number } }) =>
        db.predictions.filter(
          (prediction) =>
            prediction.points === null &&
            prediction.innings === where.innings &&
            prediction.over === where.over
        ),
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { points: number; scoredAt: Date };
      }) => {
        const prediction = db.predictions.find((item) => item.id === where.id);
        if (prediction) {
          prediction.points = data.points;
        }
        return prediction;
      },
    },
  };

  return { prisma };
});

const singleRun = {
  batterRuns: 1,
  extras: 0,
  extraType: "NONE" as const,
  isWicket: false,
  wicketType: null,
  summary: "Single taken.",
};

describe("M4 — scoring is triggered by the simulator", () => {
  beforeEach(() => {
    db.match.legalBalls = 0;
    db.match.lastSeq = 0;
    db.match.totalRuns = 0;
    db.match.wickets = 0;
    db.predictions.length = 0;
    db.runsInOverFromDb = 0;
  });

  it("scores the over on its sixth legal ball and tells the leaderboard", async () => {
    // Five legal balls already bowled, so this delivery is the sixth of over 0.
    db.match.legalBalls = 5;
    db.match.lastSeq = 5;
    db.predictions.push({ id: "p1", innings: 1, over: 0, bucket: "SIX_TO_TEN", points: null });
    db.runsInOverFromDb = 8; // Falls in the 6-10 bucket, so the prediction is exact.

    const scoredEvents: unknown[] = [];
    const listener = (payload: unknown) => scoredEvents.push(payload);
    predictionEventEmitter.on("scored", listener);

    try {
      await simulateNextBall("demo", singleRun);
    } finally {
      predictionEventEmitter.off("scored", listener);
    }

    expect(db.predictions[0].points).toBe(10);
    expect(scoredEvents).toEqual([{ matchId: "demo" }]);
  });

  it("does not score an over that is still in progress", async () => {
    db.match.legalBalls = 2; // Third ball of over 0 is not the sixth.
    db.match.lastSeq = 2;
    db.predictions.push({ id: "p2", innings: 1, over: 0, bucket: "SIX_TO_TEN", points: null });
    db.runsInOverFromDb = 8;

    await simulateNextBall("demo", singleRun);

    expect(db.predictions[0].points).toBeNull();
  });

  it("does not score the same over twice", async () => {
    db.predictions.push({ id: "p3", innings: 1, over: 0, bucket: "ZERO_TO_FIVE", points: null });
    db.runsInOverFromDb = 3;

    const firstCount = await scoreCompletedOver("demo", 1, 0, 3);
    const secondCount = await scoreCompletedOver("demo", 1, 0, 3);

    expect(firstCount).toBe(1);
    expect(secondCount).toBe(0);
    expect(db.predictions[0].points).toBe(10);
  });
});
