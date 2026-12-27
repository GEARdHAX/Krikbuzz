import { EventEmitter } from "node:events";
import { prisma } from "../../config/db.js";
import { ensureDemoMatch } from "../matches/matches.service.js";
import { scoreCompletedOver } from "../predictions/predictions.service.js";
import { publishWinProbability } from "../winprob/winprob.service.js";
import { sendWicketAlert } from "../push/push.service.js";
import { generateInningsSummary } from "../ai/ai.summary.js";
import {
  formatOvers,
  isLegalDelivery,
  type ExtraType,
} from "../matches/scoreboard.js";

const BATTERS = ["R. Sharma", "V. Kohli", "S. Gill", "S. Yadav", "H. Pandya", "R. Jadeja"];
const BOWLERS = ["M. Starc", "P. Cummins", "J. Hazlewood", "A. Zampa", "G. Maxwell"];

export interface SimulatedDeliveryEvent {
  type: "ball";
  matchId: string;
  seq: number;
  ball: {
    id: string;
    matchId: string;
    seq: number;
    innings: number;
    over: number;
    ballInOver: number;
    batter: string;
    bowler: string;
    batterRuns: number;
    extras: number;
    extraType: ExtraType;
    isLegal: boolean;
    isWicket: boolean;
    wicketType: string | null;
    commentary: string | null;
    overs: string;
    totalRuns: number;
    wickets: number;
  };
}

export const ballEventEmitter = new EventEmitter();

interface DeliveryOutcome {
  batterRuns: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  summary: string;
}

function generateDeliveryOutcome(randomValue = Math.random()): DeliveryOutcome {
  if (randomValue < 0.06) {
    return {
      batterRuns: 0,
      extras: 1,
      extraType: "WIDE",
      isWicket: false,
      wicketType: null,
      summary: "Wide ball, extra run added.",
    };
  }
  if (randomValue < 0.1) {
    return {
      batterRuns: 0,
      extras: 1,
      extraType: "NO_BALL",
      isWicket: false,
      wicketType: null,
      summary: "No ball! Free hit coming up.",
    };
  }
  if (randomValue < 0.14) {
    return {
      batterRuns: 0,
      extras: 1,
      extraType: "LEG_BYE",
      isWicket: false,
      wicketType: null,
      summary: "Off the pads, single leg bye.",
    };
  }
  if (randomValue < 0.17) {
    return {
      batterRuns: 0,
      extras: 1,
      extraType: "BYE",
      isWicket: false,
      wicketType: null,
      summary: "Beaten! Quick single bye taken.",
    };
  }
  if (randomValue < 0.24) {
    return {
      batterRuns: 0,
      extras: 0,
      extraType: "NONE",
      isWicket: true,
      wicketType: "CAUGHT",
      summary: "Wicket! Caught in the deep.",
    };
  }
  if (randomValue < 0.42) {
    return {
      batterRuns: 0,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Dot ball, tight line and length.",
    };
  }
  if (randomValue < 0.68) {
    return {
      batterRuns: 1,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Worked into the gap for a single.",
    };
  }
  if (randomValue < 0.8) {
    return {
      batterRuns: 2,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Pushed wide of cover for two runs.",
    };
  }
  if (randomValue < 0.92) {
    return {
      batterRuns: 4,
      extras: 0,
      extraType: "NONE",
      isWicket: false,
      wicketType: null,
      summary: "Crisp drive through the covers for four!",
    };
  }

  return {
    batterRuns: 6,
    extras: 0,
    extraType: "NONE",
    isWicket: false,
    wicketType: null,
    summary: "Launched over long-on for a maximum!",
  };
}

/**
 * Generates, persists (with OutboxEvent), and emits a single delivery.
 * Recovers sequence and match state directly from the database so restarts never lose order.
 */
// Balls are written one at a time in this process, so a manual ball and a tick never read the same sequence number.
// shortcut: lock covers one process only, upgrade to a database lock or a single writer if two instances run.
let ballQueue: Promise<unknown> = Promise.resolve();

export function simulateNextBall(
  matchId: string,
  forcedOutcome?: DeliveryOutcome
): Promise<SimulatedDeliveryEvent> {
  const run = ballQueue.then(() => simulateBallUnlocked(matchId, forcedOutcome));
  ballQueue = run.catch(() => undefined);
  return run;
}

