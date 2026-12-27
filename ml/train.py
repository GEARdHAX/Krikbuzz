"""Train, evaluate and export the live win-probability model.

Run from the ml/ folder after downloading Cricsheet T20 JSON into ml/data/raw/t20s/:
    python train.py

Outputs (committed):
    models/win_probability.onnx   model for the Node.js backend
    models/metadata.json          feature order, split sizes and evaluation results
    models/golden_cases.json      sample states and expected probabilities for the Node test

Training is offline only. The live server never trains; it loads the ONNX file once.
"""

import glob
import json
import os
import datetime

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from features import FEATURE_NAMES, compute_features

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(HERE, "data", "raw", "t20s")
MODEL_DIR = os.path.join(HERE, "models")
SEED = 42


def is_legal(delivery):
    extras = delivery.get("extras", {})
    return "wides" not in extras and "noballs" not in extras


def match_rows(match):
    """Return one row per delivery: features after that delivery, plus the label.

    The label is 1 when the batting side in that delivery's innings went on to win the match.
    Matches without a winner (no result, tie) return None and are excluded.
    """
    winner = match.get("info", {}).get("outcome", {}).get("winner")
    innings_list = match.get("innings", [])
    if not winner or len(innings_list) < 2:
        return None

    first_total = 0
    for innings in innings_list[:1]:
        for over in innings["overs"]:
            for delivery in over["deliveries"]:
                first_total += delivery["runs"]["total"]
    target = first_total + 1

    rows = []
    for innings_no, innings in enumerate(innings_list[:2], start=1):
        batting_team = innings["team"]
        label = 1 if batting_team == winner else 0
        innings_target = target if innings_no == 2 else 0
        score = 0
        wickets = 0
        balls_faced = 0
        for over in innings["overs"]:
            for delivery in over["deliveries"]:
                score += delivery["runs"]["total"]
                wickets += len(delivery.get("wickets", []))
                if is_legal(delivery):
                    balls_faced += 1
                rows.append(
                    compute_features(innings_no, score, wickets, balls_faced, innings_target)
                    + [label]
                )
    return rows


def load_dataset():
    files = sorted(glob.glob(os.path.join(DATA_DIR, "*.json")))
    if not files:
        raise SystemExit(f"No match files found in {DATA_DIR}. Download Cricsheet T20 JSON first.")

    all_rows = []
    match_ids = []
    used = 0
    skipped = 0
    for path in files:
        with open(path, encoding="utf8") as handle:
            match = json.load(handle)
        rows = match_rows(match)
        if rows is None:
            skipped += 1
            continue
        used += 1
        match_id = os.path.splitext(os.path.basename(path))[0]
        all_rows.extend(rows)
        match_ids.extend([match_id] * len(rows))

    frame = pd.DataFrame(all_rows, columns=FEATURE_NAMES + ["label"])
    frame["match_id"] = match_ids
    return frame, used, skipped


def expected_calibration_error(y_true, y_prob, bins=10):
    edges = np.linspace(0, 1, bins + 1)
    total = len(y_true)
    error = 0.0
    table = []
    for low, high in zip(edges[:-1], edges[1:]):
        if high == 1.0:
            mask = (y_prob >= low) & (y_prob <= high)
        else:
            mask = (y_prob >= low) & (y_prob < high)
        count = int(mask.sum())
        if count == 0:
            table.append({"bin": f"{low:.1f}-{high:.1f}", "count": 0})
            continue
        predicted = float(y_prob[mask].mean())
        observed = float(y_true[mask].mean())
        error += (count / total) * abs(predicted - observed)
        table.append({
            "bin": f"{low:.1f}-{high:.1f}",
            "count": count,
            "mean_predicted": round(predicted, 4),
            "observed_win_rate": round(observed, 4),
        })
    return error, table


