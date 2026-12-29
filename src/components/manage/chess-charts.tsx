"use client";

import { useMemo, useState } from "react";
import type * as d3 from "d3";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GroupByPicker, type GroupByOption } from "@/components/charts/interactive/group-by-picker";
import { InteractiveArea, type InteractiveAreaMode } from "@/components/charts/interactive/interactive-area";
import { InteractiveCalendar } from "@/components/charts/interactive/interactive-calendar";
import { InteractiveLine, type InteractiveLinePoint } from "@/components/charts/interactive/interactive-line";
import { PeriodPicker } from "@/components/charts/interactive/period-picker";
import { TimeRangePicker } from "@/components/charts/interactive/time-range-picker";
import { ResponsiveChart } from "@/components/charts/responsive-chart";
import {
  buildCalendarDays,
  buildRatingLines,
  buildResultPoints,
  CHESS_TIME_CLASSES,
  filterResults,
  TIME_CLASS_LABELS,
  type ChessCalendarMeasure,
  type ChessChartData,
  type ChessRatingDay,
  type ChessResultDay,
  type ChessTimeClassFilter,
} from "@/lib/chess/charts";
import { parseDate, toDateString } from "@/lib/date";
import type { Period } from "@/lib/viz/bin";
import { AREA_TAIL_COLOR, categoricalColor } from "@/lib/viz/color";
import { formatDate } from "@/lib/viz/format";

// The chess.com charts on the chess game's page (#714): Elo, a calendar and
// results over time. They sit here rather than under /charts because chess
// deliberately has no section of its own (epic #712).
//
// Every chart is chess.com games only. Total time on chess is the page's
// own "Over time" chart, which counts logged sessions and so includes
// in-person games.

const LINE_HEIGHT = 300;
const AREA_HEIGHT = 260;
const PEAK_RADIUS = 5;
/** Years the calendar opens on. It draws one block per year, so a long
 * history would otherwise bury everything below it. */
const RECENT_YEARS = 2;

const wholeNumber = (v: d3.NumberValue) => (Number.isInteger(Number(v)) ? String(v) : "");
const gamesLabel = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;
const percentLabel = (n: number) => `${Math.round(n)}%`;
const timeClassColor = (timeClass: string) =>
  categoricalColor((CHESS_TIME_CLASSES as readonly string[]).indexOf(timeClass));

