import { Router } from "express";
import {
  handleGetBallsSince,
  handleGetMatch,
  handleListMatches,
} from "./matches.controller.js";

export const matchesRouter = Router();

matchesRouter.get("/", handleListMatches);
matchesRouter.get("/:id", handleGetMatch);
matchesRouter.get("/:id/balls", handleGetBallsSince);
