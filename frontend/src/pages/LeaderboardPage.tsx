import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../lib/api";
import type { LeaderboardEntry } from "../types";
import { EmptyState, illustrationForError } from "../components/state/EmptyState";

export function LeaderboardPage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["leaderboard", "demo"],
    queryFn: () => apiRequest<{ leaderboard: LeaderboardEntry[] }>("/api/matches/demo/leaderboard"),
    refetchInterval: 10000,
  });

  const entries = data?.leaderboard ?? [];
  const leader = entries.find((entry) => entry.rank === 1);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Leaderboard</h1>
        <p className="mt-1 text-sm text-muted-text">Ranked prediction points for the live demo match.</p>
      </div>

      {isLoading && <div className="h-40 rounded-lg border border-line bg-card" />}

      {isError && (
        <EmptyState illustration={illustrationForError(error)} title="Leaderboard could not be loaded" description="Please try again in a moment." />
      )}

      {!isLoading && !isError && leader && (
        <p className="text-sm text-muted-text">
          Current leader: <span className="font-semibold text-ink">{leader.name}</span>
        </p>
      )}

      {!isLoading && !isError && entries.length === 0 && (
        <EmptyState illustration="empty-leaderboard" title="No rankings yet" description="Scored predictions will appear here. Make a prediction in the Match Centre." />
      )}

      {!isLoading && !isError && entries.length > 0 && (
        <ol aria-label="Leaderboard standings" className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-card">
          {entries.map((entry) => (
            <LeaderboardRow key={entry.userId} entry={entry} />
          ))}
        </ol>
      )}
    </div>
  );
}

// One row. The first place gets a green accent so the leader stands out.
function LeaderboardRow({ entry }: { entry: LeaderboardEntry }) {
  const isLeader = entry.rank === 1;

  return (
    <li
      className={`flex w-full items-center justify-between gap-3 px-4 py-3 ${
        isLeader ? "border-l-4 border-l-primary bg-primary/5" : ""
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
            isLeader ? "bg-primary text-canvas" : "bg-muted text-ink"
          }`}
        >
          {entry.rank}
        </span>
        <span className="truncate font-medium text-ink">{entry.name}</span>
      </div>
      <span className="flex items-baseline gap-1 tabular-nums text-sm font-semibold text-ink">
        {entry.points}
        <span className="text-ink">pts</span>
      </span>
    </li>
  );
}
