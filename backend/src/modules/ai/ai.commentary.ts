import { EventEmitter } from "node:events";
import { prisma } from "../../config/db.js";
import type { ExtraType } from "../matches/scoreboard.js";
import { withAiTimeout, type AiProvider } from "./ai.provider.js";
import { pickSummaryProvider } from "./ai.providers.js";
import { logAiUsage, recordAiCacheHit } from "./ai.usage.js";
import { env } from "../../config/env.js";

export interface BallCommentaryInput {
  id: string;
  matchId: string;
  seq: number;
  over: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  batterRuns: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
}

export interface CommentaryEvent {
  type: "commentary";
  matchId: string;
  seq: number;
  ballId: string;
  commentary: string;
}

export const commentaryEventEmitter = new EventEmitter();

// In-memory idempotency guard so repeated jobs never duplicate commentary calls.
const generatedCommentaryByBall = new Map<string, string>();

export function resetCommentaryCache(): void {
  generatedCommentaryByBall.clear();
}

export function generateDeterministicCommentary(ball: BallCommentaryInput): string {
  const overLabel = `${ball.over}.${ball.ballInOver}`;

  if (ball.isWicket) {
    const dismissal = ball.wicketType ? ball.wicketType.toLowerCase() : "out";
    return `${overLabel} WICKET! ${ball.bowler} strikes — ${ball.batter} is ${dismissal}.`;
  }
  if (ball.extraType === "WIDE") {
    return `${overLabel} Wide ball from ${ball.bowler}, extra run conceded.`;
  }
  if (ball.extraType === "NO_BALL") {
    return `${overLabel} No ball called on ${ball.bowler}, free hit ahead.`;
  }
  if (ball.extraType === "BYE") {
    return `${overLabel} Beaten! ${ball.extras} bye taken off ${ball.bowler}.`;
  }
  if (ball.extraType === "LEG_BYE") {
    return `${overLabel} Off the pads, ${ball.extras} leg bye to the batting side.`;
  }
  if (ball.batterRuns === 6) {
    return `${overLabel} SIX! ${ball.batter} launches ${ball.bowler} over the ropes.`;
  }
  if (ball.batterRuns === 4) {
    return `${overLabel} FOUR! ${ball.batter} puts ${ball.bowler} away to the boundary.`;
  }
  if (ball.batterRuns === 0) {
    return `${overLabel} Dot ball, ${ball.bowler} keeps ${ball.batter} quiet.`;
  }

  const runWord = ball.batterRuns === 1 ? "run" : "runs";
  return `${overLabel} ${ball.batter} takes ${ball.batterRuns} ${runWord} off ${ball.bowler}.`;
}

/**
 * Generates commentary asynchronously and idempotently.
 * Uses only ball event data, falls back to deterministic text on failure/timeout,
 * and never throws so the live ball feed is never blocked.
 */
export async function generateAndSaveCommentary(
  ball: BallCommentaryInput,
  overrideProvider?: AiProvider | null
): Promise<CommentaryEvent> {
  const cached = generatedCommentaryByBall.get(ball.id);
  if (cached) {
    recordAiCacheHit("COMMENTARY");
    return {
      type: "commentary",
      matchId: ball.matchId,
      seq: ball.seq,
      ballId: ball.id,
      commentary: cached,
    };
  }

  // Off by default: a model call per ball uses provider quota quickly. Templates are the fallback.
  const provider = overrideProvider !== undefined ? overrideProvider : env.COMMENTARY_AI === "true" ? pickSummaryProvider() : null;
  let commentaryText = generateDeterministicCommentary(ball);

  if (provider) {
    const prompt = [
      "Write one short cricket commentary line (max 18 words).",
      "Use ONLY the facts below. Do not invent any player statistics or events.",
      `Over: ${ball.over}.${ball.ballInOver}`,
      `Batter: ${ball.batter}, Bowler: ${ball.bowler}`,
      `Batter runs: ${ball.batterRuns}, Extras: ${ball.extras} (${ball.extraType})`,
      `Wicket: ${ball.isWicket ? ball.wicketType ?? "YES" : "NO"}`,
    ].join("\n");

    try {
      const started = Date.now();
      const generated = await withAiTimeout(provider.generateText(prompt), 2000);
      logAiUsage({ feature: "COMMENTARY", matchId: ball.matchId, provider: provider.name, model: provider.model, latencyMs: Date.now() - started, status: "SUCCESS" });
      const cleaned = generated.trim();
      if (cleaned.length > 0 && cleaned.length <= 240) {
        commentaryText = cleaned;
      }
    } catch (error) {
      const timedOut = error instanceof Error && error.message.includes("timed out");
      logAiUsage({ feature: "COMMENTARY", matchId: ball.matchId, provider: provider.name, model: provider.model, latencyMs: 2000, status: timedOut ? "TIMEOUT" : "FAILED" });
      // Safe deterministic fallback if AI provider fails or times out.
      commentaryText = generateDeterministicCommentary(ball);
    }
  }

  generatedCommentaryByBall.set(ball.id, commentaryText);

  try {
    await prisma.ball.update({
      where: { id: ball.id },
      data: { commentary: commentaryText },
    });
  } catch {
    // Non-fatal: live delivery must remain unaffected.
  }

  const event: CommentaryEvent = {
    type: "commentary",
    matchId: ball.matchId,
    seq: ball.seq,
    ballId: ball.id,
    commentary: commentaryText,
  };

  commentaryEventEmitter.emit("commentary", event);
  return event;
}
