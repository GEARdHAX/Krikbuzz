// Feature definition for the live win-probability model.
// This must match ml/features.py exactly. The golden-file test in tests/WP checks that it does.

export const FEATURE_NAMES = [
  "innings",
  "score",
  "wickets",
  "balls_faced",
  "balls_remaining",
  "wickets_remaining",
  "target",
  "runs_required",
  "current_rr",
  "required_rr",
] as const;

export const FEATURE_COUNT = FEATURE_NAMES.length;

const BALLS_PER_INNINGS = 120;
const MAX_RUN_RATE = 36;
const MAX_WICKETS = 10;

export interface MatchStateInput {
  innings: number;
  score: number;
  wickets: number;
  ballsFaced: number;
  // First-innings total + 1, used only in the second innings.
  target: number;
}

// Returns the feature vector for one match state, in FEATURE_NAMES order.
export function computeFeatures(state: MatchStateInput): number[] {
  const { innings, score, wickets, ballsFaced, target } = state;
  const isChase = innings === 2;

  const ballsRemaining = Math.max(BALLS_PER_INNINGS - ballsFaced, 0);
  const wicketsRemaining = Math.max(MAX_WICKETS - wickets, 0);
  const runsRequired = isChase ? Math.max(target - score, 0) : 0;
  const currentRunRate = ballsFaced > 0 ? (score * 6) / ballsFaced : 0;

  let requiredRunRate = 0;
  if (isChase) {
    if (ballsRemaining > 0) {
      requiredRunRate = Math.min((runsRequired * 6) / ballsRemaining, MAX_RUN_RATE);
    } else {
      requiredRunRate = runsRequired > 0 ? MAX_RUN_RATE : 0;
    }
  }

  return [
    innings,
    score,
    wickets,
    ballsFaced,
    ballsRemaining,
    wicketsRemaining,
    isChase ? target : 0,
    runsRequired,
    currentRunRate,
    requiredRunRate,
  ];
}
