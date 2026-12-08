"use client";

import { useMemo, useState } from "react";
import { DailyExplorer } from "@/components/charts/daily-explorer";
import {
  CompositionExplorer,
  rankCategories,
  type CompositionRow,
} from "@/components/charts/composition-explorer";
import { SplitHistExplorer } from "@/components/charts/split-hist-explorer";
import { TrendExplorer } from "@/components/charts/trend-explorer";
import { GroupByPicker, type GroupByOption } from "@/components/charts/interactive/group-by-picker";
import type { ReferenceLine } from "@/components/charts/interactive/reference-lines";
import { categoricalColor } from "@/lib/viz/color";
import { formatDuration } from "@/lib/viz/format";
import type { SleepNight } from "@/lib/charts";
import { daySplitSide, type DaySplit } from "@/lib/day-split";
import { SLEEP_LOCATION_METHODOLOGY, SLEEP_METHODOLOGY, SLEEP_TIMES_METHODOLOGY } from "@/lib/viz/methodology";
import { bedtimeTrendValue, formatTrendClock, wakeTrendValue } from "@/lib/viz/sleep-hours";
import { SLEEP_LOCATION_TRACKING_SPAN, SLEEP_TRACKING_SPAN } from "@/lib/viz/tracking-span";

// See coffee-charts.tsx for why this thin client layer exists: the
// explorers take formatter functions, which a server-component page can't
// pass across the boundary.

const SLEEP_COLOR = categoricalColor(4);
// Only used as the second line in "Both" mode (see SLEEP_METRIC_OPTIONS
// below) — a distinct slot from SLEEP_COLOR so the two lines read as
// separate series, not a color reused across itself.
const NAP_COLOR = categoricalColor(1);
const asHours = (minutes: number) => minutes / 60;
const formatHours = (hours: number) => formatDuration(hours);

/** The commonly-cited adult 8 hours, as a dotted target on both the trend
 * and nightly charts (#444) — the first reuse of the reference-line prop
 * outside the Work charts it was built for. Module-level so its identity
 * is stable (it's a `useD3` dependency inside the primitives). */
const SLEEP_TARGET: readonly ReferenceLine[] = [{ value: 8, label: "8h" }];

/** Whether to plot sleep alone, sleep with naps folded in, or both lines at
 * once. Shared between Sleep Trend and Sleep Daily so the picker (and its
 * behavior) reads the same on both pages. */
type SleepMetric = "sleep" | "sleepPlusNaps" | "both";

const SLEEP_METRIC_OPTIONS: GroupByOption<SleepMetric>[] = [
  { id: "sleep", label: "Sleep" },
  { id: "sleepPlusNaps", label: "Sleep + Naps" },
  { id: "both", label: "Both" },
];

/** Picks the metric state down to what the data can actually support — the
 * "Sleep + Naps"/"Both" options are pointless (and misleading, implying a
 * distinction that doesn't exist) on a history with no naps recorded. */
function useSleepMetric(data: SleepNight[]) {
  const hasNaps = useMemo(() => data.some((n) => (n.napMinutes ?? 0) > 0), [data]);
  const [metric, setMetric] = useState<SleepMetric>("sleep");
  return { hasNaps, metric: hasNaps ? metric : "sleep", setMetric } as const;
}

const sleepHours = (night: SleepNight) => asHours(night.durationMinutes);
const sleepPlusNapsHours = (night: SleepNight) => asHours(night.durationMinutes + (night.napMinutes ?? 0));

