// Pure summary of one day's chess.com games, shared by the server (which
// builds it) and the day entry form (which words it).

export type ChessDayGame = {
  startedAt: Date | null;
  endedAt: Date;
  timeClass: string;
  rules: string;
  rated: boolean;
  result: string;
  rating: number;
};

export type ChessDaySummary = {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  /** Time on the board in live games, rounded to minutes; null when there
   * is none. Daily games run for days, so they never count. */
  minutes: number | null;
  /** One per rating pool played that day. `before` is null for the first
   * rated game ever in that pool. */
  ratings: { timeClass: string; before: number | null; after: number }[];
};

const TIME_CLASSES = ["bullet", "blitz", "rapid", "daily"];

/** Whether a game moves the standard rating for its time class. Variants
 * are rated in pools of their own. */
export function countsForRating(game: { rated: boolean; rules: string }): boolean {
  return game.rated && game.rules === "chess";
}

/** `games` in the order they ended. `ratingBefore` is the rating going into
 * the day, by time class. */
export function summarizeChessDay(games: ChessDayGame[], ratingBefore: Record<string, number>): ChessDaySummary | null {
  if (games.length === 0) return null;
  const count = (result: string) => games.filter((g) => g.result === result).length;
  let ms = 0;
  for (const g of games) {
    if (g.timeClass !== "daily" && g.startedAt) ms += Math.max(0, g.endedAt.getTime() - g.startedAt.getTime());
  }
  const after = new Map<string, number>();
  for (const g of games) if (countsForRating(g)) after.set(g.timeClass, g.rating);
  return {
    games: games.length,
    wins: count("win"),
    losses: count("loss"),
    draws: count("draw"),
    minutes: ms > 0 ? Math.max(1, Math.round(ms / 60_000)) : null,
    ratings: [...after]
      .map(([timeClass, rating]) => ({ timeClass, before: ratingBefore[timeClass] ?? null, after: rating }))
      .sort((a, b) => TIME_CLASSES.indexOf(a.timeClass) - TIME_CLASSES.indexOf(b.timeClass)),
  };
}

/** "7 games · 4W 3L · Blitz 1012 → 1034" */
export function formatChessDay(s: ChessDaySummary): string {
  const record = [s.wins && `${s.wins}W`, s.losses && `${s.losses}L`, s.draws && `${s.draws}D`].filter(Boolean).join(" ");
  const ratings = s.ratings.map(({ timeClass, before, after }) => {
    const label = timeClass.charAt(0).toUpperCase() + timeClass.slice(1);
    return before === null || before === after ? `${label} ${after}` : `${label} ${before} → ${after}`;
  });
  return [`${s.games} game${s.games === 1 ? "" : "s"}`, record, ...ratings].join(" · ");
}
