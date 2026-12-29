// Imports chess.com games and reads them back for the diary (#713).
//
// There's no scheduled job: chess.com keeps every game, so syncing whenever
// a page that shows them is opened loses nothing, and needs no new secret or
// way into the app.
import { and, asc, count, desc, eq, lt, ne, sql } from "drizzle-orm";
import { chessGames, chessSettings, days, games, gameSessions } from "@/db/schema";
import { getSleepNightsData } from "@/lib/charts";
import { getDb } from "@/lib/db";
import { ChesscomError, fetchChessMonth, fetchChessMonths, fetchChessUsername, parseChessGame } from "@/lib/chess/chesscom";
import { analyzeChess, type ChessAnalysis } from "@/lib/chess/analysis";
import type { ChessChartData, ChessRatingDay } from "@/lib/chess/charts";
import { buildChessDiary, localMinutes, type ChessDiary } from "@/lib/chess/diary";
import { countsForRating, summarizeChessDay, type ChessDaySummary } from "@/lib/chess/summary";

/** chess.com refreshes its data only every 12-24 hours, so opening pages
 * more often than this can't find anything new worth a request. */
const AUTO_SYNC_INTERVAL_MS = 60 * 60 * 1000;
/** A finished month can still gain games for about a day while chess.com
 * catches up, so look back this far past the newest stored game. */
const LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000;
const INSERT_BATCH = 200;

export type ChessSettings = { username: string | null; gameId: number | null; lastSyncedAt: Date | null };

export type ChessStatus = {
  username: string | null;
  gameId: number | null;
  lastSyncedAt: string | null;
  gameCount: number;
};

/** `missingMonths` ("YYYY/MM") are ones chess.com listed but couldn't
 * return; the next sync asks for them again. */
export type ChessSyncResult = { added: number; missingMonths: string[] };

/** What the day entry form needs. Null until chess.com is connected to a
 * game. */
export type ChessDay = { gameId: number; connected: boolean; summary: ChessDaySummary | null };

async function getChessSettings(): Promise<ChessSettings> {
  const [row] = await getDb()
    .select({ username: chessSettings.username, gameId: chessSettings.gameId, lastSyncedAt: chessSettings.lastSyncedAt })
    .from(chessSettings)
    .where(eq(chessSettings.id, 1));
  return row ?? { username: null, gameId: null, lastSyncedAt: null };
}

export async function getChessStatus(): Promise<ChessStatus> {
  const [settings, [{ n }]] = await Promise.all([getChessSettings(), getDb().select({ n: count() }).from(chessGames)]);
  return { ...settings, lastSyncedAt: settings.lastSyncedAt?.toISOString() ?? null, gameCount: n };
}

/** Points a game in the catalog at a chess.com account, after checking the
 * account exists. Switching to a different account drops the old one's
 * games, which would otherwise mix into the new one's ratings; they can
 * always be imported again. */
export async function connectChess(username: string, gameId: number): Promise<void> {
  const db = getDb();
  const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId));
  if (!game) throw new ChesscomError("That game no longer exists");
  const confirmed = await fetchChessUsername(username);
  const current = await getChessSettings();
  const sameAccount = current.username?.toLowerCase() === confirmed.toLowerCase();
  if (!sameAccount) await db.delete(chessGames);
  const set = { username: confirmed, gameId, ...(sameAccount ? {} : { lastSyncedAt: null }) };
  await db.insert(chessSettings).values({ id: 1, ...set }).onConflictDoUpdate({ target: chessSettings.id, set });
}

/** Imports new games; the first run brings in the full history. Months are
 * saved oldest first, so a run that gets cut off resumes where it stopped.
 *
 * `timeZone` decides which day each new game belongs to. It's the zone of
 * the device doing the sync, since the app has no timezone setting, so the
 * first import dates old games by today's zone. A game's day is never
 * changed by a later sync from somewhere else. */
