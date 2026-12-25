import type { NextFunction, Request, Response } from "express";
import type { SubmitPredictionInput } from "./predictions.schema.js";
import { getLeaderboard, submitPrediction } from "./predictions.service.js";

export async function handleSubmitPrediction(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = String(req.params.id);
    const userId = req.user!.id;
    const input = req.body as SubmitPredictionInput;

    const prediction = await submitPrediction(matchId, userId, input);
    res.status(201).json({ prediction });
  } catch (error) {
    next(error);
  }
}

export async function handleGetLeaderboard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = String(req.params.id);
    const leaderboard = await getLeaderboard(matchId);
    res.status(200).json({ leaderboard });
  } catch (error) {
    next(error);
  }
}
