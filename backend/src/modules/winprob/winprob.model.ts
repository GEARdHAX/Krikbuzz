import { fileURLToPath } from "node:url";
import * as ort from "onnxruntime-node";
import { FEATURE_COUNT } from "./winprob.features.js";

// The model is trained offline (ml/train.py). The server only loads it, once, and reuses it.
const MODEL_PATH = fileURLToPath(
  new URL("../../../../ml/models/win_probability.onnx", import.meta.url)
);

let sessionPromise: Promise<ort.InferenceSession> | null = null;

function loadSession(): Promise<ort.InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(MODEL_PATH, {
      executionProviders: ["cpu"],
    });
    // If loading fails, forget the failed promise so a later call can try again.
    sessionPromise.catch(() => {
      sessionPromise = null;
    });
  }
  return sessionPromise;
}

// Returns P(batting side wins) for each feature row, or null if the model cannot run.
// No LLM is involved: this is a local ONNX model.
export async function predictBattingWinProbabilities(
  featureRows: number[][]
): Promise<number[] | null> {
  if (featureRows.length === 0) {
    return [];
  }

  try {
    const session = await loadSession();
    const flat = Float32Array.from(featureRows.flat());
    const input = new ort.Tensor("float32", flat, [featureRows.length, FEATURE_COUNT]);
    const outputs = await session.run({ [session.inputNames[0]]: input });

    // The classifier's second output holds [P(class 0), P(class 1)] for each row.
    const probabilityTensor = outputs[session.outputNames[1]];
    const values = probabilityTensor.data as Float32Array;
    return featureRows.map((_row, index) => Number(values[index * 2 + 1]));
  } catch (error) {
    console.error("Win-probability model failed:", error);
    return null;
  }
}
