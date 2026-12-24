import http from "node:http";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { WebSocket } from "ws";
import { attachWebSocketGateway, type WsGatewayHandle } from "../../backend/src/realtime/wsGateway.js";
import { ballEventEmitter, type SimulatedDeliveryEvent } from "../../backend/src/modules/simulator/simulator.js";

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
  extraType: "NONE";
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  commentary: string | null;
  createdAt: Date;
}

const { storedBalls, resetBalls } = vi.hoisted(() => {
  const storedBalls: StoredBall[] = [];
  function resetBalls(): void {
    storedBalls.length = 0;
  }
  return { storedBalls, resetBalls };
});

vi.mock("../../backend/src/modules/matches/matches.service.js", () => {
  return {
    getBallsSince: async (matchId: string, since: number) => {
      const balls = storedBalls
        .filter((ball) => ball.matchId === matchId && ball.seq > since)
        .sort((a, b) => a.seq - b.seq);
      return { balls };
    },
  };
});

function createBallEvent(matchId: string, seq: number): SimulatedDeliveryEvent {
  return {
    type: "ball",
    matchId,
    seq,
    ball: {
      id: `ball-${seq}`,
      matchId,
      seq,
      innings: 1,
      over: Math.floor((seq - 1) / 6),
      ballInOver: ((seq - 1) % 6) + 1,
      batter: "R. Sharma",
      bowler: "M. Starc",
      batterRuns: 1,
      extras: 0,
      extraType: "NONE",
      isLegal: true,
      isWicket: false,
      wicketType: null,
      commentary: "Single taken.",
      overs: `0.${((seq - 1) % 6) + 1}`,
      totalRuns: seq,
      wickets: 0,
    },
  };
}

function connectClient(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function waitForMessages(ws: WebSocket, count: number, timeoutMs = 1500): Promise<Array<{ type: string; seq: number }>> {
  return new Promise((resolve, reject) => {
    const received: Array<{ type: string; seq: number }> = [];
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${count} messages; got ${received.length}`));
    }, timeoutMs);

    ws.on("message", (data) => {
      const parsed = JSON.parse(data.toString()) as { type: string; seq: number };
      received.push(parsed);
      if (received.length >= count) {
        clearTimeout(timer);
        resolve(received);
      }
    });
  });
}

describe("M3 — Real-Time WebSocket Delivery", () => {
  let server: http.Server;
  let gateway: WsGatewayHandle;
  let baseUrl: string;

  beforeEach(async () => {
    resetBalls();
    server = http.createServer();
    gateway = attachWebSocketGateway(server);

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Unexpected server address");
    }
    baseUrl = `ws://127.0.0.1:${address.port}/ws`;
  });

  afterEach(async () => {
    await gateway.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("delivers the same live ball in sequence order to multiple clients", async () => {
    const c1 = await connectClient(`${baseUrl}?matchId=demo`);
    const c2 = await connectClient(`${baseUrl}?matchId=demo`);

    const p1 = waitForMessages(c1, 2);
    const p2 = waitForMessages(c2, 2);

    ballEventEmitter.emit("ball", createBallEvent("demo", 1));
    ballEventEmitter.emit("ball", createBallEvent("demo", 2));

    const [m1, m2] = await Promise.all([p1, p2]);
    expect(m1.map((m) => m.seq)).toEqual([1, 2]);
    expect(m2.map((m) => m.seq)).toEqual([1, 2]);

    c1.close();
    c2.close();
  });

  it("replays missed balls on reconnect without duplicates or gaps", async () => {
    for (let seq = 1; seq <= 3; seq++) {
      storedBalls.push({
        id: `ball-${seq}`,
        matchId: "demo",
        seq,
        innings: 1,
        over: 0,
        ballInOver: seq,
        batter: "R. Sharma",
        bowler: "M. Starc",
        batterRuns: 1,
        extras: 0,
        extraType: "NONE",
        isLegal: true,
        isWicket: false,
        wicketType: null,
        commentary: "Single.",
        createdAt: new Date(),
      });
    }

    const client = new WebSocket(`${baseUrl}?matchId=demo&since=1`);
    const messagesPromise = waitForMessages(client, 3);
    await new Promise<void>((resolve, reject) => {
      client.once("open", () => resolve());
      client.once("error", reject);
    });

    // Emit live event seq=4 and duplicate seq=3 during/after replay window.
    ballEventEmitter.emit("ball", createBallEvent("demo", 3));
    ballEventEmitter.emit("ball", createBallEvent("demo", 4));

    const messages = await messagesPromise;
    expect(messages.map((m) => m.seq)).toEqual([2, 3, 4]);

    client.close();
  });

  it("cleans up disconnected clients", async () => {
    const client = await connectClient(`${baseUrl}?matchId=demo`);
    expect(gateway.getClientCount("demo")).toBe(1);

    await new Promise<void>((resolve) => {
      client.once("close", () => resolve());
      client.close();
    });

    // Allow close handler to run.
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(gateway.getClientCount("demo")).toBe(0);
  });

  it("delivers every live ball to 50 simultaneous clients within 1 second", async () => {
    const CLIENT_COUNT = 50;
    const clients = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () => connectClient(`${baseUrl}?matchId=demo`))
    );

    expect(gateway.getClientCount("demo")).toBe(CLIENT_COUNT);

    const startTime = Date.now();
    const waitPromises = clients.map((client) => waitForMessages(client, 1, 1000));

    ballEventEmitter.emit("ball", createBallEvent("demo", 101));

    const results = await Promise.all(waitPromises);
    const elapsedMs = Date.now() - startTime;

    expect(elapsedMs).toBeLessThan(1000);
    for (const messages of results) {
      expect(messages.length).toBe(1);
      expect(messages[0].type).toBe("ball");
      expect(messages[0].seq).toBe(101);
    }

    for (const client of clients) {
      client.close();
    }
  });
});
