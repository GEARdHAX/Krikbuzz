// Bonus — live win probability. Checks the feature definition, the ONNX model, and the
// "no estimate when the data is incomplete" rules.

import { readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import { computeFeatures, FEATURE_NAMES } from "../../backend/src/modules/winprob/winprob.features.js";
import { predictBattingWinProbabilities } from "../../backend/src/modules/winprob/winprob.model.js";
import { deriveInningsStates, type DeliveryFact } from "../../backend/src/modules/winprob/winprob.state.js";

const { matchRow, deliveryRows } = vi.hoisted(() => ({
  matchRow: { value: null as null | Record<string, unknown> },
  deliveryRows: { value: [] as Array<Record<string, unknown>> },
}));

vi.mock("../../backend/src/config/db.js", () => {
  return {
    prisma: {
      match: { findUnique: async () => matchRow.value },
      ball: { findMany: async () => deliveryRows.value },
    },
  };
});

interface GoldenCase {
  features: number[];
  expected_batting_win_probability: number;
}

const golden: GoldenCase[] = JSON.parse(
  readFileSync(new URL("../../ml/models/golden_cases.json", import.meta.url), "utf8")
);

describe("WP — feature definition matches the training code", () => {
  it("has the feature order the model was trained with", () => {
    expect(FEATURE_NAMES).toEqual([
      "innings", "score", "wickets", "balls_faced", "balls_remaining",
      "wickets_remaining", "target", "runs_required", "current_rr", "required_rr",
    ]);
  });

  it("reproduces every golden feature vector from the Python training code", () => {
    for (const sample of golden) {
      const [innings, score, wickets, ballsFaced, , , target] = sample.features;
      const rebuilt = computeFeatures({ innings, score, wickets, ballsFaced, target });
      rebuilt.forEach((value, index) => {
        expect(value).toBeCloseTo(sample.features[index], 5);
      });
    }
  });

  it("zeroes the chase features in the first innings", () => {
    const features = computeFeatures({ innings: 1, score: 40, wickets: 2, ballsFaced: 30, target: 0 });
    expect(features[6]).toBe(0); // target
    expect(features[7]).toBe(0); // runs_required
    expect(features[9]).toBe(0); // required_rr
  });

  it("caps the required run rate and never goes negative", () => {
    // No balls left, runs still needed: the required rate is capped at 36.
    const capped = computeFeatures({ innings: 2, score: 50, wickets: 3, ballsFaced: 120, target: 160 });
    expect(capped[9]).toBe(36);

    // Target already passed: nothing required.
    const passed = computeFeatures({ innings: 2, score: 170, wickets: 3, ballsFaced: 100, target: 160 });
    expect(passed[7]).toBe(0);
    expect(passed[9]).toBe(0);
  });
});

describe("WP — ONNX model", () => {
  it("returns the same probabilities as the trained model on the golden cases", async () => {
    const rows = golden.map((sample) => sample.features);
    const probabilities = await predictBattingWinProbabilities(rows);

    expect(probabilities).not.toBeNull();
    probabilities!.forEach((probability, index) => {
      expect(probability).toBeCloseTo(golden[index].expected_batting_win_probability, 4);
      expect(probability).toBeGreaterThanOrEqual(0);
      expect(probability).toBeLessThanOrEqual(1);
    });
  });

  it("returns an empty list for no rows without loading anything", async () => {
    expect(await predictBattingWinProbabilities([])).toEqual([]);
  });
});

function delivery(seq: number, innings: number, runs: number, extra: Partial<DeliveryFact> = {}): DeliveryFact {
  return { seq, innings, runs, isLegal: true, isWicket: false, ...extra };
}

describe("WP — state from stored deliveries", () => {
  const firstInnings = [delivery(1, 1, 4), delivery(2, 1, 0), delivery(3, 1, 6)];

  it("refuses an estimate before the innings has any deliveries", () => {
    const result = deriveInningsStates(firstInnings, { currentInnings: 2, totalRuns: 0, wickets: 0, legalBalls: 0 }, false);
    expect(result).toEqual({ ok: false, reason: "innings_not_started" });

    const freshFirstInnings = deriveInningsStates([], { currentInnings: 1, totalRuns: 0, wickets: 0, legalBalls: 0 }, false);
    expect(freshFirstInnings).toEqual({ ok: false, reason: "innings_not_started" });
  });

  it("uses first-innings total + 1 as the target for the chase", () => {
    const chase = [delivery(4, 2, 1), delivery(5, 2, 2, { isWicket: true, isLegal: false })];
    const result = deriveInningsStates(
      [...firstInnings, ...chase],
      { currentInnings: 2, totalRuns: 3, wickets: 1, legalBalls: 1 },
      false
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.points[0].target).toBe(11); // 4 + 0 + 6 = 10, plus 1
      expect(result.points[1].wickets).toBe(1);
    }
  });

  it("refuses an estimate when the stored totals disagree with the deliveries", () => {
    const result = deriveInningsStates(
      firstInnings,
      { currentInnings: 1, totalRuns: 99, wickets: 0, legalBalls: 3 },
      false
    );
    expect(result).toEqual({ ok: false, reason: "state_mismatch" });
  });

  it("refuses a chase estimate when the first innings may be cut off by the query window", () => {
    const onlyChase = [delivery(10, 2, 1)];
    const result = deriveInningsStates(
      onlyChase,
      { currentInnings: 2, totalRuns: 1, wickets: 0, legalBalls: 1 },
      true
    );
    expect(result).toEqual({ ok: false, reason: "target_unknown" });
  });
});
