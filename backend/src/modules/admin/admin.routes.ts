import { Router, type NextFunction, type Request, type Response } from "express";
import { prisma } from "../../config/db.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { formatOvers } from "../matches/scoreboard.js";
import { getAiUsageSnapshot } from "../ai/ai.usage.js";

export interface AdminDeps {
  getWsClientCount?: () => number;
  isSimulatorRunning?: () => boolean;
}

// Admin-only status for the demo match. Every route here runs requireAuth and requireRole("ADMIN").
export function createAdminRouter(deps: AdminDeps): Router {
  const router = Router();
  router.use(requireAuth, requireRole("ADMIN"));

  router.get("/status", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      let database: "ok" | "error" = "ok";
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch {
        database = "error";
      }

      const match = await prisma.match.findUnique({ where: { id: "demo" } });
      const recentBalls = await prisma.ball.findMany({
        where: { matchId: "demo" },
        orderBy: { seq: "desc" },
        take: 10,
      });

      res.status(200).json({
        api: "ok",
        database,
        websocket: { clients: deps.getWsClientCount?.() ?? null },
        ai: getAiUsageSnapshot(),
        simulator: { running: deps.isSimulatorRunning?.() ?? null, matchId: "demo" },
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
        recentBalls: recentBalls.map((ball) => ({
          seq: ball.seq,
          over: formatOvers(ball.over * 6 + ball.ballInOver),
          batter: ball.batter,
          bowler: ball.bowler,
          runs: ball.batterRuns + ball.extras,
          isWicket: ball.isWicket,
          commentary: ball.commentary,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
