"""Feature definition for the live win-probability model.

The same definition is re-implemented in TypeScript at
backend/src/modules/winprob/winprob.features.ts. Any change here must be made there too.
The golden-file test in tests/WP keeps the two in step.
"""

# Order matters: the ONNX model reads features by position.
FEATURE_NAMES = [
    "innings",            # 1 or 2
    "score",              # runs scored by the batting side in this innings (incl. extras)
    "wickets",            # wickets lost in this innings
    "balls_faced",        # legal deliveries bowled in this innings
    "balls_remaining",    # 120 - balls_faced (T20)
    "wickets_remaining",  # 10 - wickets
    "target",             # first-innings total + 1 (0 in the first innings)
    "runs_required",      # target - score, floored at 0 (0 in the first innings)
    "current_rr",         # score per over so far
    "required_rr",        # runs_required per over left, capped at 36 (0 in the first innings)
]

BALLS_PER_INNINGS = 120
MAX_RUN_RATE = 36.0
MAX_WICKETS = 10


def compute_features(innings, score, wickets, balls_faced, target):
    """Return the feature vector for one match state, in FEATURE_NAMES order.

    innings: 1 or 2. target: first-innings total + 1 for innings 2, 0 for innings 1.
    """
    balls_remaining = max(BALLS_PER_INNINGS - balls_faced, 0)
    wickets_remaining = max(MAX_WICKETS - wickets, 0)
    runs_required = max(target - score, 0) if innings == 2 else 0
    current_rr = score * 6.0 / balls_faced if balls_faced > 0 else 0.0

    if innings != 2:
        required_rr = 0.0
    elif balls_remaining > 0:
        required_rr = min(runs_required * 6.0 / balls_remaining, MAX_RUN_RATE)
    else:
        required_rr = MAX_RUN_RATE if runs_required > 0 else 0.0

    return [
        float(innings),
        float(score),
        float(wickets),
        float(balls_faced),
        float(balls_remaining),
        float(wickets_remaining),
        float(target if innings == 2 else 0),
        float(runs_required),
        float(current_rr),
        float(required_rr),
    ]
