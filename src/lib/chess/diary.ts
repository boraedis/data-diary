// Chess next to the rest of the diary (#716): pure grouping, fed by
// getChessDiary in sync.ts. Everything here is a link between two things
// that were recorded, never a cause, and the page's wording says so.
//
// Live games only. A daily game runs for days, so the day it happens to end
// on says nothing about how that day's sleep or mood went with it.
import { tallyBy, type TallyRow } from "@/lib/chess/analysis";
import { addDays } from "@/lib/date";
import { summarize } from "@/lib/viz/stats";

export type DiaryGame = {
  /** The day it's logged under. */
  date: string;
  /** Local clock time it started, in minutes past midnight. */
  startMinute: number;
  result: string;
  accuracy: number | null;
};

export type DiaryDay = { date: string; happiness: number | null; dayType: string | null };
/** The night that *ended* on `date`, like every sleep row in the diary (see
 * SleepNight in src/lib/charts.ts). */
export type DiaryNight = { date: string; durationMinutes: number; bedtimeMinutes: number };

/** `accuracy` is the mean, 0-100, over the `analyzed` games that have one. */
export type SleepRow = TallyRow & { accuracy: number | null; analyzed: number };
export type HappinessRow = { label: string; days: number; mean: number; low: number; high: number };

export type ChessDiary = {
  sleep: SleepRow[];
  playedHappiness: HappinessRow[];
  resultHappiness: HappinessRow[];
  dayTypes: TallyRow[];
  timeOfDay: TallyRow[];
};

const SLEEP_BANDS: [label: string, below: number][] = [
  ["Under 6 hours", 360],
  ["6–7 hours", 420],
  ["7–8 hours", 480],
  ["8 hours or more", Infinity],
];

const TIMES_OF_DAY: [label: string, below: number][] = [
  ["Night (10pm–5am)", 5 * 60],
  ["Morning (5am–noon)", 12 * 60],
  ["Afternoon (noon–5pm)", 17 * 60],
  ["Evening (5pm–10pm)", 22 * 60],
  ["Night (10pm–5am)", Infinity],
];
const TIME_LABELS = [...TIMES_OF_DAY.slice(1, 4), TIMES_OF_DAY[0]].map(([label]) => label);

const DAY_TYPES: Record<string, string> = { work: "Work days", dayoff: "Days off", vacation: "Days off" };

const bandOf = (bands: [string, number][], value: number) => bands.find(([, below]) => value < below)![0];

/** Minutes past midnight of an instant on a clock in `timeZone`. Reuses one
 * formatter, since making one is the slow part. */
export function localMinutes(timeZone: string): (instant: Date) => number {
  const clock = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" });
  return (instant) => {
    const parts = clock.formatToParts(instant);
    const part = (type: string) => Number(parts.find((p) => p.type === type)!.value);
    return part("hour") * 60 + part("minute");
  };
}

function happinessRows(groups: [label: string, values: number[]][]): HappinessRow[] {
  return groups.flatMap(([label, values]) => {
    const s = summarize(values);
    if (!s) return [];
    // A 95% interval around a 0-100 score can't leave the scale.
    return { label, days: s.n, mean: s.mean, low: Math.max(0, s.ciLow), high: Math.min(100, s.ciHigh) };
  });
}

/** `loggedDates` are days with a Chess entry in the diary, which is how an
 * in-person game shows up: a day played, with no result. */
export function buildChessDiary(
  games: readonly DiaryGame[],
  days: readonly DiaryDay[],
  nights: readonly DiaryNight[],
  loggedDates: readonly string[]
): ChessDiary {
  const nightOf = new Map(nights.map((n) => [n.date, n]));
  const dayOf = new Map(days.map((d) => [d.date, d]));

  /** The sleep before a game. One started before that day's wake-up, such
   * as at 1am ahead of bed, follows the night before instead. */
  const sleepBefore = (g: DiaryGame) => {
    const night = nightOf.get(g.date);
    const woke = night && (night.bedtimeMinutes + night.durationMinutes) % 1440;
    if (woke !== undefined && g.startMinute >= woke) return night;
    // With no sleep logged that day, an after-midnight game can't be placed.
    return woke === undefined ? undefined : nightOf.get(addDays(g.date, -1));
  };
  const sleepBand = (g: DiaryGame) => {
    const night = sleepBefore(g);
    return night ? bandOf(SLEEP_BANDS, night.durationMinutes) : null;
  };
  const accuracies = new Map<string, number[]>();
  for (const g of games) {
    const band = g.accuracy === null ? null : sleepBand(g);
    if (band !== null) accuracies.set(band, [...(accuracies.get(band) ?? []), g.accuracy!]);
  }

  const balance = new Map<string, number>();
  for (const g of games) {
    balance.set(g.date, (balance.get(g.date) ?? 0) + (g.result === "win" ? 1 : g.result === "loss" ? -1 : 0));
  }
  const played = new Set([...balance.keys(), ...loggedDates]);
  // Days before the first game would compare chess with a different time of
  // life, not with a day off from it.
  const first = [...played].reduce((a, b) => (a < b ? a : b), "9999");
  const rated = days.filter((d) => d.happiness !== null && d.date >= first);
  const happinessWhere = (test: (date: string) => boolean) =>
    rated.filter((d) => test(d.date)).map((d) => d.happiness!);

  return {
    sleep: tallyBy(games, sleepBand, SLEEP_BANDS.map(([l]) => l)).map((row) => {
      const values = accuracies.get(row.label) ?? [];
      const accuracy = values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null;
      return { ...row, accuracy, analyzed: values.length };
    }),
    playedHappiness: happinessRows([
      ["Played", happinessWhere((d) => played.has(d))],
      ["Didn't play", happinessWhere((d) => !played.has(d))],
    ]),
    resultHappiness: happinessRows([
      ["Won more", happinessWhere((d) => (balance.get(d) ?? 0) > 0)],
      ["Even", happinessWhere((d) => balance.get(d) === 0)],
      ["Lost more", happinessWhere((d) => (balance.get(d) ?? 0) < 0)],
    ]),
    dayTypes: tallyBy(games, (g) => DAY_TYPES[dayOf.get(g.date)?.dayType ?? ""] ?? null, ["Work days", "Days off"]),
    timeOfDay: tallyBy(games, (g) => bandOf(TIMES_OF_DAY, g.startMinute), TIME_LABELS),
  };
}
