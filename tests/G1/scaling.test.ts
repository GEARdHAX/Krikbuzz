import http from "node:http";
import { describe, it, expect, afterEach } from "vitest";
import { WebSocket } from "ws";
import { createInMemoryPubSub } from "../../backend/src/realtime/pubsub.js";
import {
  attachWebSocketGateway,
  type WsGatewayHandle,
} from "../../backend/src/realtime/wsGateway.js";

function listenOnRandomPort(server: http.Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        throw new Error("Unexpected server address");
      }
      resolve(address.port);
    });
  });
}

function connectClient(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function waitForOneMessage(ws: WebSocket): Promise<{ type: string; seq: number }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for message")), 1500);
    ws.once("message", (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString()) as { type: string; seq: number });
    });
  });
}

describe("G1 — Multi-Instance WebSocket Scaling", () => {
  const handles: Array<{ server: http.Server; gateway: WsGatewayHandle }> = [];

  afterEach(async () => {
    for (const item of handles) {
      await item.gateway.close();
      await new Promise<void>((resolve) => item.server.close(() => resolve()));
    }
    handles.length = 0;
  });

  it("distributes one published ball to clients connected to different WS instances", async () => {
    const pubsub = createInMemoryPubSub();

    const serverA = http.createServer();
    const serverB = http.createServer();
    const gatewayA = attachWebSocketGateway(serverA, { pubsub });
    const gatewayB = attachWebSocketGateway(serverB, { pubsub });
    handles.push({ server: serverA, gateway: gatewayA }, { server: serverB, gateway: gatewayB });

    const portA = await listenOnRandomPort(serverA);
    const portB = await listenOnRandomPort(serverB);

    const clientA = await connectClient(`ws://127.0.0.1:${portA}/ws?matchId=demo`);
    const clientB = await connectClient(`ws://127.0.0.1:${portB}/ws?matchId=demo`);

    const waitA = waitForOneMessage(clientA);
    const waitB = waitForOneMessage(clientB);

    await pubsub.publish(
      "krikbuzz:ball",
      JSON.stringify({
        type: "ball",
        matchId: "demo",
        seq: 55,
        ball: { seq: 55, batterRuns: 4 },
      })
    );

    const [msgA, msgB] = await Promise.all([waitA, waitB]);
    expect(msgA.seq).toBe(55);
    expect(msgB.seq).toBe(55);

    clientA.close();
    clientB.close();
    await pubsub.close();
  });
});
