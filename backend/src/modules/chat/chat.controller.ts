import type { NextFunction, Request, Response } from "express";
import type { SendChatInput } from "./chat.schema.js";
import { getChatHistory, submitChatMessage } from "./chat.service.js";

export async function handleGetChatHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = String(req.params.id);
    const messages = await getChatHistory(matchId);
    res.status(200).json({ messages });
  } catch (error) {
    next(error);
  }
}

export async function handleSendChatMessage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = String(req.params.id);
    const input = req.body as SendChatInput;
    const message = await submitChatMessage(matchId, req.user!, input.text);
    res.status(201).json({ message });
  } catch (error) {
    next(error);
  }
}
