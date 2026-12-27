import { computeFeatures } from "./winprob.features.js";

// One persisted delivery, as the win-probability code needs it.
export interface DeliveryFact {
  seq: number;
  innings: number;
  runs: number; // batter runs + extras
  isLegal: boolean;
  isWicket: boolean;
}

// The match row fields used to check that the rebuilt state agrees with the stored state.
export interface MatchTotals {
  currentInnings: number;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
}

export type UnavailableReason =
  | "innings_not_started"
  | "target_unknown"
  | "state_mismatch";

export interface StatePoint {
  seq: number;
  innings: number;
  target: number;
  score: number;
  wickets: number;
  ballsFaced: number;
  features: number[];
}

export type DerivedState =
  | { ok: true; points: StatePoint[] }
  | { ok: false; reason: UnavailableReason };

// Returns the current innings as one feature point per delivery, oldest first.
// `deliveriesAsc` must be the most recent deliveries of the match, oldest first.
// `windowTruncated` is true when the query returned the maximum number of rows, so older
// deliveries may be missing.
export function deriveInningsStates(
  deliveriesAsc: DeliveryFact[],
  match: MatchTotals,
  windowTruncated: boolean
): DerivedState {
  // Walk back to the first delivery of the current innings.
  let currentStart = deliveriesAsc.length;
  while (currentStart > 0 && deliveriesAsc[currentStart - 1].innings === match.currentInnings) {
    currentStart -= 1;
  }
  const currentInningsDeliveries = deliveriesAsc.slice(currentStart);
  if (currentInningsDeliveries.length === 0) {
    return { ok: false, reason: "innings_not_started" };
  }

  // The target is the first innings total + 1. Only needed for the chasing side.
  let target = 0;
  if (match.currentInnings === 2) {
    let previousStart = currentStart;
    while (previousStart > 0 && deliveriesAsc[previousStart - 1].innings !== match.currentInnings) {
      previousStart -= 1;
    }
    const firstInningsDeliveries = deliveriesAsc.slice(previousStart, currentStart);
    const firstInningsIsComplete = previousStart > 0 || !windowTruncated;
    if (firstInningsDeliveries.length === 0 || !firstInningsIsComplete) {
      return { ok: false, reason: "target_unknown" };
    }
    const firstInningsTotal = firstInningsDeliveries.reduce((sum, delivery) => sum + delivery.runs, 0);
    target = firstInningsTotal + 1;
  }

  const points: StatePoint[] = [];
  let score = 0;
  let wickets = 0;
  let ballsFaced = 0;
  for (const delivery of currentInningsDeliveries) {
    score += delivery.runs;
    if (delivery.isWicket) {
      wickets += 1;
    }
    if (delivery.isLegal) {
      ballsFaced += 1;
    }
    points.push({
      seq: delivery.seq,
      innings: match.currentInnings,
      target,
      score,
      wickets,
      ballsFaced,
      features: computeFeatures({
        innings: match.currentInnings,
        score,
        wickets,
        ballsFaced,
        target,
      }),
    });
  }

  // The rebuilt totals must match the stored match row, or the state is not trustworthy.
  const matches =
    score === match.totalRuns && wickets === match.wickets && ballsFaced === match.legalBalls;
  if (!matches) {
    return { ok: false, reason: "state_mismatch" };
  }

  return { ok: true, points };
}
