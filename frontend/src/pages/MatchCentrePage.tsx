import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageSquare, Sparkles, Target } from "lucide-react";
import { apiRequest } from "../lib/api";
import { MatchWebSocketClient, type ConnectionStatus } from "../lib/ws";
import { useAuthStore } from "../stores/authStore";
import { CurrentOver } from "../components/match/CurrentOver";
import { TeamFlag } from "../components/match/TeamFlag";
import { ScorecardTable } from "../components/match/ScorecardTable";
import { CommentaryList } from "../components/match/CommentaryList";
import { PredictionPanel } from "../components/predictions/PredictionPanel";
import { ChatPanel } from "../components/chat/ChatPanel";
import { AskPanel } from "../components/ask-match/AskPanel";
import { WicketAlertButton } from "../components/alerts/WicketAlertButton";
import { MatchStats } from "../components/match/MatchStats";
import { WinProbabilityCard, type WinProbability } from "../components/winprob/WinProbabilityCard";
import { InningsSummaryCard, type InningsSummary } from "../components/summary/InningsSummaryCard";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { EmptyState, illustrationForError } from "../components/state/EmptyState";
import type { Ball, ChatMessage, MatchSummary } from "../types";

type SideView = "none" | "predictions" | "chat" | "ask";


export function MatchCentrePage() {
  const { id = "demo" } = useParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  const [sideView, setSideView] = useState<SideView>("none");
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>("connecting");

  const matchQuery = useQuery({
    queryKey: ["match", id],
    queryFn: () => apiRequest<{ match: MatchSummary }>(`/api/matches/${id}`),
  });

  const ballsQuery = useQuery({
    queryKey: ["balls", id],
    queryFn: () => apiRequest<{ balls: Ball[] }>(`/api/matches/${id}/balls?since=0`),
  });

  const winProbQuery = useQuery({
    queryKey: ["winprob", id],
    queryFn: () => apiRequest<WinProbability>(`/api/matches/${id}/winprob`),
    // Live updates arrive on the socket; this fetch only fills the first view.
    staleTime: Infinity,
  });

  // Filled only by the socket: a finished innings is pushed once, when it ends.
  const summaryQuery = useQuery({
    queryKey: ["innings-summary", id],
    queryFn: () => [] as InningsSummary[],
    staleTime: Infinity,
  });

  // One socket per match. Balls, chat and leaderboard changes all arrive on it.
  useEffect(() => {
    const initialSeq = queryClient.getQueryData<{ match: MatchSummary }>(["match", id])?.match.lastSeq ?? 0;
    const client = new MatchWebSocketClient(id, initialSeq, {
      onStatusChange: setWsStatus,
      onBall: (ball) => {
        queryClient.setQueryData<{ balls: Ball[] }>(["balls", id], (prev) => {
          const current = prev?.balls ?? [];
          if (current.some((b) => b.seq === ball.seq)) {
            return prev ?? { balls: current };
          }
          return { balls: [...current, ball] };
        });

        queryClient.setQueryData<{ match: MatchSummary }>(["match", id], (prev) => {
          if (!prev) {
            return prev;
          }
          const nextLegalBalls = ball.isLegal
            ? prev.match.legalBalls + 1
            : prev.match.legalBalls;
          const nextTotalRuns = ball.totalRuns ?? prev.match.totalRuns;
          const nextRunRate =
            nextLegalBalls > 0
              ? Number((nextTotalRuns / (nextLegalBalls / 6)).toFixed(2))
              : prev.match.runRate;

          return {
            match: {
              ...prev.match,
              lastSeq: ball.seq,
              totalRuns: nextTotalRuns,
              wickets: ball.wickets ?? prev.match.wickets,
              legalBalls: nextLegalBalls,
              overs: ball.overs ?? prev.match.overs,
              runRate: nextRunRate,
            },
          };
        });
      },
      onChat: (message: ChatMessage) => {
        // Only update a chat list that is already loaded. Skip messages we already have.
        queryClient.setQueryData<{ messages: ChatMessage[] }>(["chat", id], (prev) => {
          if (!prev || prev.messages.some((m) => m.id === message.id)) {
            return prev;
          }
          return { messages: [...prev.messages, message] };
        });
      },
      onLeaderboard: () => {
        void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      },
      onWinProb: (estimate) => {
        queryClient.setQueryData<WinProbability>(["winprob", id], estimate);
      },
      onInningsSummary: (summary) => {
        // Keep one summary per innings; a newer one for the same innings replaces the old.
        queryClient.setQueryData<InningsSummary[]>(["innings-summary", id], (prev) => [
          summary,
          ...(prev ?? []).filter((item) => item.innings !== summary.innings),
        ]);
      },
    });

    client.connect();
    return () => client.close();
  }, [id, queryClient]);

  const balls = ballsQuery.data?.balls ?? [];
  const match = matchQuery.data?.match;

  if (matchQuery.isLoading) {
    return <EmptyState illustration="loading" title="Loading match…" description="Fetching the latest match data." />;
  }

  if (matchQuery.isError || !match) {
    return (
      <EmptyState
        illustration={illustrationForError(matchQuery.error)}
        title="Match could not be loaded"
        description="It may not exist, or the service may be unavailable."
      />
    );
  }

  const statusLabel =
    wsStatus === "connected"
      ? "Live"
      : wsStatus === "connecting" || wsStatus === "reconnecting"
      ? "Syncing"
      : "Offline";

  const signedIn = Boolean(user);
  // The backend numbers overs from 0 and locks an over once its first ball is bowled.
  // The next over that has not started yet is therefore ceil(legalBalls / 6).
  const nextOverIndex = Math.ceil(match.legalBalls / 6);

  function toggleSideView(view: SideView) {
    setSideView(sideView === view ? "none" : view);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded text-sm font-medium text-neutral-600 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Matches
        </Link>
        <Badge variant={wsStatus === "connected" ? "primary" : "default"} aria-live="polite">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              wsStatus === "connected" ? "bg-primary" : "bg-neutral-400"
            }`}
            aria-hidden="true"
          />
          {statusLabel}
        </Badge>
      </div>

      <div className="flex justify-end">
        <WicketAlertButton matchId={id} />
      </div>

      {wsStatus === "offline" && (
        <EmptyState
          compact
          illustration="offline"
          title="You're offline"
          description="Live updates will resume when your connection returns."
        />
      )}

      {/* Full-bleed Hero Scoreboard — Layered Glass + Subtle Ambient Light */}
      <section
        className="relative -mx-4 overflow-hidden border-y border-white/60 bg-black px-6 py-8 text-white sm:mx-0 sm:rounded-2xl sm:border"
        aria-label="Scoreboard" aria-live="polite"
      >
        {/* Soft ambient cricket-green light */}
        <div
          className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-primary/35 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-white/10 blur-3xl"
          aria-hidden="true"
        />

        {/* Layered glass surface */}
        <div className="relative rounded-xl border border-white/15 bg-white/[0.06] p-6 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-white/70">{match.title}</p>
            <div className="flex items-center gap-1.5 text-xs text-white/70">
              <TeamFlag team={match.battingTeam} size="sm" />
              <span>vs</span>
              <TeamFlag team={match.bowlingTeam} size="sm" />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium text-white/75">
                <TeamFlag team={match.battingTeam} size="md" />
                <span>{match.battingTeam}</span>
              </p>
              <p className="mt-1 tabular-nums text-5xl font-semibold tracking-tight leading-none sm:text-6xl">
                {match.totalRuns}
                <span className="text-white/50">/</span>
                {match.wickets}
              </p>
            </div>
            <div className="text-right">
              <p className="tabular-nums text-lg font-medium text-white">
                {match.overs} <span className="text-xs text-white/60">ov</span>
              </p>
              <p className="mt-1 tabular-nums text-xs font-medium text-primary-bright">
                CRR {match.runRate.toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Contextual Actions */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Button
          variant={sideView === "predictions" ? "default" : "outline"}
          size="sm"
          aria-pressed={sideView === "predictions"}
          onClick={() => toggleSideView("predictions")}
        >
          <Target className="h-3.5 w-3.5" aria-hidden="true" />
          Predict
        </Button>
        <Button
          variant={sideView === "chat" ? "default" : "outline"}
          size="sm"
          aria-pressed={sideView === "chat"}
          onClick={() => toggleSideView("chat")}
        >
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          Chat
        </Button>
        <Button
          variant={sideView === "ask" ? "default" : "outline"}
          size="sm"
          aria-pressed={sideView === "ask"}
          onClick={() => toggleSideView("ask")}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Ask
        </Button>
      </div>

      {sideView === "predictions" && (
        <PredictionPanel
          matchId={id}
          innings={match.currentInnings}
          overIndex={nextOverIndex}
          signedIn={signedIn}
        />
      )}
      {sideView === "chat" && <ChatPanel matchId={id} signedIn={signedIn} />}
      {sideView === "ask" && <AskPanel matchId={id} />}

      {sideView === "none" && (
        <>
          <section className="space-y-4">
            <InningsSummaryCard summaries={summaryQuery.data ?? []} />
            <WinProbabilityCard
              estimate={winProbQuery.data}
              isLoading={winProbQuery.isLoading}
              isError={winProbQuery.isError}
            />
            <MatchStats balls={balls} />
            <div className="space-y-2">
              <h2 className="text-sm font-medium text-neutral-600">Current over</h2>
              <CurrentOver balls={balls} />
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-medium text-neutral-600">Scorecard</h2>
            <ScorecardTable
              balls={balls}
              totalRuns={match.totalRuns}
              wickets={match.wickets}
              overs={match.overs}
            />
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-medium text-neutral-600">Commentary</h2>
            <CommentaryList balls={balls} />
          </section>
        </>
      )}
    </div>
  );
}
