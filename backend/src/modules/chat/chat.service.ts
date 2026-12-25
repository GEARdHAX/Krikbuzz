import { EventEmitter } from "node:events";
import { prisma } from "../../config/db.js";
import { AppError } from "../../middleware/errorHandler.js";
import type { AuthenticatedUser } from "../../middleware/auth.js";
import { moderateMessage } from "./chat.moderation.js";
import { checkChatRateLimit } from "./chat.rateLimiter.js";

export interface ChatBroadcastEvent {
  type: "chat";
  matchId: string;
  message: {
    id: string;
    matchId: string;
    userId: string;
    userName: string;
    text: string;
    createdAt: Date;
  };
}

export const chatEventEmitter = new EventEmitter();

export async function getChatHistory(matchId: string, limit = 50) {
  const messages = await prisma.chatMessage.findMany({
    where: {
      matchId,
      moderationStatus: "APPROVED",
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  return messages.map((msg) => {
    return {
      id: msg.id,
      matchId: msg.matchId,
      userId: msg.userId,
      userName: msg.user.name,
      text: msg.text,
      createdAt: msg.createdAt,
    };
  });
}

export async function submitChatMessage(
  matchId: string,
  user: AuthenticatedUser,
  text: string
) {
  const allowedByRateLimit = checkChatRateLimit(matchId, user.id);
  if (!allowedByRateLimit) {
    throw new AppError("Rate limit exceeded: maximum 5 messages per 10 seconds", 429);
  }

  const moderation = await moderateMessage(text);
  if (!moderation.allowed) {
    if (moderation.providerFailed) {
      throw new AppError(
        moderation.reason ?? "Moderation service temporarily unavailable",
        503
      );
    }
    throw new AppError(
      moderation.reason ?? "Message blocked by moderation",
      422
    );
  }

  const saved = await prisma.chatMessage.create({
    data: {
      matchId,
      userId: user.id,
      text,
      moderationStatus: "APPROVED",
    },
  });

  const payload: ChatBroadcastEvent = {
    type: "chat",
    matchId,
    message: {
      id: saved.id,
      matchId: saved.matchId,
      userId: saved.userId,
      userName: user.name,
      text: saved.text,
      createdAt: saved.createdAt,
    },
  };

  chatEventEmitter.emit("chat", payload);

  return payload.message;
}
