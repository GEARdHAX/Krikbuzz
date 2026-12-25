import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../backend/src/app.js";
import { signToken } from "../../backend/src/middleware/auth.js";
import {
  calculatePredictionPoints,
  getActualBucket,
} from "../../backend/src/modules/predictions/predictions.scoring.js";
import { scoreCompletedOver } from "../../backend/src/modules/predictions/predictions.service.js";

interface StoredPrediction {
  id: string;
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS";
  points: number | null;
  scoredAt: Date | null;
  createdAt: Date;
}

const { state, mockTx, resetState } = vi.hoisted(() => {
  const users = new Map<string, { id: string; name: string }>([
    ["u1", { id: "u1", name: "Alice" }],
    ["u2", { id: "u2", name: "Bob" }],
    ["u3", { id: "u3", name: "Charlie" }],
  ]);

  const state = {
    match: {
      id: "demo",
      currentInnings: 1,
      legalBalls: 12, // Start of over 2 (overs 0 and 1 completed)
    },
    predictions: [] as StoredPrediction[],
    nextId: 1,
  };

  function resetState(): void {
    state.match = { id: "demo", currentInnings: 1, legalBalls: 12 };
    state.predictions = [];
    state.nextId = 1;
  }

  const mockTx = {
    match: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        return where.id === state.match.id ? state.match : null;
      },
    },
    prediction: {
      findUnique: async ({
        where,
      }: {
        where: {
          matchId_userId_innings_over: {
            matchId: string;
            userId: string;
            innings: number;
            over: number;
          };
        };
      }) => {
        const key = where.matchId_userId_innings_over;
        return (
          state.predictions.find(
            (p) =>
              p.matchId === key.matchId &&
              p.userId === key.userId &&
              p.innings === key.innings &&
              p.over === key.over
          ) ?? null
        );
      },
      create: async ({
        data,
      }: {
        data: Omit<StoredPrediction, "id" | "points" | "scoredAt" | "createdAt">;
      }) => {
        const exists = state.predictions.some(
          (p) =>
            p.matchId === data.matchId &&
            p.userId === data.userId &&
            p.innings === data.innings &&
            p.over === data.over
        );
        if (exists) {
          const err = new Error("Unique constraint failed") as Error & { code?: string };
          err.code = "P2002";
          throw err;
        }
        const created: StoredPrediction = {
          ...data,
          id: `pred-${state.nextId++}`,
          points: null,
          scoredAt: null,
          createdAt: new Date(),
        };
        state.predictions.push(created);
        return created;
      },
      findMany: async ({
        where,
        include,
      }: {
        where: { matchId: string; innings?: number; over?: number; points?: null | { not: null } };
        include?: { user?: boolean };
      }) => {
        return state.predictions
          .filter((p) => {
            if (p.matchId !== where.matchId) return false;
            if (where.innings !== undefined && p.innings !== where.innings) return false;
            if (where.over !== undefined && p.over !== where.over) return false;
            if (where.points === null && p.points !== null) return false;
            if (where.points && typeof where.points === "object" && "not" in where.points && p.points === null) {
              return false;
            }
            return true;
          })
          .map((p) => {
            if (include?.user) {
              return { ...p, user: users.get(p.userId) ?? { id: p.userId, name: "Unknown" } };
            }
            return p;
          });
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { points: number; scoredAt: Date };
      }) => {
        const target = state.predictions.find((p) => p.id === where.id);
        if (!target) throw new Error("Prediction not found");
        target.points = data.points;
        target.scoredAt = data.scoredAt;
        return target;
      },
    },
  };

  return { state, mockTx, resetState };
});

vi.mock("../../backend/src/config/db.js", () => {
  return {
    prisma: {
      ...mockTx,
      $transaction: async <T>(cb: (tx: typeof mockTx) => Promise<T>) => cb(mockTx),
    },
  };
});

describe("M4 — Predictions and Leaderboard", () => {
  const app = createApp();
  const aliceToken = signToken({ id: "u1", email: "alice@test.com", name: "Alice", role: "FAN" });
  const bobToken = signToken({ id: "u2", email: "bob@test.com", name: "Bob", role: "FAN" });
  const charlieToken = signToken({ id: "u3", email: "charlie@test.com", name: "Charlie", role: "FAN" });

  beforeEach(() => {
    resetState();
  });

  it("accepts a valid prediction for an upcoming over", async () => {
    const res = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ innings: 1, over: 5, bucket: "6-10" });

    expect(res.status).toBe(201);
    expect(res.body.prediction.bucket).toBe("6-10");
  });

  it("rejects duplicate predictions for the same over", async () => {
    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ innings: 1, over: 5, bucket: "6-10" });

    const duplicate = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ innings: 1, over: 5, bucket: "11+" });

    expect(duplicate.status).toBe(409);
  });

  it("rejects predictions after the over has started", async () => {
    state.match.legalBalls = 13; // Over 2 has already started (ball 13)
    const late = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ innings: 1, over: 2, bucket: "0-5" });

    expect(late.status).toBe(409);
  });

  it("scores exact (10), adjacent (3), and wrong (0) predictions accurately", () => {
    expect(getActualBucket(8)).toBe("6-10");
    expect(calculatePredictionPoints("6-10", "6-10")).toBe(10);
    expect(calculatePredictionPoints("0-5", "6-10")).toBe(3);
    expect(calculatePredictionPoints("11+", "6-10")).toBe(3);
    expect(calculatePredictionPoints("0-5", "11+")).toBe(0);
  });

  it("handles concurrent duplicate submissions cleanly", async () => {
    const [r1, r2] = await Promise.all([
      request(app)
        .post("/api/matches/demo/predictions")
        .set("Authorization", `Bearer ${aliceToken}`)
        .send({ innings: 1, over: 6, bucket: "0-5" }),
      request(app)
        .post("/api/matches/demo/predictions")
        .set("Authorization", `Bearer ${aliceToken}`)
        .send({ innings: 1, over: 6, bucket: "6-10" }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  it("ranks the leaderboard correctly after scoring an over", async () => {
    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ innings: 1, over: 5, bucket: "6-10" });
    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ innings: 1, over: 5, bucket: "11+" });
    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${charlieToken}`)
      .send({ innings: 1, over: 5, bucket: "0-5" });

    // Over 5 finishes with 12 runs -> actual bucket is "11+"
    await scoreCompletedOver("demo", 1, 5, 12);

    const leaderboardRes = await request(app).get("/api/matches/demo/leaderboard");
    expect(leaderboardRes.status).toBe(200);
    expect(leaderboardRes.body.leaderboard).toEqual([
      { rank: 1, userId: "u2", name: "Bob", points: 10 },
      { rank: 2, userId: "u1", name: "Alice", points: 3 },
      { rank: 3, userId: "u3", name: "Charlie", points: 0 },
    ]);
  });
});
