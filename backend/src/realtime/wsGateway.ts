import type http from "node:http";
import { URL } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { getBallsSince } from "../modules/matches/matches.service.js";
import { chatEventEmitter, type ChatBroadcastEvent } from "../modules/chat/chat.service.js";
import { predictionEventEmitter } from "../modules/predictions/predictions.service.js";
import { winProbEventEmitter, type WinProbabilityResponse } from "../modules/winprob/winprob.service.js";
import { summaryEventEmitter, type InningsSummary } from "../modules/ai/ai.summary.js";
import {
  ballEventEmitter,
  type SimulatedDeliveryEvent,
} from "../modules/simulator/simulator.js";
import type { PubSubBus } from "./pubsub.js";

export const BALL_CHANNEL = "krikbuzz:ball";

const HEARTBEAT_INTERVAL_MS = 30_000;
const MAX_BUFFERED_AMOUNT_BYTES = 1_024 * 1_024; // 1 MB backpressure limit

interface WsBallMessage {
  type: "ball";
  seq: number;
  matchId: string;
  ball: Record<string, unknown>;
  sentAt?: number; // Server time in ms when the ball was published (live frames only).
}

interface SubscribedClient {
  socket: WebSocket;
  matchId: string;
  isAlive: boolean;
  replaying: boolean;
  lastSentSeq: number;
  buffer: WsBallMessage[];
}

export interface WsGatewayHandle {
  wss: WebSocketServer;
  getClientCount: (matchId?: string) => number;
  broadcastToMatch: (matchId: string, message: Record<string, unknown>) => void;
  close: () => Promise<void>;
}

function safeSend(socket: WebSocket, payload: string): boolean {
  if (socket.readyState !== WebSocket.OPEN) {
    return false;
  }

  if (socket.bufferedAmount > MAX_BUFFERED_AMOUNT_BYTES) {
    socket.terminate();
    return false;
  }

  socket.send(payload);
  return true;
}

export interface WsGatewayOptions {
  pubsub?: PubSubBus;
}

