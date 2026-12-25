import { z } from "zod";

export const ALLOWED_BUCKETS = ["0-5", "6-10", "11+"] as const;
export type BucketLabel = (typeof ALLOWED_BUCKETS)[number];

export const submitPredictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(0),
  bucket: z.enum(ALLOWED_BUCKETS),
});

export type SubmitPredictionInput = z.infer<typeof submitPredictionSchema>;
