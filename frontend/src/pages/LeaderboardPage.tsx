import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../lib/api";
import type { LeaderboardEntry } from "../types";

export function LeaderboardPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["leaderboard", "demo"],
    queryFn: () => apiRequest<{ leaderboard: LeaderboardEntry[] }>("/api/matches/demo/leaderboard"),
    refetchInterval: 10000,
  });

  const entries = data?.leaderboard ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Leaderboard</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Ranked prediction points for the live demo match.
        </p>
      </div>

      {isLoading && <div className="h-40 animate-pulse rounded-lg border border-line bg-white" />}

      {isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Unable to load leaderboard right now.
        </div>
      )}

      {!isLoading && !isError && (
        <div className="divide-y divide-line rounded-lg border border-line bg-white">
          {entries.map((entry) => (
            <div key={entry.userId} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full tabular-nums text-xs font-semibold ${
                    entry.rank === 1
                      ? "bg-primary text-white"
                      : "bg-canvas text-neutral-700"
                  }`}
                >
                  {entry.rank}
                </span>
                <span className="truncate font-medium text-ink">{entry.name}</span>
              </div>
              <span className="tabular-nums text-sm font-semibold text-ink">
                {entry.points} pts
              </span>
            </div>
          ))}
          {entries.length === 0 && (
            <p className="p-6 text-center text-sm text-neutral-500">
              No scored predictions yet. Make a prediction in the Match Centre!
            </p>
          )}
        </div>
      )}
    </div>
  );
}
