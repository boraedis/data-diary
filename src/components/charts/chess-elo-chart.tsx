"use client";

import { useMemo } from "react";
import type * as d3 from "d3";
import { ChartCard } from "@/components/charts/chart-card";
import { ChartPage } from "@/components/charts/chart-page";
import { InteractiveLine, type InteractiveLinePoint } from "@/components/charts/interactive/interactive-line";
import { CHART_HEIGHT_CLASS, ResponsiveChart } from "@/components/charts/responsive-chart";
import { useChessSync } from "@/hooks/use-chess-sync";
import {
  buildRatingLines,
  CHESS_TIME_CLASSES,
  TIME_CLASS_LABELS,
  type ChessRatingDay,
  type ChessRatingLine,
} from "@/lib/chess/charts";
import { categoricalColor } from "@/lib/viz/color";
import { formatDate } from "@/lib/viz/format";
import { CHESS_ELO_INTERACTION_GUIDE } from "@/lib/viz/interaction-guides";
import { CHESS_ELO_METHODOLOGY } from "@/lib/viz/methodology";

const PEAK_RADIUS = 5;

/** Tick labels for counts and ratings: whole values only. */
export const wholeNumber = (v: d3.NumberValue) => (Number.isInteger(Number(v)) ? String(v) : "");
const timeClassColor = (timeClass: string) =>
  categoricalColor((CHESS_TIME_CLASSES as readonly string[]).indexOf(timeClass));

/** The Elo lines, shared by this chart's own page and the chess game's page
 * under Manage. */
export function ChessEloLines({ lines, width, height }: { lines: ChessRatingLine[]; width: number; height: number }) {
  const series = useMemo(
    () =>
      lines.map((line) => ({
        id: line.timeClass,
        label: TIME_CLASS_LABELS[line.timeClass],
        color: timeClassColor(line.timeClass),
        points: line.points.map(({ x, y }) => ({ x, y })),
        markers: (_: InteractiveLinePoint, i: number) => (line.points[i].isPeak ? PEAK_RADIUS : 0),
        tooltipLabel: (_: InteractiveLinePoint, i: number) =>
          `${TIME_CLASS_LABELS[line.timeClass]}${line.points[i].isPeak ? " (peak)" : ""}`,
      })),
    [lines]
  );
  return (
    <InteractiveLine
      series={series}
      width={width}
      height={height}
      zoom="brush"
      pointLabels={false}
      dateFormat="dayYear"
      yTickFormat={wholeNumber}
      ariaLabel="Chess.com rating over time, one line per time control. Use arrow keys to move between days."
    />
  );
}

export function ChessPeaks({ lines }: { lines: ChessRatingLine[] }) {
  return (
    <p className="text-xs text-muted-foreground">
      Peaks:{" "}
      {lines
        .map(({ timeClass, peak }) => `${TIME_CLASS_LABELS[timeClass]} ${peak.rating} (${formatDate(peak.date, "dayYear")})`)
        .join(" · ")}
    </p>
  );
}

export function ChessEloChart({ ratings, connected }: { ratings: ChessRatingDay[]; connected: boolean }) {
  // Brings in new games, as the other pages that show them do.
  useChessSync(connected);
  const lines = useMemo(() => buildRatingLines(ratings), [ratings]);
  return (
    <ChartPage
      title="Chess Elo"
      description="My chess.com rating over time, one line per time control."
      info={{
        interactionGuide: CHESS_ELO_INTERACTION_GUIDE,
        methodology: CHESS_ELO_METHODOLOGY,
        // From the data, not a constant: chess.com's history sets it.
        trackingSpan: ratings.length > 0 ? { start: ratings[0].date } : undefined,
      }}
      filters={null}
    >
      <ChartCard empty={lines.length === 0}>
        <div className="flex flex-col gap-3">
          <ChessPeaks lines={lines} />
          <ResponsiveChart className={CHART_HEIGHT_CLASS} fillViewport>
            {({ width, height }) => <ChessEloLines lines={lines} width={width} height={height} />}
          </ResponsiveChart>
        </div>
      </ChartCard>
    </ChartPage>
  );
}