function ChartSection({ title, filters, children }: { title: string; filters?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card size="sm">
      <CardHeader>
        <div className="flex flex-col gap-3">
          <CardTitle>{title}</CardTitle>
          {filters ? <div className="flex flex-wrap items-end gap-x-4 gap-y-2">{filters}</div> : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function RatingChart({ ratings }: { ratings: ChessRatingDay[] }) {
  const lines = useMemo(() => buildRatingLines(ratings), [ratings]);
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
  if (lines.length === 0) return null;
  return (
    <ChartSection title="Elo over time">
      <ResponsiveChart height={LINE_HEIGHT} minWidth={240}>
        {({ width, height }) => (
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
        )}
      </ResponsiveChart>
      <p className="text-xs text-muted-foreground">
        Peaks:{" "}
        {lines
          .map(({ timeClass, peak }) => `${TIME_CLASS_LABELS[timeClass]} ${peak.rating} (${formatDate(peak.date, "dayYear")})`)
          .join(" · ")}
      </p>
    </ChartSection>
  );
}

const MEASURE_OPTIONS: GroupByOption<ChessCalendarMeasure>[] = [
  { id: "games", label: "Games" },
  { id: "winRate", label: "Win rate" },
];

function GamesCalendar({
  results,
  timeClassOptions,
}: {
  results: ChessResultDay[];
  timeClassOptions: GroupByOption<ChessTimeClassFilter>[];
}) {
  const [measure, setMeasure] = useState<ChessCalendarMeasure>("games");
  const [timeClass, setTimeClass] = useState<ChessTimeClassFilter>("all");
  const [allYears, setAllYears] = useState(false);

  const days = useMemo(() => buildCalendarDays(filterResults(results, timeClass), measure), [results, timeClass, measure]);
  const years = useMemo(() => [...new Set(days.map((d) => d.date.slice(0, 4)))].sort().reverse(), [days]);
  const points = useMemo(
    () => (allYears ? days : days.filter((d) => years.slice(0, RECENT_YEARS).includes(d.date.slice(0, 4)))),
    [days, years, allYears]
  );

  return (
    <ChartSection
      title="Games calendar"
      filters={
        <>
          <GroupByPicker value={measure} onChange={setMeasure} options={MEASURE_OPTIONS} label="Measure" />
          <GroupByPicker value={timeClass} onChange={setTimeClass} options={timeClassOptions} label="Time control" />
        </>
      }
    >
      <ResponsiveChart minWidth={240} className="min-h-[160px]">
        {({ width }) => (
          <InteractiveCalendar
            points={points}
            width={width}
            // Bare numbers: the colour key repeats this on every tick.
            formatValue={measure === "games" ? String : percentLabel}
            valueLabel={measure === "games" ? "games" : "won"}
            legendPlacement="inline"
            // Above and below even are different news, not just more or less.
            divergingMidpoint={measure === "winRate" ? 50 : undefined}
            ariaLabel="Calendar of chess.com games. Hover a day to see its value."
          />
        )}
      </ResponsiveChart>
      {years.length > RECENT_YEARS ? (
        <Button type="button" variant="outline" size="xs" className="self-start" onClick={() => setAllYears((v) => !v)}>
          {allYears ? "Show recent years" : `Show all ${years.length} years`}
        </Button>
      ) : null}
    </ChartSection>
  );
}

// Orange against blue, not green against red, which are hard to tell apart
// with the commonest color blindness. Winning is the warm end, matching the
// calendar's win-rate scale.
const RESULT_CATEGORIES = [
  { id: "win", label: "Won", color: categoricalColor(0) },
  { id: "draw", label: "Drew", color: AREA_TAIL_COLOR },
  { id: "loss", label: "Lost", color: categoricalColor(4) },
];
const RESULT_PERIODS: Period[] = ["week", "month"];
const VIEW_OPTIONS: GroupByOption<InteractiveAreaMode>[] = [
  { id: "stacked", label: "Games" },
  { id: "proportional", label: "% share" },
];

function ResultsChart({
  results,
  timeClassOptions,
}: {
  results: ChessResultDay[];
  timeClassOptions: GroupByOption<ChessTimeClassFilter>[];
}) {
  const [period, setPeriod] = useState<Period>("month");
  const [mode, setMode] = useState<InteractiveAreaMode>("stacked");
  const [timeClass, setTimeClass] = useState<ChessTimeClassFilter>("all");
  const [range, setRange] = useState<[Date, Date] | null>(null);
  const domain = useMemo<[Date, Date]>(
    () => [parseDate(results[0].date), parseDate(results[results.length - 1].date)],
    [results]
  );
  const points = useMemo(() => {
    const [from, to] = range ? range.map(toDateString) : ["", "9999"];
    const shown = filterResults(results, timeClass).filter((r) => r.date >= from && r.date <= to);
    return buildResultPoints(shown, period);
  }, [results, timeClass, period, range]);
  const titleFormat = useMemo(
    () => (x: Date) =>
      period === "week" ? `Week of ${formatDate(toDateString(x), "dayYear")}` : formatDate(toDateString(x), "monthYear"),
    [period]
  );

  return (
    <ChartSection
      title="Results over time"
      filters={
        <>
          <PeriodPicker value={period} onChange={setPeriod} periods={RESULT_PERIODS} label="Per" />
          <GroupByPicker value={mode} onChange={setMode} options={VIEW_OPTIONS} label="View" />
          <GroupByPicker value={timeClass} onChange={setTimeClass} options={timeClassOptions} label="Time control" />
          <TimeRangePicker domain={domain} value={range} onChange={setRange} />
        </>
      }
    >
      {points.length < 2 ? (
        <p className="text-sm text-muted-foreground">Needs games in at least two {period}s to chart.</p>
      ) : (
        <ResponsiveChart height={AREA_HEIGHT} minWidth={240}>
          {({ width, height }) => (
            <InteractiveArea
              categories={RESULT_CATEGORIES}
              points={points}
              width={width}
              height={height}
              mode={mode}
              valueFormat={gamesLabel}
              yTickFormat={mode === "stacked" ? wholeNumber : undefined}
              titleFormat={titleFormat}
              ariaLabel={`Chess.com games won, drawn and lost per ${period}. Hover or focus a band and use arrow keys to inspect it.`}
            />
          )}
        </ResponsiveChart>
      )}
    </ChartSection>
  );
}

export function ChessCharts({ data }: { data: ChessChartData }) {
  // Only time controls actually played, so no option leads to an empty chart.
  const timeClassOptions = useMemo<GroupByOption<ChessTimeClassFilter>[]>(() => {
    const played = CHESS_TIME_CLASSES.filter((t) => data.results.some((r) => r.timeClass === t));
    return played.length < 2
      ? []
      : [{ id: "all", label: "All" }, ...played.map((t) => ({ id: t, label: TIME_CLASS_LABELS[t] }))];
  }, [data.results]);

  return (
    <>
      <RatingChart ratings={data.ratings} />
      <GamesCalendar results={data.results} timeClassOptions={timeClassOptions} />
      <ResultsChart results={data.results} timeClassOptions={timeClassOptions} />
    </>
  );
}
