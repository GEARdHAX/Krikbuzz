import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { apiRequest } from "../lib/api";
import { TeamFlag } from "../components/match/TeamFlag";
import { EmptyState, illustrationForError } from "../components/state/EmptyState";
import type { MatchSummary } from "../types";

type StatusFilter = "all" | "live" | "completed";

export function MatchesPage() {
  const [filter, setFilter] = useState<StatusFilter>("all");

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["matches"],
    queryFn: () => apiRequest<{ matches: MatchSummary[] }>("/api/matches"),
    refetchInterval: 10000,
  });

  const matches = data?.matches ?? [];
  const liveMatches = matches.filter((match) => match.status === "LIVE");
  const completedMatches = matches.filter((match) => match.status === "COMPLETED");
  const showLive = filter !== "completed";
  const showCompleted = filter !== "live";
  const visibleCount = (showLive ? liveMatches.length : 0) + (showCompleted ? completedMatches.length : 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Matches</h1>
          <p className="mt-1 text-sm text-muted-text">Follow live scores, ball-by-ball commentary, and predictions.</p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as StatusFilter)}
          aria-label="Filter matches by status"
          className="h-9 rounded-md border border-line bg-card px-3 text-sm font-medium text-ink focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <option value="all">All matches</option>
          <option value="live">Live only</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {isLoading && (
        <div className="space-y-3" role="status" aria-label="Loading matches">
          <div className="h-24 rounded-lg border border-line bg-card" />
          <div className="h-24 rounded-lg border border-line bg-card" />
        </div>
      )}

      {isError && (
        <EmptyState
          illustration={illustrationForError(error)}
          title="Matches could not be loaded"
          description="Please try again in a moment."
        />
      )}

      {!isLoading && !isError && showLive && liveMatches.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-text">Live</h2>
          <ul className="space-y-3">
            {liveMatches.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </ul>
        </section>
      )}

      {!isLoading && !isError && showCompleted && completedMatches.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-text">Completed</h2>
          <ul className="space-y-3">
            {completedMatches.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </ul>
        </section>
      )}

      {!isLoading && !isError && matches.length === 0 && (
        <EmptyState illustration="no-live-matches" title="No matches yet" description="Matches will appear here when they are scheduled." />
      )}

      {!isLoading && !isError && matches.length > 0 && visibleCount === 0 && (
        <EmptyState illustration="no-search-results" title="Nothing matches this filter" description="Try another status filter." />
      )}
    </div>
  );
}

// One compact card per match. The whole card is the link to the match centre.
function MatchCard({ match }: { match: MatchSummary }) {
  const isLive = match.status === "LIVE";

  return (
    <li>
      <Link
        to={`/matches/${match.id}`}
        className="flex items-center justify-between gap-3 rounded-lg border border-line bg-card p-4 transition-colors hover:border-primary/40"
      >
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-canvas">
                <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                Live
              </span>
            ) : (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-ink">Completed</span>
            )}
            <span className="truncate text-xs text-muted-text">{match.title}</span>
          </div>
          <div className="flex items-center gap-2 font-semibold text-ink">
            <TeamFlag team={match.battingTeam} size="sm" />
            <span>{match.battingTeam}</span>
            <span className="text-xs font-normal text-muted-text">vs</span>
            <TeamFlag team={match.bowlingTeam} size="sm" />
            <span>{match.bowlingTeam}</span>
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-semibold text-ink">
              {match.totalRuns}/{match.wickets}
            </span>
            <span className="text-sm text-muted-text">({match.overs} ov)</span>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-text" aria-hidden="true" />
      </Link>
    </li>
  );
}
