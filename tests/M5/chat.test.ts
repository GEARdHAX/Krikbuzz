import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../backend/src/app.js";
import { signToken } from "../../backend/src/middleware/auth.js";
import { setAiModerator } from "../../backend/src/modules/chat/chat.moderation.js";
import { resetChatRateLimits } from "../../backend/src/modules/chat/chat.rateLimiter.js";
import { chatEventEmitter, type ChatBroadcastEvent } from "../../backend/src/modules/chat/chat.service.js";

interface StoredChat {
  id: string;
  matchId: string;
  userId: string;
  text: string;
  moderationStatus: "APPROVED" | "BLOCKED";
  createdAt: Date;
}

const { messages, mockDb, resetStore } = vi.hoisted(() => {
  const messages: StoredChat[] = [];
  let nextId = 1;

  function resetStore(): void {
    messages.length = 0;
    nextId = 1;
  }

  const mockDb = {
    chatMessage: {
      create: async ({
        data,
      }: {
        data: { matchId: string; userId: string; text: string; moderationStatus: "APPROVED" | "BLOCKED" };
      }) => {
        const saved: StoredChat = {
          id: `msg-${nextId++}`,
          ...data,
          createdAt: new Date(),
        };
        messages.push(saved);
        return saved;
      },
      findMany: async ({
        where,
      }: {
        where: { matchId: string; moderationStatus: "APPROVED" | "BLOCKED" };
      }) => {
        return messages
          .filter(
            (m) =>
              m.matchId === where.matchId &&
              m.moderationStatus === where.moderationStatus
          )
          .map((m) => ({
            ...m,
            user: { id: m.userId, name: "Fan User" },
          }));
      },
    },
  };

  return { messages, mockDb, resetStore };
});

vi.mock("../../backend/src/config/db.js", () => {
  return { prisma: mockDb };
});

describe("M5 — Fan Chat and Moderation", () => {
  const app = createApp();
  const fanToken = signToken({
    id: "fan-1",
    email: "fan@test.com",
    name: "Fan User",
    role: "FAN",
  });

  beforeEach(() => {
    resetStore();
    resetChatRateLimits();
    setAiModerator(null);
  });

  it("allows authenticated fans to send valid chat messages and persists them", async () => {
    const res = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "What a shot!" });

    expect(res.status).toBe(201);
    expect(res.body.message.text).toBe("What a shot!");
    expect(messages.length).toBe(1);

    const history = await request(app).get("/api/matches/demo/chat");
    expect(history.status).toBe(200);
    expect(history.body.messages.length).toBe(1);
  });

  it("emits chat events for real-time delivery", async () => {
    const received: ChatBroadcastEvent[] = [];
    const listener = (event: ChatBroadcastEvent) => received.push(event);
    chatEventEmitter.on("chat", listener);

    await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Brilliant six!" });

    chatEventEmitter.off("chat", listener);

    expect(received.length).toBe(1);
    expect(received[0].type).toBe("chat");
    expect(received[0].message.text).toBe("Brilliant six!");
  });

  it("enforces the 5-messages-per-10-seconds rate limit", async () => {
    for (let i = 1; i <= 5; i++) {
      const okRes = await request(app)
        .post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ text: `Message ${i}` });
      expect(okRes.status).toBe(201);
    }

    const blockedRes = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Message 6 should be rate limited" });

    expect(blockedRes.status).toBe(429);
  });

  it("returns HTTP 422 for abusive content", async () => {
    const res = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "You are an idiot!" });

    expect(res.status).toBe(422);
    expect(messages.length).toBe(0);
  });

  it("rejects unauthenticated users from sending chat messages", async () => {
    const res = await request(app)
      .post("/api/matches/demo/chat")
      .send({ text: "Hello!" });

    expect(res.status).toBe(401);
  });

  it("handles moderation provider errors/timeouts safely without accepting the message", async () => {
    setAiModerator(async () => {
      throw new Error("Provider timeout");
    });

    const res = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Great bowling spell" });

    expect(res.status).toBe(503);
    expect(messages.length).toBe(0);
  });
});
