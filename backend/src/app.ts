import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { requireAuth, requireRole } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { prisma } from "./config/db.js";
import { formatOvers } from "./modules/matches/scoreboard.js";
import { matchesRouter } from "./modules/matches/matches.routes.js";
import { predictionsRouter } from "./modules/predictions/predictions.routes.js";
import { chatRouter } from "./modules/chat/chat.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { simulateNextBall } from "./modules/simulator/simulator.js";
import { winProbRouter } from "./modules/winprob/winprob.routes.js";
import { pushRouter } from "./modules/push/push.routes.js";
import { createAdminRouter, type AdminDeps } from "./modules/admin/admin.routes.js";

// Matches with a manual simulate request in progress; a second request gets 429 instead of a duplicate ball.
const manualSimulationInFlight = new Set<string>();

export function createApp(adminDeps: AdminDeps = {}) {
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

  app.get(
    "/api/admin/status",
    requireAuth,
    requireRole("ADMIN"),
    async (_req, res) => {
      try {
        const match = await prisma.match.findUnique({ where: { id: "demo" } });
        const recent = await prisma.ball.findMany({
          where: { matchId: "demo" },
          orderBy: { seq: "desc" },
          take: 10,
        });

        res.status(200).json({
          api: "ok",
          database: "ok",
          websocket: { clients: null },
          simulator: { running: true, matchId: "demo" },
          demoMatch: match
            ? {
                battingTeam: match.battingTeam,
                score: `${match.totalRuns}/${match.wickets}`,
                overs: formatOvers(match.legalBalls),
                oversLimit: match.oversLimit,
                currentInnings: match.currentInnings,
                lastSeq: match.lastSeq,
              }
            : null,
          recentBalls: recent.map((b) => ({
            seq: b.seq,
            over: `${b.over}.${b.ballInOver}`,
            batter: b.batter,
            bowler: b.bowler,
            runs: b.batterRuns + b.extras,
            isWicket: b.isWicket,
            commentary: b.commentary,
          })),
        });
      } catch {
        res.status(500).json({
          api: "ok",
          database: "error",
          websocket: { clients: null },
          simulator: { running: null, matchId: "demo" },
          demoMatch: null,
          recentBalls: [],
        });
      }
    }
  );
  app.use("/api/matches", winProbRouter);
  app.use("/api/push", pushRouter);
  app.use("/api/admin", createAdminRouter(adminDeps));

  app.post(
    "/api/matches/:id/simulate",
    requireAuth,
    requireRole("ADMIN"),
    async (req, res, next) => {
      const matchId = String(req.params.id);
      if (manualSimulationInFlight.has(matchId)) {
        res.status(429).json({ error: "A ball is already being simulated. Wait for it to finish." });
        return;
      }
      manualSimulationInFlight.add(matchId);
      try {
        const event = await simulateNextBall(matchId);
        res.status(200).json({
          status: "ok",
          event,
        });
      } catch (error) {
        next(error);
      } finally {
        manualSimulationInFlight.delete(matchId);
      }
    }
  );

  app.use(errorHandler);

  return app;
}
