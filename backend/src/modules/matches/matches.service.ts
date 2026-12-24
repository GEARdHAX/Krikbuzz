import { prisma } from "../../config/db.js";
import { AppError } from "../../middleware/errorHandler.js";
import { calculateRunRate, formatOvers } from "./scoreboard.js";

export async function ensureDemoMatch() {
  return prisma.match.upsert({
    where: { id: "demo" },
    update: {},
    create: {
      id: "demo",
      title: "India vs Australia — Live T20 Demo",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      status: "LIVE",
      currentInnings: 1,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      lastSeq: 0,
    },
  });
}

export async function listMatches() {
  const matches = await prisma.match.findMany({
    orderBy: { updatedAt: "desc" },
  });

  return matches.map((match) => {
    return {
      ...match,
      overs: formatOvers(match.legalBalls),
      runRate: calculateRunRate(match.totalRuns, match.legalBalls),
    };
  });
}

export async function getMatchById(matchId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match) {
    throw new AppError("Match not found", 404);
  }

  return {
    ...match,
    overs: formatOvers(match.legalBalls),
    runRate: calculateRunRate(match.totalRuns, match.legalBalls),
  };
}

export async function getBallsSince(matchId: string, since: number) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match) {
    throw new AppError("Match not found", 404);
  }

  const balls = await prisma.ball.findMany({
    where: {
      matchId,
      seq: { gt: since },
    },
    orderBy: { seq: "asc" },
  });

  return { balls };
}
