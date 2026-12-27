import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, apiRequest } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { EmptyState, illustrationForError } from "../components/state/EmptyState";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";

interface AdminStatus {
  api: "ok";
  database: "ok" | "error";
  websocket: { clients: number | null };
  simulator: { running: boolean | null; matchId: string };
  ai: Array<{
    feature: string;
    requests: number;
    success: number;
    failed: number;
    timeout: number;
    cacheHits: number;
    avgLatencyMs: number | null;
  }>;
  demoMatch: {
    battingTeam: string;
    score: string;
    overs: string;
    oversLimit: number;
    currentInnings: number;
    lastSeq: number;
  } | null;
  recentBalls: Array<{
    seq: number;
    over: string;
    batter: string;
    bowler: string;
    runs: number;
    isWicket: boolean;
    commentary: string | null;
  }>;
}

interface SimulateResponse {
  status: "ok";
  event: { seq: number };
}

function StatusDot({ ok, label }: { ok: boolean | null; label: string }) {
  const text = ok === null ? "Unknown" : ok ? "OK" : "Down";
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-0">
      <span className="text-sm text-ink">{label}</span>
      <Badge variant={ok ? "primary" : "default"}>{text}</Badge>
    </div>
  );
}

export function AdminPage() {
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === "ADMIN";
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);

  // The backend enforces the role on every request. This check only decides what to show.
  const statusQuery = useQuery({
    queryKey: ["admin", "status"],
    queryFn: () => apiRequest<AdminStatus>("/api/admin/status"),
    enabled: isAdmin,
    refetchInterval: 5000,
    retry: false,
  });

  const simulateMutation = useMutation({
    mutationFn: () =>
      apiRequest<SimulateResponse>("/api/matches/demo/simulate", { method: "POST" }),
    onSuccess: (data) => {
      toast.success(`Ball ${data.event.seq} simulated.`);
      void queryClient.invalidateQueries({ queryKey: ["admin", "status"] });
      void queryClient.invalidateQueries({ queryKey: ["match"] });
      void queryClient.invalidateQueries({ queryKey: ["balls"] });
    },
    onError: (error) => {
      const message =
        error instanceof ApiError && error.status === 429
          ? "A ball is already being simulated. Try again in a moment."
          : error instanceof ApiError
            ? error.message
            : "The ball could not be simulated.";
      toast.error(message);
    },
    onSettled: () => setConfirmOpen(false),
  });

  if (!isAdmin) {
    return user ? (
      <EmptyState illustration="error-403" title="Admins only" description="This page is for admin accounts." />
    ) : (
      <EmptyState illustration="error-401" title="Sign in to continue" description="This page is for admin accounts.">
        <Link className="text-sm font-medium text-primary underline" to="/profile">Sign in</Link>
      </EmptyState>
    );
  }

  const status = statusQuery.data;

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold text-ink">Admin dashboard</h1>

      <section className="space-y-3 rounded-lg border border-line bg-card p-4" aria-labelledby="control-heading">
        <h2 id="control-heading" className="text-base font-semibold text-ink">Match control</h2>
        {statusQuery.isError && (
          <EmptyState
            compact
            illustration={illustrationForError(statusQuery.error)}
            title="Could not load the match status"
            description={statusQuery.error instanceof ApiError ? statusQuery.error.message : "Please try again."}
          />
        )}
        {status?.demoMatch ? (
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            <div><dt className="text-muted-text">Batting</dt><dd className="font-medium text-ink">{status.demoMatch.battingTeam}</dd></div>
            <div><dt className="text-muted-text">Score</dt><dd className="font-medium text-ink">{status.demoMatch.score}</dd></div>
            <div><dt className="text-muted-text">Overs</dt><dd className="font-medium text-ink">{status.demoMatch.overs} / {status.demoMatch.oversLimit}</dd></div>
            <div><dt className="text-muted-text">Innings</dt><dd className="font-medium text-ink">{status.demoMatch.currentInnings}</dd></div>
          </dl>
        ) : (
          !statusQuery.isError && <p className="text-sm text-muted-text">Loading match…</p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-text">
            Automatic simulator: {status?.simulator.running ? "running (one ball every 3 seconds)" : status ? "stopped" : "…"}
          </p>
          <Button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={simulateMutation.isPending || !status}
          >
            {simulateMutation.isPending ? "Simulating…" : "Simulate next ball"}
          </Button>
        </div>
      </section>

      <section className="space-y-2 rounded-lg border border-line bg-card p-4" aria-labelledby="health-heading">
        <h2 id="health-heading" className="text-base font-semibold text-ink">System health</h2>
        <StatusDot ok={status ? status.api === "ok" : null} label="API" />
        <StatusDot ok={status ? status.database === "ok" : null} label="Database" />
        <StatusDot ok={status ? status.websocket.clients !== null : null} label={`WebSocket (${status?.websocket.clients ?? 0} connected)`} />
        <StatusDot ok={status ? status.simulator.running : null} label="Simulator" />
      </section>

      <section className="space-y-2 rounded-lg border border-line bg-card p-4" aria-labelledby="events-heading">
        <h2 id="events-heading" className="text-base font-semibold text-ink">Recent match events</h2>
        {status && status.recentBalls.length === 0 && <p className="text-sm text-muted-text">No deliveries recorded yet.</p>}
        <ul className="divide-y divide-line">
          {status?.recentBalls.map((ball) => (
            <li key={ball.seq} className="py-2 text-sm">
              <span className="font-medium text-ink">#{ball.seq} · {ball.over}</span>{" "}
              <span className="text-ink">{ball.batter} off {ball.bowler}: {ball.isWicket ? "WICKET" : `${ball.runs} run${ball.runs === 1 ? "" : "s"}`}</span>
              {ball.commentary && <p className="text-muted-text">{ball.commentary}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-lg border border-line bg-card p-4" aria-labelledby="ai-heading">
        <h2 id="ai-heading" className="text-base font-semibold text-ink">AI monitoring</h2>
        <p className="text-xs text-muted-text">Since the server last restarted. Token counts and cost are not recorded.</p>
        {statusQuery.data?.ai.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-text">
                <tr>
                  <th className="py-1 pr-3 font-medium">Feature</th>
                  <th className="py-1 pr-3 font-medium">Requests</th>
                  <th className="py-1 pr-3 font-medium">OK</th>
                  <th className="py-1 pr-3 font-medium">Failed</th>
                  <th className="py-1 pr-3 font-medium">Timeout</th>
                  <th className="py-1 pr-3 font-medium">Cache hits</th>
                  <th className="py-1 font-medium">Avg ms</th>
                </tr>
              </thead>
              <tbody>
                {statusQuery.data.ai.map((row) => (
                  <tr key={row.feature} className="border-t border-line">
                    <td className="py-1 pr-3">{row.feature}</td>
                    <td className="py-1 pr-3">{row.requests}</td>
                    <td className="py-1 pr-3">{row.success}</td>
                    <td className="py-1 pr-3">{row.failed}</td>
                    <td className="py-1 pr-3">{row.timeout}</td>
                    <td className="py-1 pr-3">{row.cacheHits}</td>
                    <td className="py-1">{row.avgLatencyMs ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-text">No AI calls yet since the last restart.</p>
        )}
      </section>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Simulate the next ball?</DialogTitle>
            <DialogDescription>
              This adds one ball to the demo match now, on top of the automatic simulator. Viewers see it immediately.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => simulateMutation.mutate()} disabled={simulateMutation.isPending}>
              Simulate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
