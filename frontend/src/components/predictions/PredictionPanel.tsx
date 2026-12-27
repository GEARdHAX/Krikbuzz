import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import { Button } from "../ui/button";
import { ApiError } from "../../lib/api";
import { EmptyState } from "../state/EmptyState";
import type { PredictionBucket } from "../../types";

const BUCKETS: PredictionBucket[] = ["0-5", "6-10", "11+"];

interface PredictionPanelProps {
  matchId: string;
  innings: number;
  // Backend over number: 0-based, and the over is still open for predictions.
  overIndex: number;
  signedIn: boolean;
}

interface SavedPrediction {
  overIndex: number;
  bucket: PredictionBucket;
}

export function PredictionPanel({ matchId, innings, overIndex, signedIn }: PredictionPanelProps) {
  // Remember the pick only for the over it was made for.
  const [saved, setSaved] = useState<SavedPrediction | null>(null);
  const selectedBucket = saved?.overIndex === overIndex ? saved.bucket : null;
  const overNumber = overIndex + 1;

  const predictionMutation = useMutation({
    mutationFn: (bucket: PredictionBucket) =>
      apiRequest(`/api/matches/${matchId}/predictions`, {
        method: "POST",
        body: JSON.stringify({ innings, over: overIndex, bucket }),
      }),
    onSuccess: (_data, bucket) => {
      setSaved({ overIndex, bucket });
      toast.success(`Prediction saved: ${bucket} runs in over ${overNumber}`);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  return (
    <section className="space-y-3 rounded-lg border border-line bg-card p-4" aria-labelledby="prediction-heading">
      <h2 id="prediction-heading" className="text-base font-semibold text-ink">
        Over {overNumber} prediction
      </h2>
      <p className="text-sm text-neutral-600">How many runs will be scored in over {overNumber}?</p>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Runs bucket">
        {BUCKETS.map((bucket) => (
          <Button
            key={bucket}
            variant={selectedBucket === bucket ? "default" : "outline"}
            aria-pressed={selectedBucket === bucket}
            disabled={!signedIn || predictionMutation.isPending}
            onClick={() => predictionMutation.mutate(bucket)}
            className="w-full"
          >
            {bucket}
          </Button>
        ))}
      </div>

      {predictionMutation.error instanceof ApiError && predictionMutation.error.status === 409 && (
        <EmptyState
          compact
          illustration="prediction-unavailable"
          title="Predictions are closed"
          description="This over has started, so predictions are locked."
        />
      )}

      {!signedIn && (
        <p className="text-xs text-neutral-600">
          <Link to="/profile" className="font-medium text-primary underline">
            Sign in
          </Link>{" "}
          to submit predictions.
        </p>
      )}

      {selectedBucket && (
        <p role="status" className="text-xs text-neutral-700">
          Your prediction for over {overNumber}: {selectedBucket}
        </p>
      )}
    </section>
  );
}
