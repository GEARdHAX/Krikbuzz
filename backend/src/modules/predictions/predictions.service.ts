import { EventEmitter } from "node:events";
import { prisma } from "../../config/db.js";
import { AppError } from "../../middleware/errorHandler.js";
import type { SubmitPredictionInput } from "./predictions.schema.js";
import {
  calculatePredictionPoints,
  fromDbBucket,
  getActualBucket,
  toDbBucket,
  type DbPredictionBucket,
} from "./predictions.scoring.js";

// Emits "scored" (payload: { matchId }) whenever a completed over changes the leaderboard.
export const predictionEventEmitter = new EventEmitter();

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
}

export async function submitPrediction(
  matchId: string,
  userId: string,
  input: SubmitPredictionInput
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const match = await tx.match.findUnique({ where: { id: matchId } });

      if (!match) {
        throw new AppError("Match not found", 404);
      }

      // Lock predictions once the over has started.
      const overStartBall = input.over * 6;
      const isLocked =
        match.currentInnings > input.innings ||
        (match.currentInnings === input.innings && match.legalBalls > overStartBall);

      if (isLocked) {
        throw new AppError("Predictions are locked because this over has already started", 409);
      }

      const existing = await tx.prediction.findUnique({
        where: {
          matchId_userId_innings_over: {
            matchId,
            userId,
            innings: input.innings,
            over: input.over,
          },
        },
      });

      if (existing) {
        throw new AppError("You have already submitted a prediction for this over", 409);
      }

      const created = await tx.prediction.create({
        data: {
          matchId,
          userId,
          innings: input.innings,
          over: input.over,
          bucket: toDbBucket(input.bucket),
        },
      });

      return {
        ...created,
        bucket: fromDbBucket(created.bucket as DbPredictionBucket),
      };
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    const prismaError = error as { code?: string };
    if (prismaError.code === "P2002") {
      throw new AppError("You have already submitted a prediction for this over", 409);
    }
    throw error;
  }
}

export async function scoreCompletedOver(
  matchId: string,
  innings: number,
  over: number,
  totalRunsInOver: number
): Promise<number> {
  const actualBucket = getActualBucket(totalRunsInOver);

  const pendingPredictions = await prisma.prediction.findMany({
    where: {
      matchId,
      innings,
      over,
      points: null,
    },
  });

  let scoredCount = 0;
  for (const prediction of pendingPredictions) {
    const predictedLabel = fromDbBucket(prediction.bucket as DbPredictionBucket);
    const points = calculatePredictionPoints(predictedLabel, actualBucket);

    await prisma.prediction.update({
      where: { id: prediction.id },
      data: {
        points,
        scoredAt: new Date(),
      },
    });
    scoredCount += 1;
  }

  if (scoredCount > 0) {
    predictionEventEmitter.emit("scored", { matchId });
  }

  return scoredCount;
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const predictions = await prisma.prediction.findMany({
    where: {
      matchId,
      points: { not: null },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  const totalsByUser = new Map<string, { name: string; points: number }>();

  for (const prediction of predictions) {
    const current = totalsByUser.get(prediction.userId) ?? {
      name: prediction.user.name,
      points: 0,
    };
    current.points += prediction.points ?? 0;
    totalsByUser.set(prediction.userId, current);
  }

  const sorted = Array.from(totalsByUser.entries())
    .map(([userId, data]) => {
      return {
        userId,
        name: data.name,
        points: data.points,
      };
    })
    .sort((a, b) => {
      if (b.points !== a.points) {
        return b.points - a.points;
      }
      return a.name.localeCompare(b.name);
    });

  return sorted.map((entry, index) => {
    return {
      rank: index + 1,
      ...entry,
    };
  });
}
