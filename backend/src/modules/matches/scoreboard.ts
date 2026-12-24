export type ExtraType = "NONE" | "WIDE" | "NO_BALL" | "BYE" | "LEG_BYE";

export interface BallRecord {
  innings: number;
  over: number;
  ballInOver: number;
  batterRuns: number;
  extras: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
}

export interface Scoreboard {
  innings: number;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  completedOvers: number;
  ballsInCurrentOver: number;
  overs: string;
  runRate: number;
  extras: number;
}

/**
 * Wide and no-ball deliveries are illegal and must NOT increase legal ball count.
 * Byes, leg-byes, and normal deliveries ARE legal and count toward the 6-ball over.
 */
export function isLegalDelivery(extraType: ExtraType): boolean {
  if (extraType === "WIDE" || extraType === "NO_BALL") {
    return false;
  }
  return true;
}

/**
 * Format legal ball count as a cricket over string (e.g. 14 legal balls -> "2.2").
 * Do not treat overs as ordinary decimal numbers in math.
 */
export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const remainingBalls = safeBalls % 6;
  return `${completedOvers}.${remainingBalls}`;
}

/**
 * Calculate run rate from total runs and legal balls bowled.
 */
export function calculateRunRate(totalRuns: number, legalBalls: number): number {
  if (legalBalls <= 0) {
    return 0;
  }
  const oversFloat = legalBalls / 6;
  return Number((totalRuns / oversFloat).toFixed(2));
}

/**
 * Compute an innings scoreboard directly from its persisted balls.
 */
export function computeScoreboard(balls: BallRecord[], innings: number): Scoreboard {
  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;

  for (const ball of balls) {
    if (ball.innings !== innings) {
      continue;
    }

    totalRuns += ball.batterRuns + ball.extras;
    extras += ball.extras;

    if (ball.isLegal) {
      legalBalls += 1;
    }

    if (ball.isWicket) {
      wickets += 1;
    }
  }

  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;

  return {
    innings,
    totalRuns,
    wickets,
    legalBalls,
    completedOvers,
    ballsInCurrentOver,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(totalRuns, legalBalls),
    extras,
  };
}
