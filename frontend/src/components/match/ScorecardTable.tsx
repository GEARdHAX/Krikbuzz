import { useMemo } from "react";
import type { Ball } from "../../types";

interface ScorecardTableProps {
  balls: Ball[];
  totalRuns: number;
  wickets: number;
  overs: string;
}

export function ScorecardTable({ balls, totalRuns, wickets, overs }: ScorecardTableProps) {
  const { batters, bowlers, extras } = useMemo(() => {
    const batterMap = new Map<
      string,
      { runs: number; balls: number; fours: number; sixes: number }
    >();
    const bowlerMap = new Map<
      string,
      { legalBalls: number; runs: number; wickets: number }
    >();
    let totalExtras = 0;

    for (const ball of balls) {
      totalExtras += ball.extras;

      const b = batterMap.get(ball.batter) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
      b.runs += ball.batterRuns;
      if (ball.isLegal) b.balls += 1;
      if (ball.batterRuns === 4) b.fours += 1;
      if (ball.batterRuns === 6) b.sixes += 1;
      batterMap.set(ball.batter, b);

      const bo = bowlerMap.get(ball.bowler) ?? { legalBalls: 0, runs: 0, wickets: 0 };
      if (ball.isLegal) bo.legalBalls += 1;
      bo.runs += ball.batterRuns + ball.extras;
      if (ball.isWicket) bo.wickets += 1;
      bowlerMap.set(ball.bowler, bo);
    }

    return {
      batters: Array.from(batterMap.entries()),
      bowlers: Array.from(bowlerMap.entries()),
      extras: totalExtras,
    };
  }, [balls]);

  return (
    <div className="space-y-4">
      <section tabIndex={0} aria-label="Batting scorecard" className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full min-w-[360px] text-left text-sm">
          <thead className="border-b border-line bg-muted text-xs font-medium text-neutral-600">
            <tr>
              <th className="px-3 py-2">Batter</th>
              <th className="px-2 py-2 text-right">R</th>
              <th className="px-2 py-2 text-right">B</th>
              <th className="px-2 py-2 text-right">4s</th>
              <th className="px-2 py-2 text-right">6s</th>
              <th className="px-3 py-2 text-right">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {batters.map(([name, s]) => {
              const sr = s.balls > 0 ? ((s.runs / s.balls) * 100).toFixed(1) : "0.0";
              return (
                <tr key={name}>
                  <td className="px-3 py-2 font-medium text-ink">{name}</td>
                  <td className="px-2 py-2 text-right tabular-nums font-medium">{s.runs}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-neutral-600">{s.balls}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-neutral-600">{s.fours}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-neutral-600">{s.sixes}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{sr}</td>
                </tr>
              );
            })}
            {batters.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-center text-neutral-500">
                  No batting data recorded yet.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="border-t border-line bg-muted text-xs text-neutral-700">
            <tr>
              <td className="px-3 py-2 font-medium">Extras</td>
              <td colSpan={5} className="px-3 py-2 text-right tabular-nums">
                {extras}
              </td>
            </tr>
            <tr>
              <td className="px-3 py-2 font-semibold text-ink">Total</td>
              <td colSpan={5} className="px-3 py-2 text-right tabular-nums font-semibold text-ink">
                {totalRuns}/{wickets} ({overs} ov)
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section tabIndex={0} aria-label="Bowling scorecard" className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full min-w-[320px] text-left text-sm">
          <thead className="border-b border-line bg-muted text-xs font-medium text-neutral-600">
            <tr>
              <th className="px-3 py-2">Bowler</th>
              <th className="px-2 py-2 text-right">O</th>
              <th className="px-2 py-2 text-right">R</th>
              <th className="px-2 py-2 text-right">W</th>
              <th className="px-3 py-2 text-right">Econ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {bowlers.map(([name, s]) => {
              const oversText = `${Math.floor(s.legalBalls / 6)}.${s.legalBalls % 6}`;
              const econ = s.legalBalls > 0 ? (s.runs / (s.legalBalls / 6)).toFixed(2) : "0.00";
              return (
                <tr key={name}>
                  <td className="px-3 py-2 font-medium text-ink">{name}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-neutral-600">{oversText}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-neutral-600">{s.runs}</td>
                  <td className="px-2 py-2 text-right tabular-nums font-medium">{s.wickets}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{econ}</td>
                </tr>
              );
            })}
            {bowlers.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-center text-neutral-500">
                  No bowling data recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
