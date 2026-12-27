import http from "node:http";
import { describe, it, expect, afterEach } from "vitest";
import { WebSocket } from "ws";
import { createRedisPubSub } from "../../backend/src/realtime/redisPubSub.js";
import { attachWebSocketGateway, BALL_CHANNEL } from "../../backend/src/realtime/wsGateway.js";

// Runs only when a Redis server is available, e.g. REDIS_TEST_URL=redis://localhost:6379
const REDIS_URL = process.env.REDIS_TEST_URL;

function listenOnRandomPort(server: http.Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : 0);
    });
  });
}

function waitForFrame(ws: WebSocket, predicate: (frame: Record<string, unknown>) => boolean): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no matching frame")), 5000);
    ws.on("message", (raw) => {
      const frame = JSON.parse(String(raw)) as Record<string, unknown>;
      if (predicate(frame)) {
        clearTimeout(timer);
        resolve(frame);
      }
    });
  });
}

describe.skipIf(!REDIS_URL)("G1 — Redis Pub/Sub across two instances", () => {
  const cleanup: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    for (const fn of cleanup.splice(0)) {
      await fn();
    }
  });

  it("delivers a ball published on instance A to a client on instance B", async () => {
    const busA = createRedisPubSub(REDIS_URL!);
    const busB = createRedisPubSub(REDIS_URL!);
    cleanup.push(() => busA.close(), () => busB.close());

    const serverA = http.createServer();
    const serverB = http.createServer();
    const gatewayA = attachWebSocketGateway(serverA, { pubsub: busA });
    const gatewayB = attachWebSocketGateway(serverB, { pubsub: busB });
    cleanup.push(() => gatewayA.close(), () => gatewayB.close());
    const portB = await listenOnRandomPort(serverB);
    await listenOnRandomPort(serverA);
    cleanup.push(() => new Promise<void>((resolve) => serverA.close(() => resolve())));
    cleanup.push(() => new Promise<void>((resolve) => serverB.close(() => resolve())));

    // Unique match id so other test runs on the same Redis do not interfere.
    const matchId = `redis-test-${Date.now()}`;
    const client = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=${matchId}`);
    cleanup.push(() => client.close());
    await new Promise<void>((resolve, reject) => {
      client.once("open", () => resolve());
      client.once("error", reject);
    });

    const received = waitForFrame(client, (frame) => frame.type === "ball" && frame.seq === 42);
    // Give the subscriber on instance B a moment to be registered with Redis.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await busA.publish(
      BALL_CHANNEL,
      JSON.stringify({ type: "ball", matchId, seq: 42, ball: { batterRuns: 4 } })
    );

    const frame = await received;
    expect(frame).toMatchObject({ type: "ball", seq: 42, matchId });
  });
});