def evaluate(y_true, y_prob):
    y_pred = (y_prob >= 0.5).astype(int)
    ece, table = expected_calibration_error(y_true, y_prob)
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "log_loss": round(float(log_loss(y_true, y_prob, labels=[0, 1])), 4),
        "brier_score": round(float(brier_score_loss(y_true, y_prob)), 4),
        "expected_calibration_error": round(float(ece), 4),
        "reliability_table": table,
    }


def build_models():
    return {
        "logistic_regression": make_pipeline(
            StandardScaler(), LogisticRegression(max_iter=1000)
        ),
        "hist_gradient_boosting": HistGradientBoostingClassifier(
            max_iter=200, learning_rate=0.1, max_leaf_nodes=31, random_state=SEED
        ),
        "xgboost": XGBClassifier(
            n_estimators=300, max_depth=5, learning_rate=0.1,
            eval_metric="logloss", random_state=SEED, n_jobs=4,
        ),
    }


def export_onnx(model, name, path):
    from skl2onnx import convert_sklearn
    from skl2onnx.common.data_types import FloatTensorType

    initial = [("input", FloatTensorType([None, len(FEATURE_NAMES)]))]
    # The classifier is the last step of a pipeline; zipmap off gives a plain probability array.
    classifier = model.steps[-1][1] if hasattr(model, "steps") else model
    onnx_model = convert_sklearn(
        model, initial_types=initial, options={id(classifier): {"zipmap": False}}
    )
    with open(path, "wb") as handle:
        handle.write(onnx_model.SerializeToString())