export function SleepTrendChart({
  data,
  backHref,
  backLabel,
}: {
  data: SleepNight[];
  backHref?: string;
  backLabel?: string;
}) {
  const { hasNaps, metric, setMetric } = useSleepMetric(data);

  return (
    <TrendExplorer
      data={data}
      title="Sleep Trend"
      description="Trend in sleep duration over time, aggregated by period. Marker size shows how many nights fed each point; the band shows ±1 standard deviation around it."
      methodology={SLEEP_METHODOLOGY}
      trackingSpan={SLEEP_TRACKING_SPAN}
      seriesId="sleep"
      label={metric === "sleepPlusNaps" ? "Sleep + Naps" : "Sleep"}
      color={SLEEP_COLOR}
      getValue={metric === "sleepPlusNaps" ? sleepPlusNapsHours : sleepHours}
      extraSeries={
        metric === "both"
          ? [{ id: "sleepPlusNaps", label: "Sleep + Naps", color: NAP_COLOR, getValue: sleepPlusNapsHours }]
          : undefined
      }
      aggregate="mean"
      valueFormat={formatHours}
      tooltipLabel={(nights) => `${nights.length} night${nights.length === 1 ? "" : "s"}`}
      referenceLines={SLEEP_TARGET}
      extraFilters={
        hasNaps ? (
          <GroupByPicker value={metric} onChange={setMetric} options={SLEEP_METRIC_OPTIONS} label="Measure" />
        ) : undefined
      }
      ariaLabel="Average time asleep per night over time. Use arrow keys to inspect individual buckets, or hover a point."
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}

// --- Sleep Times Trend ---------------------------------------------------------

// Two slots of their own rather than SLEEP_COLOR/NAP_COLOR: these lines
// are clock times, not durations, so they shouldn't read as the same
// series as Sleep Trend's.
const BEDTIME_COLOR = categoricalColor(0);
const WAKE_COLOR = categoricalColor(2);

/** Which nights feed the averages. A pre-filter on the data rather than
 * a split into four lines: two lines (bedtime, wake) per side would be
 * four series, and comparing work against non-work is a toggle away. */
type SleepTimesDays = "all" | "work" | "off";

const SLEEP_TIMES_DAYS_OPTIONS: GroupByOption<SleepTimesDays>[] = [
  { id: "all", label: "All" },
  { id: "work", label: "Work days" },
  { id: "off", label: "Non-work days" },
];

const SLEEP_TIMES_DESCRIPTIONS: Record<SleepTimesDays, string> = {
  all: "Average time I fell asleep and woke up, by period. Marker size shows how many nights fed each point; hide one line in the legend to see the other's ±1 standard deviation band.",
  work: "Average bedtime and wake time on nights before a work day.",
  off: "Average bedtime and wake time on nights before any other kind of day — days off, vacation, travel, and so on.",
};

/**
 * Sleep Hours' averaged twin: mean bedtime and mean wake time per period,
 * on TrendExplorer so it gets every control Sleep Trend has (bucket size,
 * seasonal folds, range, drag-to-select). Values are negated hours past
 * noon — see `bedtimeTrendValue` for why that sign and origin.
 */
export function SleepTimesTrendChart({ data }: { data: SleepNight[] }) {
  const [days, setDays] = useState<SleepTimesDays>("all");

  // A night belongs to the day it leads into (#471), so "work days" is the
  // night before work. Nights with no day type (before 2020) can't be
  // placed on either side and drop out of both filters, same rule as the
  // Sleep Histogram's work split.
  const nights = useMemo(
    () => (days === "all" ? data : data.filter((n) => daySplitSide(n, "work") === days)),
    [data, days],
  );

  return (
    <TrendExplorer
      data={nights}
      title="Sleep Times Trend"
      description={SLEEP_TIMES_DESCRIPTIONS[days]}
      methodology={SLEEP_TIMES_METHODOLOGY}
      trackingSpan={SLEEP_TRACKING_SPAN}
      // The id/label pair is TrendExplorer's recompute key, and filtering
      // already changes `data` (and so its buckets) — no need to fold
      // `days` into it.
      seriesId="bedtime"
      label="Fell asleep"
      color={BEDTIME_COLOR}
      getValue={bedtimeTrendValue}
      extraSeries={[{ id: "wake", label: "Woke up", color: WAKE_COLOR, getValue: wakeTrendValue }]}
      aggregate="mean"
      valueFormat={formatTrendClock}
      yTickFormat={(v) => formatTrendClock(Number(v))}
      tooltipLabel={(n) => `${n.length} night${n.length === 1 ? "" : "s"}`}
      extraFilters={
        <GroupByPicker value={days} onChange={setDays} options={SLEEP_TIMES_DAYS_OPTIONS} label="Days" />
      }
      ariaLabel="Average bedtime and wake time over time, with later times lower on the axis. Use arrow keys to inspect individual buckets, or hover a point."
    />
  );
}

export function SleepDailyChart({ data }: { data: SleepNight[] }) {
  const { hasNaps, metric, setMetric } = useSleepMetric(data);

  const series = useMemo(() => {
    const sleepSeries = { id: "sleep", label: "Sleep", color: SLEEP_COLOR, data: data.map((n) => ({ date: n.date, value: sleepHours(n) })) };
    const sleepPlusNapsSeries = {
      id: "sleepPlusNaps",
      label: "Sleep + Naps",
      color: metric === "both" ? NAP_COLOR : SLEEP_COLOR,
      data: data.map((n) => ({ date: n.date, value: sleepPlusNapsHours(n) })),
    };
    if (metric === "sleep") return [sleepSeries];
    if (metric === "sleepPlusNaps") return [sleepPlusNapsSeries];
    return [sleepSeries, sleepPlusNapsSeries];
  }, [data, metric]);

  return (
    <DailyExplorer
      series={series}
      title="Nightly Sleep"
      description="A night-by-night look at sleep duration. Scroll or drag to zoom, and use the strip below to move through the range."
      methodology={SLEEP_METHODOLOGY}
      trackingSpan={SLEEP_TRACKING_SPAN}
      valueFormat={formatHours}
      referenceLines={SLEEP_TARGET}
      extraFilters={
        hasNaps ? (
          <GroupByPicker value={metric} onChange={setMetric} options={SLEEP_METRIC_OPTIONS} label="Measure" />
        ) : undefined
      }
      ariaLabel="Time asleep each night. Scroll or pinch to zoom, drag to pan, hover a night for its exact duration."
    />
  );
}

// --- Sleep Histogram ----------------------------------------------------------

/** Quarter-hour buckets: fine enough to show the shape (the pile-up just
 * under 8h), coarse enough that a decade of nights doesn't turn every bar
 * into a spike of one or two. */
const SLEEP_HIST_STEP = 0.25;
/** Matches getSleepNightsData's own >20h bad-data guard. */
const SLEEP_HIST_BOUNDS: [number, number] = [0, 20];

const SLEEP_HIST_DESCRIPTIONS: Record<DaySplit, string> = {
  none: "The distribution of nightly sleep across every night logged.",
  work: "Sleep on the nights before a work day against the nights before any other kind of day.",
  weekend: "Sleep on the nights before a weekday against the nights before a weekend day (Friday and Saturday nights).",
};

/** A night belongs to the day it leads into (see `SleepNight.dayType`), so
 * the split's sides read as "before" that kind of day. */
const beforeDay = (label: string) => `Before ${label.toLowerCase()}`;
const formatSleepRange = (x0: number, x1: number) => `${formatHours(x0)}–${formatHours(x1)}`;
const countNights = (n: number) => `night${n === 1 ? "" : "s"}`;

export function SleepHistChart({ data }: { data: SleepNight[] }) {
  const nights = useMemo(
    () => data.map((n) => ({ date: n.date, dayType: n.dayType, value: sleepHours(n) })),
    [data],
  );

  return (
    <SplitHistExplorer
      data={nights}
      title="Sleep Histogram"
      descriptions={SLEEP_HIST_DESCRIPTIONS}
      methodology={SLEEP_METHODOLOGY}
      trackingSpan={SLEEP_TRACKING_SPAN}
      color={SLEEP_COLOR}
      step={SLEEP_HIST_STEP}
      bounds={SLEEP_HIST_BOUNDS}
      sideLabel={beforeDay}
      formatRange={formatSleepRange}
      xTickFormat={formatHours}
      formatValue={formatHours}
      countLabel={countNights}
      ariaLabel="Sleep duration histogram. Hover a bar to see its range and how many nights fell in it."
    />
  );
}

type LocationMetric = "nights" | "hours";

const METRIC_OPTIONS: GroupByOption<LocationMetric>[] = [
  { id: "nights", label: "Nights" },
  { id: "hours", label: "Hours" },
];

/**
 * Where you slept, over time — as a share of nights (or of hours slept).
 *
 * **Nights with no location recorded are excluded, not drawn as a
 * category.** That isn't hiding a gap: sleep location wasn't tracked before
 * mid-2023 (zero recorded nights in 2019-2022, 144 of 363 in 2023, then
 * effectively all of them). Including them would fill four years of the
 * chart with a single "unknown" band that says nothing about where anyone
 * slept — the same reasoning the recap's coverage rule uses, where an
 * untracked period reads as untracked rather than as a value. The chart
 * begins where the data does.
 */
export function SleepLocationChart({ data }: { data: SleepNight[] }) {
  const [metric, setMetric] = useState<LocationMetric>("nights");

  const recorded = useMemo(() => data.filter((n) => n.locationType !== null), [data]);

  // All seven location types are their own bands (#456), not four plus
  // "Other". There's no established colour for location types, so the
  // five biggest take the palette slots and the two smallest the pale
  // tail colour; they're 42 nights between them against 844 at home, so
  // they're thin, but each is still named in its label or on hover.
  const categories = useMemo(() => {
    const totals = new Map<string, number>();
    for (const night of recorded) {
      const key = night.locationType as string;
      totals.set(key, (totals.get(key) ?? 0) + 1);
    }
    return rankCategories(totals);
  }, [recorded]);

  const rows = useMemo<CompositionRow[]>(
    () =>
      recorded.map((night) => {
        return {
          date: night.date,
          values: { [night.locationType as string]: metric === "nights" ? 1 : asHours(night.durationMinutes) },
        };
      }),
    [recorded, metric],
  );

  return (
    <CompositionExplorer
      rows={rows}
      categories={categories}
      title="Sleep Locations"
      description="Where you slept, as a share of nights. Only nights with a location recorded — that wasn't tracked before mid-2023."
      methodology={SLEEP_LOCATION_METHODOLOGY}
      trackingSpan={SLEEP_LOCATION_TRACKING_SPAN}
      valueFormat={(v) =>
        metric === "nights" ? `${Math.round(v)} night${v === 1 ? "" : "s"}` : formatHours(v)
      }
      extraFilters={
        <GroupByPicker value={metric} onChange={setMetric} options={METRIC_OPTIONS} label="Measure" />
      }
      ariaLabel="Where you slept over time, as a share of nights with a location recorded."
    />
  );
}