export function attachWebSocketGateway(
  server: http.Server,
  options: WsGatewayOptions = {}
): WsGatewayHandle {
  const wss = new WebSocketServer({ server, path: "/ws" });
  const matchClients = new Map<string, Set<SubscribedClient>>();

  function addClient(client: SubscribedClient): void {
    let clients = matchClients.get(client.matchId);
    if (!clients) {
      clients = new Set<SubscribedClient>();
      matchClients.set(client.matchId, clients);
    }
    clients.add(client);
  }

  function removeClient(client: SubscribedClient): void {
    const clients = matchClients.get(client.matchId);
    if (!clients) {
      return;
    }
    clients.delete(client);
    if (clients.size === 0) {
      matchClients.delete(client.matchId);
    }
  }

  function deliverBallToClient(client: SubscribedClient, message: WsBallMessage): void {
    if (client.replaying) {
      client.buffer.push(message);
      return;
    }

    // Deduplicate and preserve ascending sequence order.
    if (message.seq <= client.lastSentSeq) {
      return;
    }

    client.lastSentSeq = message.seq;
    safeSend(client.socket, JSON.stringify(message));
  }

  const handleBallEvent = (event: SimulatedDeliveryEvent): void => {
    const clients = matchClients.get(event.matchId);
    if (!clients || clients.size === 0) {
      return;
    }

    const message: WsBallMessage = {
      type: "ball",
      seq: event.seq,
      matchId: event.matchId,
      ball: event.ball as unknown as Record<string, unknown>,
      sentAt: Date.now(), // Lets load tests measure delivery latency.
    };

    for (const client of clients) {
      deliverBallToClient(client, message);
    }
  };

  // Send a JSON message to every client subscribed to a match.
  function sendToMatch(matchId: string, message: Record<string, unknown>): void {
    const clients = matchClients.get(matchId);
    if (!clients || clients.size === 0) {
      return;
    }
    const serialized = JSON.stringify(message);
    for (const client of clients) {
      safeSend(client.socket, serialized);
    }
  }

  // Chat and leaderboard events are fanned out by this instance only (not through Redis Pub/Sub).
  const handleChatEvent = (event: ChatBroadcastEvent): void => {
    sendToMatch(event.matchId, { type: "chat", message: event.message });
  };
  const handleScoredEvent = (event: { matchId: string }): void => {
    sendToMatch(event.matchId, { type: "leaderboard", matchId: event.matchId });
  };
  const handleWinProbEvent = (payload: WinProbabilityResponse): void => {
    sendToMatch(payload.matchId, { type: "winprob", ...payload });
  };
  chatEventEmitter.on("chat", handleChatEvent);
  predictionEventEmitter.on("scored", handleScoredEvent);
  winProbEventEmitter.on("updated", handleWinProbEvent);
  const handleInningsSummary = (summary: InningsSummary): void => {
    sendToMatch(summary.matchId, { type: "innings_summary", ...summary });
  };
  summaryEventEmitter.on("innings_summary", handleInningsSummary);

  let unsubscribePubSub: (() => void) | null = null;
  if (options.pubsub) {
    void options.pubsub
      .subscribe(BALL_CHANNEL, (payload) => {
        try {
          const event = JSON.parse(payload) as SimulatedDeliveryEvent;
          handleBallEvent(event);
        } catch {
          // Ignore malformed pub/sub payloads.
        }
      })
      .then((unsub) => {
        unsubscribePubSub = unsub;
      });
  } else {
    ballEventEmitter.on("ball", handleBallEvent);
  }

  wss.on("connection", (socket: WebSocket, req: http.IncomingMessage) => {
    const requestUrl = new URL(req.url ?? "/ws", "http://localhost");
    const matchId = requestUrl.searchParams.get("matchId") ?? "";
    const sinceRaw = requestUrl.searchParams.get("since");
    const hasSince = sinceRaw !== null && sinceRaw !== "";
    const parsedSince = hasSince ? Number(sinceRaw) : NaN;
    const since = Number.isFinite(parsedSince) && parsedSince >= 0 ? Math.floor(parsedSince) : -1;

    if (!matchId) {
      socket.close(1008, "matchId query parameter is required");
      return;
    }

    const client: SubscribedClient = {
      socket,
      matchId,
      isAlive: true,
      replaying: hasSince && since >= 0,
      lastSentSeq: hasSince && since >= 0 ? since : 0,
      buffer: [],
    };

    // Step 1: Subscribe BEFORE fetching replay history to prevent race conditions.
    addClient(client);

    socket.on("pong", () => {
      client.isAlive = true;
    });

    socket.on("close", () => {
      removeClient(client);
    });

    socket.on("error", () => {
      removeClient(client);
    });

    if (client.replaying) {
      // Step 2: Replay missed persisted balls, then flush buffered live events.
      void replayAndFlush(client, since);
    }
  });

  async function replayAndFlush(client: SubscribedClient, since: number): Promise<void> {
    try {
      const { balls } = await getBallsSince(client.matchId, since);

      if (client.socket.readyState !== WebSocket.OPEN) {
        removeClient(client);
        return;
      }

      for (const ball of balls) {
        if (ball.seq <= client.lastSentSeq) {
          continue;
        }
        client.lastSentSeq = ball.seq;
        const message: WsBallMessage = {
          type: "ball",
          seq: ball.seq,
          matchId: client.matchId,
          ball: ball as unknown as Record<string, unknown>,
        };
        safeSend(client.socket, JSON.stringify(message));
      }

      // Sort and flush any live events buffered during replay.
      const sortedBuffer = client.buffer.sort((a, b) => a.seq - b.seq);
      client.buffer = [];

      for (const bufferedMessage of sortedBuffer) {
        if (bufferedMessage.seq <= client.lastSentSeq) {
          continue;
        }
        client.lastSentSeq = bufferedMessage.seq;
        safeSend(client.socket, JSON.stringify(bufferedMessage));
      }

      client.replaying = false;
    } catch (error) {
      console.error(`WebSocket replay failed for match ${client.matchId}:`, error);
      client.replaying = false;
      client.buffer = [];
    }
  }

  const heartbeatTimer = setInterval(() => {
    for (const clients of matchClients.values()) {
      for (const client of clients) {
        if (!client.isAlive) {
          removeClient(client);
          client.socket.terminate();
          continue;
        }
        client.isAlive = false;
        client.socket.ping();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  heartbeatTimer.unref();

  return {
    wss,
    getClientCount: (matchId?: string): number => {
      if (matchId) {
        return matchClients.get(matchId)?.size ?? 0;
      }
      let total = 0;
      for (const clients of matchClients.values()) {
        total += clients.size;
      }
      return total;
    },
    broadcastToMatch: sendToMatch,
    close: async (): Promise<void> => {
      clearInterval(heartbeatTimer);
      ballEventEmitter.off("ball", handleBallEvent);
      chatEventEmitter.off("chat", handleChatEvent);
      predictionEventEmitter.off("scored", handleScoredEvent);
      winProbEventEmitter.off("updated", handleWinProbEvent);
      summaryEventEmitter.off("innings_summary", handleInningsSummary);
      unsubscribePubSub?.();
      for (const clients of matchClients.values()) {
        for (const client of clients) {
          client.socket.close();
        }
      }
      matchClients.clear();
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
    },
  };
}
