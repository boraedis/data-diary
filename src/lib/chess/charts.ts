// Pure reshaping for the chess charts (#714). The per-day totals come from
// SQL (getChessChartData in sync.ts), so the page never loads whole games.
import { addDays, parseDate } from "@/lib/date";
import { groupByPeriod, type Period } from "@/lib/viz/bin";

/** Fixed order, so each time control keeps its colour whichever ones have
 * been played. */
export const CHESS_TIME_CLASSES = ["bullet", "blitz", "rapid", "daily"] as const;

export const TIME_CLASS_LABELS: Record<string, string> = {
  bullet: "Bullet",
  blitz: "Blitz",
  rapid: "Rapid",
  daily: "Daily",
};

/** One time control's rating on one day it was played: where it finished,
 * and the highest it got. */
export type ChessRatingDay = { date: string; timeClass: string; close: number; high: number };

/** One time control's results on one day. */
export type ChessResultDay = { date: string; timeClass: string; wins: number; losses: number; draws: number };

export type ChessChartData = { ratings: ChessRatingDay[]; results: ChessResultDay[] };

export type ChessRatingLine = {
  timeClass: string;
  peak: { date: string; rating: number };
  points: { x: Date; y: number; isPeak: boolean }[];
};

/** One line per time control played, with its peak. The line follows where
 * each day finished. A peak reached mid-day gets a point of its own just
 * before that day's finish, so the marked number is the real best and not
 * the best day-end. `ratings` oldest first. */
export function buildRatingLines(ratings: readonly ChessRatingDay[]): ChessRatingLine[] {
  return CHESS_TIME_CLASSES.flatMap((timeClass) => {
    const days = ratings.filter((r) => r.timeClass === timeClass);
    if (days.length === 0) return [];
    const best = days.reduce((a, b) => (b.high > a.high ? b : a));
    const points = days.flatMap((d) => {
      const x = parseDate(d.date);
      if (d !== best) return [{ x, y: d.close, isPeak: false }];
      if (d.high === d.close) return [{ x, y: d.close, isPeak: true }];
      const later = new Date(x);
      later.setHours(12);
      return [
        { x, y: d.high, isPeak: true },
        { x: later, y: d.close, isPeak: false },
      ];
    });
    return [{ timeClass, peak: { date: best.date, rating: best.high }, points }];
  });
}

export type ChessTimeClassFilter = "all" | string;

/** The results for one time control, or all of them. */
export function filterResults(results: readonly ChessResultDay[], filter: ChessTimeClassFilter): ChessResultDay[] {
  return filter === "all" ? [...results] : results.filter((r) => r.timeClass === filter);
}

export type ChessCalendarMeasure = "games" | "winRate";

/** One value per day played. Win rate is wins as a percentage of every game
 * that day, draws included. */
export function buildCalendarDays(
  results: readonly ChessResultDay[],
  measure: ChessCalendarMeasure
): { date: string; value: number }[] {
  const byDate = new Map<string, { games: number; wins: number }>();
  for (const r of results) {
    const day = byDate.get(r.date) ?? { games: 0, wins: 0 };
    day.games += r.wins + r.losses + r.draws;
    day.wins += r.wins;
    byDate.set(r.date, day);
  }
  return [...byDate]
    .map(([date, { games, wins }]) => ({ date, value: measure === "games" ? games : (100 * wins) / games }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Wins, draws and losses per period, with a zero for every period between
 * the first and last game that had none: a stacked area would otherwise
 * slope straight across a break as if games were played in it. */
export function buildResultPoints(
  results: readonly ChessResultDay[],
  period: Period
): { x: Date; values: { win: number; draw: number; loss: number } }[] {
  if (results.length === 0) return [];
  const dates = results.map((r) => r.date).sort();
  const filled: ChessResultDay[] = [...results];
  for (let d = dates[0]; d <= dates[dates.length - 1]; d = addDays(d, 1)) {
    filled.push({ date: d, timeClass: "", wins: 0, losses: 0, draws: 0 });
  }
  return groupByPeriod(filled, period, (r) => r.date).map((bucket) => {
    const values = { win: 0, draw: 0, loss: 0 };
    for (const r of bucket.items) {
      values.win += r.wins;
      values.draw += r.draws;
      values.loss += r.losses;
    }
    return { x: parseDate(bucket.start), values };
  });
}
