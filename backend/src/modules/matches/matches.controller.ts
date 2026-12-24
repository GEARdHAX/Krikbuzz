import type { NextFunction, Request, Response } from "express";
import { getBallsSince, getMatchById, listMatches } from "./matches.service.js";

export async function handleListMatches(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matches = await listMatches();
    res.status(200).json({ matches });
  } catch (error) {
    next(error);
  }
}

export async function handleGetMatch(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = String(req.params.id);
    const match = await getMatchById(matchId);
    res.status(200).json({ match });
  } catch (error) {
    next(error);
  }
}

export async function handleGetBallsSince(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const matchId = String(req.params.id);
    const sinceParam = req.query.since;
    const parsedSince = Number(sinceParam ?? 0);
    const since = Number.isFinite(parsedSince) && parsedSince >= 0 ? Math.floor(parsedSince) : 0;

    const result = await getBallsSince(matchId, since);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