export async function syncChess(timeZone: string, { force = false } = {}): Promise<ChessSyncResult> {
  const db = getDb();
  const { username, lastSyncedAt } = await getChessSettings();
  if (!username) return { added: 0, missingMonths: [] };
  if (!force && lastSyncedAt && Date.now() - lastSyncedAt.getTime() < AUTO_SYNC_INTERVAL_MS) {
    return { added: 0, missingMonths: [] };
  }

  const [[newest], [{ n: before }], stored, months] = await Promise.all([
    db.select({ endedAt: chessGames.endedAt }).from(chessGames).orderBy(desc(chessGames.endedAt)).limit(1),
    db.select({ n: count() }).from(chessGames),
    db.selectDistinct({ month: sql<string>`to_char(${chessGames.endedAt} at time zone 'UTC', 'YYYY/MM')` }).from(chessGames),
    fetchChessMonths(username),
  ]);
  const from = newest
    ? new Date(newest.endedAt.getTime() - LOOKBACK_MS).toISOString().slice(0, 7).replace("-", "/")
    : "";

  // Also any older month with nothing stored: one chess.com couldn't return
  // last time, which later months would otherwise hide for good.
  const storedMonths = new Set(stored.map((s) => s.month));
  const missingMonths: string[] = [];

  for (const month of months.filter((m) => m >= from || !storedMonths.has(m))) {
    const raw = await fetchChessMonth(username, month);
    if (!raw) {
      missingMonths.push(month);
      continue;
    }
    const parsed = raw
      .map((raw) => parseChessGame(raw, username, timeZone))
      .filter((g) => g !== null)
      // Oldest first, so a month that's cut off partway also resumes.
      .sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime());
    for (let i = 0; i < parsed.length; i += INSERT_BATCH) {
      await db
        .insert(chessGames)
        .values(parsed.slice(i, i + INSERT_BATCH))
        .onConflictDoUpdate({
          target: chessGames.url,
          // Accuracy appears once a game is analyzed, which can be after it
          // was first imported. Nothing else about a finished game changes.
          set: {
            accuracy: sql`coalesce(excluded.accuracy, ${chessGames.accuracy})`,
            opponentAccuracy: sql`coalesce(excluded.opponent_accuracy, ${chessGames.opponentAccuracy})`,
          },
        });
    }
  }

  await db.update(chessSettings).set({ lastSyncedAt: new Date() }).where(eq(chessSettings.id, 1));
  const [{ n: after }] = await db.select({ n: count() }).from(chessGames);
  return { added: after - before, missingMonths };
}

/** The rating after each day's last rated game, and the day's best. */
export async function getChessRatings(): Promise<ChessRatingDay[]> {
  return getDb()
    .select({
      date: chessGames.date,
      timeClass: chessGames.timeClass,
      close: sql<number>`(array_agg(${chessGames.rating} order by ${chessGames.endedAt} desc, ${chessGames.id} desc))[1]`,
      high: sql<number>`max(${chessGames.rating})::int`,
    })
    .from(chessGames)
    // Same rule as countsForRating: variants have ratings of their own.
    .where(and(eq(chessGames.rated, true), eq(chessGames.rules, "chess")))
    .groupBy(chessGames.date, chessGames.timeClass)
    .orderBy(asc(chessGames.date));
}

/** Per-day totals for the charts on the chess game's page (#714).
 * Aggregated here because the full history can run to tens of thousands of
 * games. */
export async function getChessChartData(): Promise<ChessChartData> {
  const db = getDb();
  const tally = (result: string) => sql<number>`(count(*) filter (where ${chessGames.result} = ${result}))::int`;
  const [ratings, results] = await Promise.all([
    getChessRatings(),
    db
      .select({
        date: chessGames.date,
        timeClass: chessGames.timeClass,
        wins: tally("win"),
        losses: tally("loss"),
        draws: tally("draw"),
      })
      .from(chessGames)
      .groupBy(chessGames.date, chessGames.timeClass)
      .orderBy(asc(chessGames.date)),
  ]);
  return { ratings, results };
}

