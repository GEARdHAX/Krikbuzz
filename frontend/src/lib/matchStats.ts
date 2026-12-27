import type { Ball } from "../types";

export interface MatchStats {
  fours: number;
  sixes: number;
  dotBalls: number;
  extras: number;
  wickets: number;
}

// Counts the headline numbers for the summary tab from the balls bowled so far.
export function computeMatchStats(balls: Ball[]): MatchStats {
  const stats: MatchStats = { fours: 0, sixes: 0, dotBalls: 0, extras: 0, wickets: 0 };

  for (const ball of balls) {
    if (ball.batterRuns === 4) {
      stats.fours += 1;
    }
    if (ball.batterRuns === 6) {
      stats.sixes += 1;
    }
    // A dot ball is a legal delivery with no runs at all.
    if (ball.isLegal && ball.batterRuns === 0 && ball.extras === 0) {
      stats.dotBalls += 1;
    }
    stats.extras += ball.extras;
    if (ball.isWicket) {
      stats.wickets += 1;
    }
  }

  return stats;
}
