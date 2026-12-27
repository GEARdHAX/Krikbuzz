import { EventEmitter } from "node:events";
import { prisma } from "../../config/db.js";
import { calculateRunRate, formatOvers } from "../matches/scoreboard.js";
import { withAiTimeout, type AiProvider } from "./ai.provider.js";
import { pickSummaryProvider } from "./ai.providers.js";
import { logAiUsage } from "./ai.usage.js";
import { env } from "../../config/env.js";

export interface InningsSummary {
  matchId: string;
  innings: number;
  totalRuns: number;
  wickets: number;
  overs: string;
  runRate: number;
  highlights: [string, string, string];
  generatedAt: string;
}

export const summaryEventEmitter = new EventEmitter();

export async function generateInningsSummary(
  matchId: string,
  innings: number,
  overrideProvider?: AiProvider | null
): Promise<InningsSummary> {
  const balls = await prisma.ball.findMany({
    where: { matchId, innings },
    orderBy: { seq: "asc" },
  });

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let boundaries = 0;

  const batterRuns = new Map<string, number>();
  const bowlerWickets = new Map<string, number>();
  const overRuns = new Map<number, number>();

  for (const ball of balls) {
    const ballTotal = ball.batterRuns + ball.extras;
    totalRuns += ballTotal;
    if (ball.isLegal) {
      legalBalls += 1;
    }
    if (ball.isWicket) {
      wickets += 1;
      bowlerWickets.set(ball.bowler, (bowlerWickets.get(ball.bowler) ?? 0) + 1);
    }
    if (ball.batterRuns === 4 || ball.batterRuns === 6) {
      boundaries += 1;
    }

    batterRuns.set(ball.batter, (batterRuns.get(ball.batter) ?? 0) + ball.batterRuns);
    overRuns.set(ball.over, (overRuns.get(ball.over) ?? 0) + ballTotal);
  }

  let topBatter = "No batter";
  let topBatterRuns = 0;
  for (const [name, runs] of batterRuns.entries()) {
    if (runs > topBatterRuns) {
      topBatter = name;
      topBatterRuns = runs;
    }
  }

  let topBowler = "No bowler";
  let topBowlerWickets = 0;
  for (const [name, count] of bowlerWickets.entries()) {
    if (count > topBowlerWickets) {
      topBowler = name;
      topBowlerWickets = count;
    }
  }

  let biggestOver = 0;
  let biggestOverRuns = 0;
  for (const [over, runs] of overRuns.entries()) {
    if (runs > biggestOverRuns) {
      biggestOver = over;
      biggestOverRuns = runs;
    }
  }

  const overs = formatOvers(legalBalls);
  const runRate = calculateRunRate(totalRuns, legalBalls);

  const deterministicHighlights: [string, string, string] = [
    `Innings finished at ${totalRuns}/${wickets} in ${overs} overs (RR ${runRate}), with ${boundaries} boundaries.`,
    `${topBatter} led the batting with ${topBatterRuns} runs.`,
    topBowlerWickets > 0
      ? `${topBowler} topped the bowling chart with ${topBowlerWickets} wicket(s); biggest over was over ${biggestOver + 1} (${biggestOverRuns} runs).`
      : `Biggest over was over ${biggestOver + 1} with ${biggestOverRuns} runs.`,
  ];

  const provider = overrideProvider !== undefined ? overrideProvider : pickSummaryProvider();
  let highlights = deterministicHighlights;

  if (env.INNINGS_SUMMARY_AI === "true" && provider && balls.length > 0) {
    const prompt = [
      "Return 3 short bullet highlights (one per line) grounded ONLY in these facts:",
      `Total: ${totalRuns}/${wickets} in ${overs} overs (RR ${runRate})`,
      `Top batter: ${topBatter} (${topBatterRuns} runs)`,
      `Top bowler: ${topBowler} (${topBowlerWickets} wickets)`,
      `Biggest over: over ${biggestOver + 1} (${biggestOverRuns} runs)`,
      `Boundaries: ${boundaries}`,
    ].join("\n");

    const started = Date.now();
    try {
      const text = await withAiTimeout(provider.generateText(prompt), 6000);
      logAiUsage({ feature: "INNINGS_SUMMARY", matchId, provider: provider.name, model: provider.model, latencyMs: Date.now() - started, status: "SUCCESS" });
      const lines = text
        .split("\n")
        .map((line) => line.replace(/^[-*\d.]+\s*/, "").trim())
        .filter((line) => line.length > 0);
      if (lines.length >= 3) {
        highlights = [lines[0], lines[1], lines[2]];
      }
    } catch (error) {
      const timedOut = error instanceof Error && error.message.includes("timed out");
      logAiUsage({ feature: "INNINGS_SUMMARY", matchId, provider: provider.name, model: provider.model, latencyMs: Date.now() - started, status: timedOut ? "TIMEOUT" : "FAILED" });
      highlights = deterministicHighlights;
    }
  }

  const summary: InningsSummary = {
    matchId,
    innings,
    totalRuns,
    wickets,
    overs,
    runRate,
    highlights,
    generatedAt: new Date().toISOString(),
  };

  summaryEventEmitter.emit("innings_summary", summary);
  return summary;
}