async function simulateBallUnlocked(
  matchId: string,
  forcedOutcome?: DeliveryOutcome
): Promise<SimulatedDeliveryEvent> {
  const outcome = forcedOutcome ?? generateDeliveryOutcome();
  const isLegal = isLegalDelivery(outcome.extraType);

  // Set inside the transaction when the innings ends. The summary runs after the commit.
  let completedInnings: number | null = null;
  const event = await prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({ where: { id: matchId } });

    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }

    const nextSeq = match.lastSeq + 1;
    const currentOver = Math.floor(match.legalBalls / 6);
    const nextLegalBalls = isLegal ? match.legalBalls + 1 : match.legalBalls;
    const ballInOver = isLegal ? ((match.legalBalls % 6) + 1) : (match.legalBalls % 6);

    const totalRunsAdded = outcome.batterRuns + outcome.extras;
    const nextTotalRuns = match.totalRuns + totalRunsAdded;
    const nextWickets = outcome.isWicket ? match.wickets + 1 : match.wickets;

    const batter = BATTERS[nextWickets % BATTERS.length];
    const bowler = BOWLERS[currentOver % BOWLERS.length];

    const createdBall = await tx.ball.create({
      data: {
        matchId,
        seq: nextSeq,
        innings: match.currentInnings,
        over: currentOver,
        ballInOver,
        batter,
        bowler,
        batterRuns: outcome.batterRuns,
        extras: outcome.extras,
        extraType: outcome.extraType,
        isLegal,
        isWicket: outcome.isWicket,
        wicketType: outcome.wicketType,
        commentary: outcome.summary,
      },
    });

    const isInningsComplete =
      nextWickets >= 10 || nextLegalBalls >= match.oversLimit * 6;
    if (isInningsComplete) {
      completedInnings = match.currentInnings;
    }

    await tx.match.update({
      where: { id: matchId },
      data: {
        lastSeq: nextSeq,
        totalRuns: nextTotalRuns,
        wickets: nextWickets,
        legalBalls: nextLegalBalls,
        // For the always-live demo match, reset innings cleanly when completed.
        ...(matchId === "demo" && isInningsComplete
          ? {
              currentInnings: match.currentInnings === 1 ? 2 : 1,
              battingTeam: match.currentInnings === 1 ? match.teamB : match.teamA,
              bowlingTeam: match.currentInnings === 1 ? match.teamA : match.teamB,
              totalRuns: 0,
              wickets: 0,
              legalBalls: 0,
            }
          : {}),
      },
    });

    const payload: SimulatedDeliveryEvent = {
      type: "ball",
      matchId,
      seq: nextSeq,
      ball: {
        id: createdBall.id,
        matchId,
        seq: nextSeq,
        innings: createdBall.innings,
        over: createdBall.over,
        ballInOver: createdBall.ballInOver,
        batter: createdBall.batter,
        bowler: createdBall.bowler,
        batterRuns: createdBall.batterRuns,
        extras: createdBall.extras,
        extraType: createdBall.extraType as ExtraType,
        isLegal: createdBall.isLegal,
        isWicket: createdBall.isWicket,
        wicketType: createdBall.wicketType,
        commentary: createdBall.commentary,
        overs: formatOvers(nextLegalBalls),
        totalRuns: nextTotalRuns,
        wickets: nextWickets,
      },
    };

    await tx.outboxEvent.create({
      data: {
        matchId,
        seq: nextSeq,
        type: "ball",
        payload: payload as unknown as object,
      },
    });

    return payload;
  });

  ballEventEmitter.emit("ball", event);
  // With a shared bus, the gateway receives balls only through the bus, so publish here.
  ballPublisher?.(event).catch((error) => console.error("Ball publish failed:", error));

  // An innings summary is a background job. If it fails, the live feed is unaffected.
  if (completedInnings !== null) {
    generateInningsSummary(matchId, completedInnings).catch((error) => {
      console.error("Innings summary failed:", error);
    });
  }

  // An over is complete on its sixth legal ball. Score it after the live emit so scoring never delays the feed.
  if (event.ball.isLegal && event.ball.ballInOver === 6) {
    await scoreFinishedOver(matchId, event.ball.innings, event.ball.over);
  }

  // Refresh the win-probability estimate for this delivery. Never throws.
  await publishWinProbability(matchId);

  // Send a push alert for a wicket. Not awaited, so a slow push does not delay the next ball.
  if (event.ball.isWicket) {
    const wicketText = `${event.ball.batter} ${event.ball.wicketType ?? "out"} off ${event.ball.bowler} (${event.ball.overs})`;
    void sendWicketAlert(matchId, wicketText);
  }

  return event;
}

async function scoreFinishedOver(matchId: string, innings: number, over: number): Promise<void> {
  try {
    const totals = await prisma.ball.aggregate({
      where: { matchId, innings, over },
      _sum: { batterRuns: true, extras: true },
    });
    const runsInOver = (totals._sum.batterRuns ?? 0) + (totals._sum.extras ?? 0);
    await scoreCompletedOver(matchId, innings, over, runsInOver);
  } catch (error) {
    // shortcut: a failed scoring is logged and not retried, upgrade to a BullMQ retry job once workers run
    console.error(`Failed to score over ${over} of match ${matchId}:`, error);
  }
}

// Set at startup when REDIS_PUBSUB is on. Null means balls reach clients through the in-process emitter only.
let ballPublisher: ((event: SimulatedDeliveryEvent) => Promise<void>) | null = null;

export function setBallPublisher(publish: ((event: SimulatedDeliveryEvent) => Promise<void>) | null): void {
  ballPublisher = publish;
}

export class MatchSimulator {
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;
  private readonly matchId: string;
  private readonly intervalMs: number;

  constructor(matchId = "demo", intervalMs = 3000) {
    this.matchId = matchId;
    this.intervalMs = intervalMs;
  }

  public async start(): Promise<void> {
    if (this.timer) {
      return;
    }

    if (this.matchId === "demo") {
      await ensureDemoMatch();
    }

    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public isRunning(): boolean {
    return this.timer !== null;
  }

  private async tick(): Promise<void> {
    // Guard against overlapping ticks within the same simulator instance.
    if (this.isTicking) {
      return;
    }

    this.isTicking = true;
    try {
      await simulateNextBall(this.matchId);
    } catch (error) {
      console.error(`Simulator tick failed for ${this.matchId}:`, error);
    } finally {
      this.isTicking = false;
    }
  }
}
