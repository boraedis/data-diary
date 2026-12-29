// Chess lines for the recap (#716).
import { and, count, desc, eq, gte, lte, sql } from "drizzle-orm";
import { chessGames } from "@/db/schema";
import { openingFamily } from "@/lib/chess/analysis";
import { CHESS_TIME_CLASSES } from "@/lib/chess/charts";
import { getDb } from "@/lib/db";
import type { RecapPeriod } from "@/lib/recap";

export type ChessRecap = {
  games: number;
  wins: number;
  /** One per rating played in the period. `before` is the rating going into
   * it, null when that rating was first earned during it. */
  ratings: { timeClass: string; before: number | null; after: number }[];
  /** The highest-rated opponent beaten in a rated game. */
  bestWin: { opponent: string; opponentRating: number; timeClass: string; date: string } | null;
  opening: { name: string; games: number; wins: number } | null;
};

/** Most played opening, with its variations counted together. */
export function favoriteOpening(rows: { opening: string | null; games: number; wins: number }[]): ChessRecap["opening"] {
  const families = new Map<string, { name: string; games: number; wins: number }>();
  for (const { opening, games, wins } of rows) {
    if (!opening) continue;
    const name = openingFamily(opening);
    const family = families.get(name) ?? { name, games: 0, wins: 0 };
    family.games += games;
    family.wins += wins;
    families.set(name, family);
  }
  return [...families.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))[0] ?? null;
}

/** Null when no chess.com games were played in the period. Standard chess
 * only, as on the chess page: variants have ratings of their own. */
export async function getChessRecap(period: RecapPeriod): Promise<ChessRecap | null> {
  const db = getDb();
  const standard = eq(chessGames.rules, "chess");
  const inPeriod = and(standard, gte(chessGames.date, period.start), lte(chessGames.date, period.end));
  const ratedInPeriod = and(inPeriod, eq(chessGames.rated, true));
  const lastRating = sql`array_agg(${chessGames.rating} order by ${chessGames.endedAt} desc, ${chessGames.id} desc)`;

  const [openings, ratings, [bestWin]] = await Promise.all([
    db
      .select({
        opening: chessGames.opening,
        games: count(),
        wins: sql<number>`(count(*) filter (where ${chessGames.result} = 'win'))::int`,
      })
      .from(chessGames)
      .where(inPeriod)
      .groupBy(chessGames.opening),
    db
      .select({
        timeClass: chessGames.timeClass,
        before: sql<number | null>`(${lastRating} filter (where ${chessGames.date} < ${period.start}))[1]`,
        after: sql<number | null>`(${lastRating} filter (where ${chessGames.date} >= ${period.start}))[1]`,
      })
      .from(chessGames)
      .where(and(standard, eq(chessGames.rated, true), lte(chessGames.date, period.end)))
      .groupBy(chessGames.timeClass),
    db
      .select({
        opponent: chessGames.opponent,
        opponentRating: chessGames.opponentRating,
        timeClass: chessGames.timeClass,
        date: chessGames.date,
      })
      .from(chessGames)
      .where(and(ratedInPeriod, eq(chessGames.result, "win")))
      .orderBy(desc(chessGames.opponentRating), desc(chessGames.endedAt))
      .limit(1),
  ]);

  const games = openings.reduce((sum, o) => sum + o.games, 0);
  if (games === 0) return null;
  return {
    games,
    wins: openings.reduce((sum, o) => sum + o.wins, 0),
    ratings: CHESS_TIME_CLASSES.flatMap((timeClass) => {
      const row = ratings.find((r) => r.timeClass === timeClass);
      return row && row.after !== null ? { timeClass, before: row.before, after: row.after } : [];
    }),
    bestWin: bestWin ?? null,
    opening: favoriteOpening(openings),
  };
}
