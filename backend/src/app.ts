import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { requireAuth, requireRole } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { matchesRouter } from "./modules/matches/matches.routes.js";
import { predictionsRouter } from "./modules/predictions/predictions.routes.js";
import { chatRouter } from "./modules/chat/chat.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { simulateNextBall } from "./modules/simulator/simulator.js";
import { winProbRouter } from "./modules/winprob/winprob.routes.js";
import { pushRouter } from "./modules/push/push.routes.js";

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    })
  );
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/matches", matchesRouter);
  app.use("/api/matches", predictionsRouter);
  app.use("/api/matches", chatRouter);
  app.use("/api/matches", aiRouter);
  app.use("/api/matches", winProbRouter);
  app.use("/api/push", pushRouter);

  app.post(
    "/api/matches/:id/simulate",
    requireAuth,
    requireRole("ADMIN"),
    async (req, res, next) => {
      try {
        const matchId = String(req.params.id);
        const event = await simulateNextBall(matchId);
        res.status(200).json({
          status: "ok",
          event,
        });
      } catch (error) {
        next(error);
      }
    }
  );

  app.use(errorHandler);

  return app;
}
