import { Router, type NextFunction, type Request, type Response } from "express";
import { getWinProbability } from "./winprob.service.js";

export const winProbRouter = Router();

// Current win probability and the probability history for the match's current innings.
winProbRouter.get("/:id/winprob", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = await getWinProbability(String(req.params.id));
    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
});
