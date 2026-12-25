import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { answerMatchQuestion } from "./ai.ask.js";

export const askMatchSchema = z.object({
  question: z.string().trim().min(2, "Question is required").max(300),
});

export async function handleAskMatch(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = String(req.params.id);
    const { question } = req.body as z.infer<typeof askMatchSchema>;
    const result = await answerMatchQuestion(matchId, question);

    res.status(200).json({
      answer: result.answer,
      intent: result.intent,
      grounded: result.grounded,
    });
  } catch (error) {
    next(error);
  }
}
