import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";

const CHART_HEIGHT = 180;

interface WinProbabilityChartProps {
  // Batting side's win chance after each delivery, oldest first.
  battingPercents: number[];
  battingTeam: string;
  bowlingTeam: string;
}

// Builds the three rows uPlot expects: x positions, batting %, bowling %.
function buildChartData(battingPercents: number[]): uPlot.AlignedData {
  const xPositions = battingPercents.map((_value, index) => index);
  const bowlingPercents = battingPercents.map((value) => 100 - value);
  return [xPositions, battingPercents, bowlingPercents];
}

// Text shown above the chart for the delivery under the mouse or finger.
function describePoint(plot: uPlot, battingTeam: string, bowlingTeam: string): string {
  const index = plot.cursor.idx;
  const battingValues = plot.data[1];
  if (index === null || index === undefined || battingValues[index] === undefined) {
    return "Move over the chart to see each delivery.";
  }
  const battingPercent = battingValues[index] as number;
  const bowlingPercent = 100 - battingPercent;
  return `Delivery ${index + 1}: ${battingTeam} ${battingPercent.toFixed(1)}% · ${bowlingTeam} ${bowlingPercent.toFixed(1)}%`;
}

export function WinProbabilityChart({ battingPercents, battingTeam, bowlingTeam }: WinProbabilityChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLParagraphElement>(null);
  const plotRef = useRef<uPlot | null>(null);

  // Create the chart once, and destroy it when the component is removed.
  // The data is kept up to date by the second effect below.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const plot = new uPlot(
      {
        width: container.clientWidth,
        height: CHART_HEIGHT,
        legend: { show: false },
        cursor: { drag: { x: false, y: false } },
        scales: { y: { range: [0, 100] } },
        axes: [
          { show: false },
          {
            size: 40,
            stroke: "#737373",
            grid: { stroke: "#e5e5e5", width: 1 },
            ticks: { show: false },
            values: (_self, ticks) => ticks.map((tick) => `${tick}%`),
          },
        ],
        series: [
          {},
          { label: battingTeam, stroke: "#16834a", width: 2, points: { show: false } },
          { label: bowlingTeam, stroke: "#737373", width: 1.5, dash: [4, 4], points: { show: false } },
        ],
        // Update the readout text directly, so hovering does not re-render React.
        hooks: {
          setCursor: [
            (self) => {
              if (tooltipRef.current) {
                tooltipRef.current.textContent = describePoint(self, battingTeam, bowlingTeam);
              }
            },
          ],
        },
      },
      buildChartData(battingPercents),
      container
    );
    plotRef.current = plot;

    // Resize the chart when its box changes width (for example, on rotation).
    const resizeObserver = new ResizeObserver(() => {
      plot.setSize({ width: container.clientWidth, height: CHART_HEIGHT });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
    // Team names rarely change, so the chart is built only once per match.
  }, [battingTeam, bowlingTeam]);

  // New deliveries update the existing chart. The chart is not rebuilt.
  useEffect(() => {
    plotRef.current?.setData(buildChartData(battingPercents));
  }, [battingPercents]);

  return (
    <div className="space-y-2">
      <p ref={tooltipRef} className="min-h-4 text-xs tabular-nums text-ink" aria-live="off">
        Move over the chart to see each delivery.
      </p>
      <div ref={containerRef} className="w-full" aria-hidden="true" />
      {/* A plain key: solid line for the batting side, dashed for the bowling side. */}
      <p className="flex flex-wrap gap-x-4 text-xs text-muted-text">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-primary" aria-hidden="true" />
          {battingTeam} (batting)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-muted-text" aria-hidden="true" />
          {bowlingTeam} (bowling)
        </span>
      </p>
    </div>
  );
}
