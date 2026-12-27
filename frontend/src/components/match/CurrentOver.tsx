import type { Ball } from "../../types";

interface CurrentOverProps {
  balls: Ball[];
}

export function CurrentOver({ balls }: CurrentOverProps) {
  const recent = [...balls].reverse().slice(0, 6);

  if (recent.length === 0) {
    return <p className="text-sm text-neutral-500">Waiting for the first delivery…</p>;
  }

  return (
    <div className="flex flex-wrap gap-2" aria-label="Recent deliveries">
      {recent.map((ball) => {
        const label = ball.isWicket
          ? "W"
          : ball.extraType === "WIDE"
          ? "Wd"
          : ball.extraType === "NO_BALL"
          ? "Nb"
          : String(ball.batterRuns + ball.extras);

        const tone = ball.isWicket
          ? "border-red-200 bg-red-50 text-red-700"
          : ball.batterRuns >= 4
          ? "border-primary bg-primary text-canvas"
          : "border-line bg-card text-ink";

        return (
          <span
            key={ball.seq}
            className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-2 tabular-nums text-xs font-semibold ${tone}`}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}
