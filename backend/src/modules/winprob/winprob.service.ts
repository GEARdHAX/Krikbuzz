import { EventEmitter } from "node:events";
import { prisma } from "../../config/db.js";
import { AppError } from "../../middleware/errorHandler.js";
import { formatOvers } from "../matches/scoreboard.js";
import { predictBattingWinProbabilities } from "./winprob.model.js";
import { deriveInningsStates, type DeliveryFact, type UnavailableReason } from "./winprob.state.js";

// Enough recent deliveries to cover a full first innings and the current chase.
const DELIVERY_WINDOW = 600;

// Emits "updated" (payload: WinProbabilityResponse) after each delivery.
export const winProbEventEmitter = new EventEmitter();

// Shown instead of a number when the model cannot give an honest estimate.
const REASON_TEXT: Record<UnavailableReason | "model_unavailable", string> = {
  innings_not_started: "Waiting for the first delivery of this innings.",
  target_unknown: "The first-innings total is not available, so the chase cannot be estimated.",
  state_mismatch: "The stored match state does not match its deliveries, so no estimate is shown.",
  model_unavailable: "The win-probability model is not available right now.",
};

export interface HistoryPoint {
  seq: number;
  overs: string;
  battingPercent: number;
}

export type WinProbabilityResponse =
  | {
      available: true;
      simulated: true;
      matchId: string;
      seq: number;
      innings: number;
      battingTeam: string;
      bowlingTeam: string;
      battingPercent: number;
      bowlingPercent: number;
      score: string;
      overs: string;
      target: number;
      history: HistoryPoint[];
    }
  | {
      available: false;
      simulated: true;
      matchId: string;
      reason: string;
    };

// Probabilities are estimates. Never show 0% or 100% while the match is still live.
function clampPercent(percent: number): number {
  return Math.min(99, Math.max(1, percent));
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export async function getWinProbability(matchId: string): Promise<WinProbabilityResponse> {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) {
    throw new AppError("Match not found", 404);
  }

  // Query newest first, then flip to oldest first.
  const recentBalls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: "desc" },
    take: DELIVERY_WINDOW,
    select: { seq: true, innings: true, batterRuns: true, extras: true, isLegal: true, isWicket: true },
  });
  const deliveries: DeliveryFact[] = recentBalls
    .reverse()
    .map((ball) => ({
      seq: ball.seq,
      innings: ball.innings,
      runs: ball.batterRuns + ball.extras,
      isLegal: ball.isLegal,
      isWicket: ball.isWicket,
    }));

  const unavailable = (reason: string): WinProbabilityResponse => ({
    available: false,
    simulated: true,
    matchId,
    reason,
  });

  const derived = deriveInningsStates(
    deliveries,
    {
      currentInnings: match.currentInnings,
      totalRuns: match.totalRuns,
      wickets: match.wickets,
      legalBalls: match.legalBalls,
    },
    recentBalls.length === DELIVERY_WINDOW
  );
  if (!derived.ok) {
    return unavailable(REASON_TEXT[derived.reason]);
  }

  const rows = derived.points.map((point) => point.features);
  const battingProbabilities = await predictBattingWinProbabilities(rows);
  if (!battingProbabilities) {
    return unavailable(REASON_TEXT.model_unavailable);
  }

  const history: HistoryPoint[] = derived.points.map((point, index) => ({
    seq: point.seq,
    overs: formatOvers(point.ballsFaced),
    battingPercent: roundOneDecimal(clampPercent(battingProbabilities[index] * 100)),
  }));
  const current = derived.points[derived.points.length - 1];
  const battingPercent = roundOneDecimal(clampPercent(battingProbabilities[battingProbabilities.length - 1] * 100));

  return {
    available: true,
    simulated: true,
    matchId,
    seq: current.seq,
    innings: match.currentInnings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    battingPercent,
    bowlingPercent: roundOneDecimal(100 - battingPercent),
    score: `${current.score}/${current.wickets}`,
    overs: formatOvers(current.ballsFaced),
    target: current.target,
    history,
  };
}

// Called after each delivery. Never throws: a failed estimate must not stop the live feed.
export async function publishWinProbability(matchId: string): Promise<void> {
  try {
    const payload = await getWinProbability(matchId);
    winProbEventEmitter.emit("updated", payload);
  } catch (error) {
    console.error(`Win-probability update failed for match ${matchId}:`, error);
  }
}
