import type { BucketLabel } from "./predictions.schema.js";

export type DbPredictionBucket = "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS";

const BUCKET_ORDER: BucketLabel[] = ["0-5", "6-10", "11+"];

export function toDbBucket(label: BucketLabel): DbPredictionBucket {
  if (label === "0-5") {
    return "ZERO_TO_FIVE";
  }
  if (label === "6-10") {
    return "SIX_TO_TEN";
  }
  return "ELEVEN_PLUS";
}

export function fromDbBucket(bucket: DbPredictionBucket): BucketLabel {
  if (bucket === "ZERO_TO_FIVE") {
    return "0-5";
  }
  if (bucket === "SIX_TO_TEN") {
    return "6-10";
  }
  return "11+";
}

export function getActualBucket(runsInOver: number): BucketLabel {
  if (runsInOver <= 5) {
    return "0-5";
  }
  if (runsInOver <= 10) {
    return "6-10";
  }
  return "11+";
}

/**
 * Correct bucket: 10 points
 * Adjacent bucket: 3 points
 * Wrong bucket: 0 points
 */
export function calculatePredictionPoints(
  predicted: BucketLabel,
  actual: BucketLabel
): number {
  const predictedIndex = BUCKET_ORDER.indexOf(predicted);
  const actualIndex = BUCKET_ORDER.indexOf(actual);
  const distance = Math.abs(predictedIndex - actualIndex);

  if (distance === 0) {
    return 10;
  }
  if (distance === 1) {
    return 3;
  }
  return 0;
}
