import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../backend/src/app.js";
import {
  calculateRunRate,
  computeScoreboard,
  formatOvers,
  isLegalDelivery,
} from "../../backend/src/modules/matches/scoreboard.js";
import {
  MatchSimulator,
  simulateNextBall,
} from "../../backend/src/modules/simulator/simulator.js";

interface StoredMatch {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversLimit: number;
  status: "LIVE" | "COMPLETED";
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  lastSeq: number;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredBall {
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  batterRuns: number;
  extras: number;
  extraType: "NONE" | "WIDE" | "NO_BALL" | "BYE" | "LEG_BYE";
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  commentary: string | null;
  createdAt: Date;
}

const { matches, balls, outboxEvents, mockTx, resetStore } = vi.hoisted(() => {
  const matches = new Map<string, StoredMatch>();
  const balls: StoredBall[] = [];
  const outboxEvents: Array<{ matchId: string; seq: number; type: string }> = [];
  let ballIdCounter = 1;

  function resetStore(): void {
    matches.clear();
    balls.length = 0;
    outboxEvents.length = 0;
    ballIdCounter = 1;

    matches.set("demo", {
      id: "demo",
      title: "India vs Australia — Live T20 Demo",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      status: "LIVE",
      currentInnings: 1,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      lastSeq: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  const mockTx = {
    match: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        return matches.get(where.id) ?? null;
      },
      findMany: async () => {
        return Array.from(matches.values());
      },
      upsert: async ({
        where,
        create,
      }: {
        where: { id: string };
        create: Omit<StoredMatch, "createdAt" | "updatedAt">;
      }) => {
        const existing = matches.get(where.id);
        if (existing) {
          return existing;
        }
        const created: StoredMatch = {
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        matches.set(where.id, created);
        return created;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredMatch>;
      }) => {
        const existing = matches.get(where.id);
        if (!existing) {
          throw new Error("Match not found");
        }
        const updated = { ...existing, ...data, updatedAt: new Date() };
        matches.set(where.id, updated);
        return updated;
      },
    },
    ball: {
      create: async ({ data }: { data: Omit<StoredBall, "id" | "createdAt"> }) => {
        const ball: StoredBall = {
          ...data,
          id: `ball-${ballIdCounter++}`,
          createdAt: new Date(),
        };
        balls.push(ball);
        return ball;
      },
      findMany: async ({
        where,
      }: {
        where: { matchId: string; seq: { gt: number } };
      }) => {
        return balls
          .filter((ball) => ball.matchId === where.matchId && ball.seq > where.seq.gt)
          .sort((a, b) => a.seq - b.seq);
      },
    },
    outboxEvent: {
      create: async ({
        data,
      }: {
        data: { matchId: string; seq: number; type: string };
      }) => {
        outboxEvents.push(data);
        return data;
      },
    },
  };

  return { matches, balls, outboxEvents, mockTx, resetStore };
});

vi.mock("../../backend/src/config/db.js", () => {
  return {
    prisma: {
      ...mockTx,
      $transaction: async <T>(callback: (tx: typeof mockTx) => Promise<T>) => {
        return callback(mockTx);
      },
    },
  };
});

describe("M2 — Live Feed and Data Model", () => {
  const app = createApp();

  beforeEach(() => {
    resetStore();
  });

  it("exposes the always-live demo match via GET /api/matches", async () => {
    const response = await request(app).get("/api/matches");

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.matches)).toBe(true);
    expect(response.body.matches[0].id).toBe("demo");
    expect(response.body.matches[0].status).toBe("LIVE");
  });

  it("produces deliveries with strictly increasing sequence numbers and persists them", async () => {
    const first = await simulateNextBall("demo", {
      batterRuns: 4,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Four!",
    });
    const second = await simulateNextBall("demo", {
      batterRuns: 1,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Single.",
    });

    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(balls.length).toBe(2);
    expect(outboxEvents.length).toBe(2);

    const response = await request(app).get("/api/matches/demo/balls?since=1");
    expect(response.status).toBe(200);
    expect(response.body.balls.length).toBe(1);
    expect(response.body.balls[0].seq).toBe(2);
  });

  it("handles legal and illegal deliveries accurately", async () => {
    expect(isLegalDelivery("WIDE")).toBe(false);
    expect(isLegalDelivery("NO_BALL")).toBe(false);
    expect(isLegalDelivery("BYE")).toBe(true);
    expect(isLegalDelivery("LEG_BYE")).toBe(true);
    expect(isLegalDelivery("NONE")).toBe(true);

    await simulateNextBall("demo", {
      batterRuns: 0,
      extras: 1,
      extraType: "WIDE",
      isWicket: false,
      wicketType: null,
      summary: "Wide",
    });
    await simulateNextBall("demo", {
      batterRuns: 0,
      extras: 1,
      extraType: "NO_BALL",
      isWicket: false,
      wicketType: null,
      summary: "No ball",
    });
    await simulateNextBall("demo", {
      batterRuns: 0,
      extras: 1,
      extraType: "BYE",
      isWicket: false,
      wicketType: null,
      summary: "Bye",
    });
    await simulateNextBall("demo", {
      batterRuns: 0,
      extras: 1,
      extraType: "LEG_BYE",
      isWicket: false,
      wicketType: null,
      summary: "Leg bye",
    });

    const match = matches.get("demo")!;
    expect(match.totalRuns).toBe(4);
    // Only BYE and LEG_BYE are legal; WIDE and NO_BALL do not count.
    expect(match.legalBalls).toBe(2);
    expect(formatOvers(match.legalBalls)).toBe("0.2");
  });

  it("computes scoreboard overs, wickets, extras, and run rate correctly", () => {
    const scoreboard = computeScoreboard(
      [
        { innings: 1, over: 0, ballInOver: 1, batterRuns: 4, extras: 0, extraType: "NONE", isLegal: true, isWicket: false },
        { innings: 1, over: 0, ballInOver: 1, batterRuns: 0, extras: 1, extraType: "WIDE", isLegal: false, isWicket: false },
        { innings: 1, over: 0, ballInOver: 2, batterRuns: 6, extras: 0, extraType: "NONE", isLegal: true, isWicket: false },
        { innings: 1, over: 0, ballInOver: 3, batterRuns: 0, extras: 0, extraType: "NONE", isLegal: true, isWicket: true },
        { innings: 1, over: 0, ballInOver: 4, batterRuns: 1, extras: 0, extraType: "NONE", isLegal: true, isWicket: false },
        { innings: 1, over: 0, ballInOver: 5, batterRuns: 0, extras: 0, extraType: "NONE", isLegal: true, isWicket: false },
        { innings: 1, over: 0, ballInOver: 6, batterRuns: 2, extras: 0, extraType: "NONE", isLegal: true, isWicket: false },
      ],
      1
    );

    expect(scoreboard.totalRuns).toBe(14);
    expect(scoreboard.wickets).toBe(1);
    expect(scoreboard.extras).toBe(1);
    expect(scoreboard.legalBalls).toBe(6);
    expect(scoreboard.overs).toBe("1.0");
    expect(scoreboard.runRate).toBe(calculateRunRate(14, 6));
  });

  it("recovers sequence and match state after a simulator restart", async () => {
    const sim1 = new MatchSimulator("demo", 5000);
    await sim1.start();
    await simulateNextBall("demo", {
      batterRuns: 2,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Two",
    });
    sim1.stop();

    // Simulate process restart with a new simulator instance reading from DB.
    const sim2 = new MatchSimulator("demo", 5000);
    await sim2.start();
    const afterRestart = await simulateNextBall("demo", {
      batterRuns: 6,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Six",
    });
    sim2.stop();

    expect(afterRestart.seq).toBe(2);
    expect(afterRestart.ball.totalRuns).toBe(8);
    expect(afterRestart.ball.overs).toBe("0.2");
  });
});
