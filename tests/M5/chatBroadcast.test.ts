import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it, expect, afterEach, vi } from "vitest";
import { WebSocket } from "ws";
import { attachWebSocketGateway, type WsGatewayHandle } from "../../backend/src/realtime/wsGateway.js";
import { chatEventEmitter } from "../../backend/src/modules/chat/chat.service.js";
import { predictionEventEmitter } from "../../backend/src/modules/predictions/predictions.service.js";

// The gateway only needs these emitters; the database is never touched.
vi.mock("../../backend/src/config/db.js", () => ({ prisma: {} }));

interface Frame {
  type: string;
  [key: string]: unknown;
}

let server: http.Server | null = null;
let gateway: WsGatewayHandle | null = null;
const sockets: WebSocket[] = [];

async function startGateway(): Promise<string> {
  server = http.createServer();
  gateway = attachWebSocketGateway(server);
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as AddressInfo;
  return `ws://127.0.0.1:${port}/ws`;
}

// Connects a client and resolves once it is ready to receive frames.
function connect(url: string): Promise<{ socket: WebSocket; frames: Frame[] }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const frames: Frame[] = [];
    sockets.push(socket);
    socket.on("message", (data) => frames.push(JSON.parse(data.toString()) as Frame));
    socket.once("open", () => resolve({ socket, frames }));
    socket.once("error", reject);
  });
}

function waitUntil(condition: () => boolean, timeoutMs = 1500): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (condition()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error("Timed out waiting for a WebSocket frame"));
      }
    }, 10);
  });
}

afterEach(async () => {
  for (const socket of sockets.splice(0)) {
    socket.close();
  }
  await gateway?.close();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  gateway = null;
  server = null;
});

describe("M5 — chat distribution over WebSocket", () => {
  it("sends a posted chat message to clients watching the same match", async () => {
    const url = await startGateway();
    const { frames } = await connect(`${url}?matchId=demo`);

    chatEventEmitter.emit("chat", {
      type: "chat",
      matchId: "demo",
      message: {
        id: "m1",
        matchId: "demo",
        userId: "u1",
        userName: "Asha",
        text: "What a shot!",
        createdAt: new Date("2026-12-25T10:00:00Z"),
      },
    });

    await waitUntil(() => frames.some((frame) => frame.type === "chat"));
    const chatFrame = frames.find((frame) => frame.type === "chat") as Frame & {
      message: { text: string };
    };
    expect(chatFrame.message.text).toBe("What a shot!");
  });

  it("does not send a chat message to clients watching a different match", async () => {
    const url = await startGateway();
    const { frames } = await connect(`${url}?matchId=other`);

    chatEventEmitter.emit("chat", {
      type: "chat",
      matchId: "demo",
      message: {
        id: "m2",
        matchId: "demo",
        userId: "u1",
        userName: "Asha",
        text: "Not for you",
        createdAt: new Date(),
      },
    });

    // Give any stray frame time to arrive before checking.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(frames.some((frame) => frame.type === "chat")).toBe(false);
  });

  it("tells clients to refresh the leaderboard when an over is scored", async () => {
    const url = await startGateway();
    const { frames } = await connect(`${url}?matchId=demo`);

    predictionEventEmitter.emit("scored", { matchId: "demo" });

    await waitUntil(() => frames.some((frame) => frame.type === "leaderboard"));
    expect(frames.some((frame) => frame.type === "leaderboard")).toBe(true);
  });
});