/** The "how you play" tables (#715). Reads every game, but only the end of
 * each PGN: that's where the final clocks are, and whole PGNs would be
 * tens of megabytes on a long history. */
export async function getChessAnalysis(): Promise<Record<string, ChessAnalysis>> {
  const rows = await getDb()
    .select({
      startedAt: chessGames.startedAt,
      endedAt: chessGames.endedAt,
      timeClass: chessGames.timeClass,
      timeControl: chessGames.timeControl,
      rated: chessGames.rated,
      color: chessGames.color,
      result: chessGames.result,
      endReason: chessGames.endReason,
      rating: chessGames.rating,
      opponentRating: chessGames.opponentRating,
      opening: chessGames.opening,
      pgnTail: sql<string | null>`case when ${chessGames.timeClass} <> 'daily' then right(${chessGames.pgn}, 120) end`,
    })
    .from(chessGames)
    .where(eq(chessGames.rules, "chess"));
  return analyzeChess(rows);
}

/** Chess next to sleep, happiness and work (#716). `timeZone` is the
 * visitor's, the same stand-in for "where I was" that syncing uses. */
export async function getChessDiary(timeZone: string): Promise<ChessDiary> {
  const db = getDb();
  const [rows, diary, nights, logged] = await Promise.all([
    db
      .select({
        date: chessGames.date,
        startedAt: chessGames.startedAt,
        result: chessGames.result,
        accuracy: chessGames.accuracy,
      })
      .from(chessGames)
      .where(ne(chessGames.timeClass, "daily")),
    db.select({ date: days.date, happiness: days.happiness, dayType: days.dayType }).from(days),
    getSleepNightsData(),
    db
      .selectDistinct({ date: gameSessions.date })
      .from(gameSessions)
      .innerJoin(chessSettings, eq(chessSettings.gameId, gameSessions.gameId)),
  ]);
  const minutes = localMinutes(timeZone);
  const live = rows.flatMap(({ startedAt, ...g }) => (startedAt ? { ...g, startMinute: minutes(startedAt) } : []));
  return buildChessDiary(live, diary, nights, logged.map((l) => l.date));
}

export async function getChessDay(date: string): Promise<ChessDay | null> {
  const db = getDb();
  const settings = await getChessSettings();
  if (settings.gameId === null) return null;
  const dayGames = await db
    .select({
      startedAt: chessGames.startedAt,
      endedAt: chessGames.endedAt,
      timeClass: chessGames.timeClass,
      rules: chessGames.rules,
      rated: chessGames.rated,
      result: chessGames.result,
      rating: chessGames.rating,
    })
    .from(chessGames)
    .where(eq(chessGames.date, date))
    .orderBy(asc(chessGames.endedAt), asc(chessGames.id));

  const firstRated = new Map<string, Date>();
  for (const g of dayGames) if (countsForRating(g) && !firstRated.has(g.timeClass)) firstRated.set(g.timeClass, g.endedAt);
  const ratingBefore: Record<string, number> = {};
  await Promise.all(
    [...firstRated].map(async ([timeClass, endedAt]) => {
      const [previous] = await db
        .select({ rating: chessGames.rating })
        .from(chessGames)
        .where(
          and(
            eq(chessGames.timeClass, timeClass),
            eq(chessGames.rated, true),
            eq(chessGames.rules, "chess"),
            lt(chessGames.endedAt, endedAt)
          )
        )
        .orderBy(desc(chessGames.endedAt), desc(chessGames.id))
        .limit(1);
      if (previous) ratingBefore[timeClass] = previous.rating;
    })
  );
  return { gameId: settings.gameId, connected: settings.username !== null, summary: summarizeChessDay(dayGames, ratingBefore) };
}
