import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import {
  handleGetLeaderboard,
  handleSubmitPrediction,
} from "./predictions.controller.js";
import { submitPredictionSchema } from "./predictions.schema.js";

export const predictionsRouter = Router();

predictionsRouter.post(
  "/:id/predictions",
  requireAuth,
  validateBody(submitPredictionSchema),
  handleSubmitPrediction
);
predictionsRouter.get("/:id/leaderboard", handleGetLeaderboard);