def main():
    print("Loading matches...")
    frame, used, skipped = load_dataset()
    print(f"Matches used: {used}, skipped (no winner or incomplete): {skipped}, rows: {len(frame)}")

    features = frame[FEATURE_NAMES].to_numpy(dtype=np.float32)
    labels = frame["label"].to_numpy(dtype=np.int64)
    groups = frame["match_id"].to_numpy()

    # Split by match so no match appears in more than one set.
    outer = GroupShuffleSplit(n_splits=1, test_size=0.15, random_state=SEED)
    train_val_idx, test_idx = next(outer.split(features, labels, groups))
    inner = GroupShuffleSplit(n_splits=1, test_size=0.1765, random_state=SEED)
    train_rel, val_rel = next(inner.split(features[train_val_idx], labels[train_val_idx], groups[train_val_idx]))
    train_idx = train_val_idx[train_rel]
    val_idx = train_val_idx[val_rel]

    train_matches = set(groups[train_idx])
    val_matches = set(groups[val_idx])
    test_matches = set(groups[test_idx])
    assert not (train_matches & val_matches), "match leakage between train and validation"
    assert not (train_matches & test_matches), "match leakage between train and test"
    assert not (val_matches & test_matches), "match leakage between validation and test"

    print(f"Split by match: train {len(train_matches)} matches / {len(train_idx)} rows, "
          f"validation {len(val_matches)} / {len(val_idx)}, test {len(test_matches)} / {len(test_idx)}")

    x_train, y_train = features[train_idx], labels[train_idx]
    x_val, y_val = features[val_idx], labels[val_idx]
    x_test, y_test = features[test_idx], labels[test_idx]

    # Baseline: always predict the training win rate.
    base_rate = float(y_train.mean())
    baseline_val = np.full(len(y_val), base_rate)
    baseline_test = np.full(len(y_test), base_rate)

    results = {"baseline_constant": {
        "validation": evaluate(y_val, baseline_val),
        "test": evaluate(y_test, baseline_test),
    }}

    models = build_models()
    fitted = {}
    for name, model in models.items():
        print(f"Training {name}...")
        model.fit(x_train, y_train)
        fitted[name] = model
        val_prob = model.predict_proba(x_val)[:, 1]
        results[name] = {"validation": evaluate(y_val, val_prob)}

    # Choose the model by validation log loss only. The test set is used once, after the choice.
    chosen_name = min(fitted, key=lambda n: results[n]["validation"]["log_loss"])
    chosen = fitted[chosen_name]
    print(f"Chosen by validation log loss: {chosen_name}")

    for name, model in fitted.items():
        test_prob = model.predict_proba(x_test)[:, 1]
        results[name]["test"] = evaluate(y_test, test_prob)

    os.makedirs(MODEL_DIR, exist_ok=True)
    onnx_path = os.path.join(MODEL_DIR, "win_probability.onnx")
    if chosen_name == "xgboost":
        # Convert the XGBoost model through its sklearn wrapper's booster.
        from onnxmltools import convert_xgboost
        from onnxmltools.convert.common.data_types import FloatTensorType as OnnxFloat
        onnx_model = convert_xgboost(
            chosen, initial_types=[("input", OnnxFloat([None, len(FEATURE_NAMES)]))]
        )
        with open(onnx_path, "wb") as handle:
            handle.write(onnx_model.SerializeToString())
    else:
        export_onnx(chosen, chosen_name, onnx_path)

    # Check the exported model gives the same probabilities as the trained model.
    import onnxruntime as ort
    session = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    onnx_out = session.run(None, {input_name: x_test[:500].astype(np.float32)})
    onnx_prob = _positive_probability(onnx_out)
    sklearn_prob = chosen.predict_proba(x_test[:500])[:, 1]
    max_diff = float(np.max(np.abs(onnx_prob - sklearn_prob)))
    print(f"ONNX vs trained model, max absolute difference on 500 rows: {max_diff:.6f}")
    assert max_diff < 1e-3, "ONNX export does not match the trained model"

    golden_idx = np.random.default_rng(SEED).choice(len(x_test), size=25, replace=False)
    golden = []
    for index in golden_idx:
        golden.append({
            "features": [round(float(v), 6) for v in x_test[index]],
            "expected_batting_win_probability": round(float(_positive_probability(
                session.run(None, {input_name: x_test[index:index + 1].astype(np.float32)})
            )[0]), 6),
        })
    with open(os.path.join(MODEL_DIR, "golden_cases.json"), "w", encoding="utf8") as handle:
        json.dump(golden, handle, indent=2)

    metadata = {
        "model": chosen_name,
        "trained_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "dataset": "Cricsheet T20 international/league JSON (t20s_json.zip)",
        "matches_used": used,
        "matches_skipped": skipped,
        "rows": int(len(frame)),
        "split": {
            "train_matches": len(train_matches), "train_rows": int(len(train_idx)),
            "validation_matches": len(val_matches), "validation_rows": int(len(val_idx)),
            "test_matches": len(test_matches), "test_rows": int(len(test_idx)),
        },
        "features": FEATURE_NAMES,
        "label": "1 if the batting side of that innings won the match",
        "results": results,
        "limitations": [
            "Trained on historical T20 matches only; the demo simulator produces unrealistic states that the model has not seen.",
            "Predicts the batting side's chance; the bowling side's chance is 1 minus it.",
            "Does not use players, venue, toss, pitch or weather.",
            "Rows are every delivery, so early-innings states are heavily weighted toward matches with long innings.",
            "Matches shortened by rain (DLS) are not special-cased; their targets may be wrong.",
            "Super overs are not modelled.",
            "Probabilities are estimates, not guarantees.",
        ],
    }
    with open(os.path.join(MODEL_DIR, "metadata.json"), "w", encoding="utf8") as handle:
        json.dump(metadata, handle, indent=2)

    print(json.dumps({name: results[name]["test"] for name in fitted}, indent=2))


def _positive_probability(onnx_out):
    """Pull P(class 1) out of the outputs of an sklearn or XGBoost ONNX classifier."""
    probabilities = onnx_out[1]
    if isinstance(probabilities, list):
        # Some exporters return one dict per row, keyed by class label.
        return np.array([item[1] for item in probabilities], dtype=np.float64)
    return np.asarray(probabilities)[:, 1].astype(np.float64)


if __name__ == "__main__":
    main()
