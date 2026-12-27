import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

const dbMock = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  matchFindUnique: vi.fn(),
  ballFindMany: vi.fn(),
}));

vi.mock("../../backend/src/config/db.js", () => ({
  prisma: {
    $queryRaw: dbMock.queryRaw,
    match: { findUnique: dbMock.matchFindUnique },
    ball: { findMany: dbMock.ballFindMany },
  },
}));

const simulate = vi.hoisted(() => ({ simulateNextBall: vi.fn() }));
vi.mock("../../backend/src/modules/simulator/simulator.js", () => ({
  simulateNextBall: simulate.simulateNextBall,
}));

import { createApp } from "../../backend/src/app.js";
import { signToken } from "../../backend/src/middleware/auth.js";

const adminToken = signToken({ id: "admin-1", email: "admin@krikbuzz.live", name: "Admin", role: "ADMIN" });
const fanToken = signToken({ id: "fan-1", email: "fan@example.com", name: "Fan", role: "FAN" });

const demoMatch = {
  battingTeam: "AUS",
  totalRuns: 29,
  wickets: 2,
  legalBalls: 15,
  oversLimit: 20,
  currentInnings: 1,
  lastSeq: 15,
};

function buildApp(deps = {}) {
  return createApp({
    getWsClientCount: () => 3,
    isSimulatorRunning: () => true,
    ...deps,
  });
}

beforeEach(() => {
  dbMock.queryRaw.mockReset().mockResolvedValue([{ "?column?": 1 }]);
  dbMock.matchFindUnique.mockReset().mockResolvedValue(demoMatch);
  dbMock.ballFindMany.mockReset().mockResolvedValue([
    { seq: 15, over: 2, ballInOver: 3, batter: "R. Sharma", bowler: "M. Starc", batterRuns: 4, extras: 0, isWicket: false, commentary: "Four." },
  ]);
  simulate.simulateNextBall.mockReset();
});

describe("Admin — access control", () => {
  it("rejects a request with no token", async () => {
    const res = await request(buildApp()).get("/api/admin/status");
    expect(res.status).toBe(401);
  });

  it("rejects a fan account on the status endpoint", async () => {
    const res = await request(buildApp())
      .get("/api/admin/status")
      .set("Authorization", `Bearer ${fanToken}`);
    expect(res.status).toBe(403);
  });

  it("rejects a fan account on manual simulation and does not simulate", async () => {
    const res = await request(buildApp())
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanToken}`);
    expect(res.status).toBe(403);
    expect(simulate.simulateNextBall).not.toHaveBeenCalled();
  });

  it("rejects manual simulation with no token", async () => {
    const res = await request(buildApp()).post("/api/matches/demo/simulate");
    expect(res.status).toBe(401);
    expect(simulate.simulateNextBall).not.toHaveBeenCalled();
  });
});

describe("Admin — status", () => {
  it("returns API, database, WebSocket, simulator, match and recent balls", async () => {
    const res = await request(buildApp())
      .get("/api/admin/status")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      api: "ok",
      database: "ok",
      websocket: { clients: 3 },
      simulator: { running: true, matchId: "demo" },
      ai: expect.any(Array),
      demoMatch: {
        battingTeam: "AUS",
        score: "29/2",
        overs: "2.3",
        oversLimit: 20,
        currentInnings: 1,
        lastSeq: 15,
      },
      recentBalls: [
        { seq: 15, over: "2.3", batter: "R. Sharma", bowler: "M. Starc", runs: 4, isWicket: false, commentary: "Four." },
      ],
    });
  });

  it("reports the database as down when the query fails, without exposing the error", async () => {
    dbMock.queryRaw.mockRejectedValueOnce(new Error("connection string password=secret"));
    const res = await request(buildApp())
      .get("/api/admin/status")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.database).toBe("error");
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });

  it("reports unknown WebSocket and simulator state when not wired in", async () => {
    const res = await request(createApp())
      .get("/api/admin/status")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.body.websocket.clients).toBeNull();
    expect(res.body.simulator.running).toBeNull();
  });
});

describe("Admin — manual simulation", () => {
  it("simulates one ball for an admin and returns the event", async () => {
    simulate.simulateNextBall.mockResolvedValueOnce({ type: "ball", matchId: "demo", seq: 16, ball: {} });

    const res = await request(buildApp())
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.event.seq).toBe(16);
    expect(simulate.simulateNextBall).toHaveBeenCalledTimes(1);
    expect(simulate.simulateNextBall).toHaveBeenCalledWith("demo");
  });

  it("rejects a second request while one ball is still being simulated", async () => {
    let finish: (value: unknown) => void = () => {};
    simulate.simulateNextBall.mockImplementationOnce(
      () => new Promise((resolve) => { finish = resolve; })
    );
    const app = buildApp();

    // .then() starts the supertest request; without it the request is never sent.
    const first = request(app).post("/api/matches/demo/simulate").set("Authorization", `Bearer ${adminToken}`).then((res) => res);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await request(app).post("/api/matches/demo/simulate").set("Authorization", `Bearer ${adminToken}`);
    finish({ type: "ball", matchId: "demo", seq: 16, ball: {} });
    const firstRes = await first;

    expect(second.status).toBe(429);
    expect(firstRes.status).toBe(200);
    expect(simulate.simulateNextBall).toHaveBeenCalledTimes(1);
  });

  it("allows a new request after the previous one finishes", async () => {
    simulate.simulateNextBall.mockResolvedValue({ type: "ball", matchId: "demo", seq: 16, ball: {} });
    const app = buildApp();

    const first = await request(app).post("/api/matches/demo/simulate").set("Authorization", `Bearer ${adminToken}`);
    const second = await request(app).post("/api/matches/demo/simulate").set("Authorization", `Bearer ${adminToken}`);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });

  it("releases the lock when simulation fails", async () => {
    simulate.simulateNextBall.mockRejectedValueOnce(new Error("db down"));
    simulate.simulateNextBall.mockResolvedValueOnce({ type: "ball", matchId: "demo", seq: 16, ball: {} });
    const app = buildApp();

    const failed = await request(app).post("/api/matches/demo/simulate").set("Authorization", `Bearer ${adminToken}`);
    const retry = await request(app).post("/api/matches/demo/simulate").set("Authorization", `Bearer ${adminToken}`);

    expect(failed.status).toBe(500);
    expect(retry.status).toBe(200);
  });
});
