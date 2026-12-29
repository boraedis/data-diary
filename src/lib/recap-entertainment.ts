import { and, asc, count, desc, eq, gte, isNotNull, lt, lte, min, sum } from "drizzle-orm";
import { getRecapRankings, type RecapRankings } from "@/lib/recap-ranking";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  artistGenres,
  artists,
  bookReadingSessions,
  bookRankings,
  books,
  gameSessions,
  genres,
  movieRankings,
  movieWatches,
  movies,
  musicListens,
  sportsWatches,
  tvEpisodeWatches,
} from "@/db/schema";
import { addDays, parseDate, toDateString } from "@/lib/date";
import { getChessRecap, type ChessRecap } from "@/lib/chess/recap";
import { getDb } from "@/lib/db";
import { MIN_LISTEN_MS } from "@/lib/music";
import { MIN_DAYS_FOR_TOTAL, firstSeenInPeriod, type RecapPeriod } from "@/lib/recap";
import {
  buildEntertainmentLeaderboard,
  getEntertainmentSessions,
  type EntertainmentSession,
} from "@/lib/leaderboards/entertainment";
import { getPeriodMusicLeaderboard, getPeriodPodcastLeaderboard } from "@/lib/leaderboards/listens";
import type { LeaderboardRow } from "@/lib/leaderboards/rows";
import { buildSportsLeaderboard, getSportsWatches, type SportsWatch } from "@/lib/leaderboards/sports";

// The recap's entertainment section (issue #171, epic #130).
//
// This is the domain with the widest coverage variance in the app: the
// dedicated movie/TV/book/game/sports tables and the Spotify import all
// started at different points in its history, so an early year legitimately
// has zero of most of these. Every total here is fed through the
// foundation's coverage rule with the count itself as the coverage number,
// which makes an untracked medium read "Nothing logged this period" instead
// of a confident zero — and, just as importantly, suppresses a
// year-over-year delta measured against a year when the medium didn't exist
// yet.

// --- Music windows ---------------------------------------------------------

/**
 * `musicListens` is the one entertainment table not keyed on `days.date` —
 * the Spotify import gives each listen a `playedAt` timestamp instead — so
 * its period filter is a half-open timestamp range rather than a date
 * BETWEEN.
 *
 * The bounds are local midnight to local midnight, matching how the rest of
 * the app treats a calendar day (`src/lib/date.ts`: a day is whatever date
 * you say you're journaling for, in your own timezone). A listen right at a
 * year boundary can therefore land on the other side of it from the day
 * row it happened on, since the export's own timestamps are UTC. Over a
 * year-long window that's a few hours at each end and not worth
 * reconciling; it is worth knowing about before someone treats these counts
 * as exactly matching a per-day query.
 */
function inMusicWindow(period: RecapPeriod) {
  return and(
    gte(musicListens.playedAt, parseDate(period.start)),
    lt(musicListens.playedAt, parseDate(addDays(period.end, 1)))
  );
}

// MIN_LISTEN_MS (imported from src/lib/music.ts) is applied below only to
// *counts* ("tracks played"), where a skipped track would otherwise
// inflate a headline number. Rankings by listening time deliberately skip
// this filter: time already weights itself, since a three-second skip
// contributes three seconds. This used to also be the only place this
// threshold was enforced — music-import.ts now filters at import time too
// (#244), so raw counts on the music pages (`src/lib/music.ts`) and this
// filtered count should agree going forward; this filter stays as a
// defensive floor rather than the sole mechanism.

// --- Totals per medium -----------------------------------------------------

export type RecapMediumKey =
  | "movies"
  | "tvEpisodes"
  | "books"
  | "games"
  | "sports"
  | "tracks"
  | "podcasts";

export type RecapMediumTotal = {
  key: RecapMediumKey;
  label: string;
  /** Singular/plural unit shown under the number. */
  unit: string;
  count: number;
  priorCount: number;
};

const MEDIUM_LABELS: Record<RecapMediumKey, { label: string; unit: string }> = {
  movies: { label: "Movies watched", unit: "watches" },
  tvEpisodes: { label: "TV episodes", unit: "episodes" },
  books: { label: "Books finished", unit: "books" },
  games: { label: "Gaming sessions", unit: "sessions" },
  sports: { label: "Sports watched", unit: "games" },
  tracks: { label: "Tracks played", unit: "tracks" },
  podcasts: { label: "Podcast episodes", unit: "episodes" },
};

/**
 * One count per medium for a single period.
 *
 * Deliberate choices, each visible in the unit label so the card can't
 * overstate what it counted:
 * - Movies counts *watches*, not distinct films — a rewatch is a thing you
 *   did this year, and deduplicating would quietly disagree with the
 *   movie pages, which also log per watch.
 * - Books counts reading sessions flagged `completed`, i.e. books actually
 *   finished, not sessions spent reading. "Books read" meaning "times you
 *   opened a book" would be a much bigger and much less interesting
 *   number.
 * - Games counts sessions rather than distinct titles, since a game played
 *   all year and a game played once are not the same fact and session
 *   count is the one that reflects the year.
 */
async function countsFor(period: RecapPeriod): Promise<Record<RecapMediumKey, number>> {
  const db = getDb();
  const inPeriod = (column: AnyPgColumn) =>
    and(gte(column, period.start), lte(column, period.end));

  const [movieRows, tvRows, bookRows, gameRows, sportRows, trackRows, podcastRows] =
    await Promise.all([
      db.select({ n: count() }).from(movieWatches).where(inPeriod(movieWatches.date)),
      db.select({ n: count() }).from(tvEpisodeWatches).where(inPeriod(tvEpisodeWatches.date)),
      db
        .select({ n: count() })
        .from(bookReadingSessions)
        .where(and(inPeriod(bookReadingSessions.date), eq(bookReadingSessions.completed, true))),
      db.select({ n: count() }).from(gameSessions).where(inPeriod(gameSessions.date)),
      db.select({ n: count() }).from(sportsWatches).where(inPeriod(sportsWatches.date)),
      db
        .select({ n: count() })
        .from(musicListens)
        .where(
          and(
            inMusicWindow(period),
            isNotNull(musicListens.trackName),
            gte(musicListens.msPlayed, MIN_LISTEN_MS)
          )
        ),
      db
        .select({ n: count() })
        .from(musicListens)
        .where(
          and(
            inMusicWindow(period),
            isNotNull(musicListens.episodeName),
            gte(musicListens.msPlayed, MIN_LISTEN_MS)
          )
        ),
    ]);

  return {
    movies: movieRows[0]?.n ?? 0,
    tvEpisodes: tvRows[0]?.n ?? 0,
    books: bookRows[0]?.n ?? 0,
    games: gameRows[0]?.n ?? 0,
    sports: sportRows[0]?.n ?? 0,
    tracks: trackRows[0]?.n ?? 0,
    podcasts: podcastRows[0]?.n ?? 0,
  };
}

// --- Highlights ------------------------------------------------------------

/** A ranked item that was actually consumed in the period. */
export type RecapRankedPick = { title: string; rank: number };

/**
 * The highest-ranked movie among those watched in the period.
 *
 * `movieRankings` is a single all-time ordering (rank 1 is best — see
 * `saveMovieRankings` in days.ts, which writes `rank: i + 1` over an
 * ordered list), not a per-year list. So this is "the best film you
 * watched this year, by your own all-time ordering", which is a join
 * against the period's watches — not a slice of the ranking table, which
 * would just return your favourite film every year regardless of whether
 * you watched it.
 *
 * Returns null when nothing watched in the period has been ranked at all —
 * a real state, since ranking is a separate deliberate act from logging a
 * watch.
 */
async function topRankedMovie(period: RecapPeriod): Promise<RecapRankedPick | null> {
  const db = getDb();
  const [row] = await db
    .select({ title: movies.title, rank: movieRankings.rank })
    .from(movieRankings)
    .innerJoin(movies, eq(movies.id, movieRankings.movieId))
    .innerJoin(movieWatches, eq(movieWatches.movieId, movieRankings.movieId))
    .where(and(gte(movieWatches.date, period.start), lte(movieWatches.date, period.end)))
    .orderBy(asc(movieRankings.rank))
    .limit(1);
  return row ?? null;
}

/** Same shape as `topRankedMovie`, over books read in the period. */
async function topRankedBook(period: RecapPeriod): Promise<RecapRankedPick | null> {
  const db = getDb();
  const [row] = await db
    .select({ title: books.title, rank: bookRankings.rank })
    .from(bookRankings)
    .innerJoin(books, eq(books.id, bookRankings.bookId))
    .innerJoin(bookReadingSessions, eq(bookReadingSessions.bookId, bookRankings.bookId))
    .where(
      and(
        gte(bookReadingSessions.date, period.start),
        lte(bookReadingSessions.date, period.end)
      )
    )
    .orderBy(asc(bookRankings.rank))
    .limit(1);
  return row ?? null;
}

export type RecapListenPick = { name: string; minutes: number };

/**
 * Top artist by listening *time*, not play count.
 *
 * The two genuinely disagree: play count rewards short tracks and repeat
 * singles, time rewards the artist you actually spent the year with, which
 * is the question a recap is asking. Time also needs no skip filter, since
 * a skipped track contributes only its own few seconds. `src/lib/music.ts`
 * ranks the same way (`orderBy(desc(totalMs))`), so the recap and the
 * artist pages agree.
 */
async function topArtist(period: RecapPeriod): Promise<RecapListenPick | null> {
  const db = getDb();
  const totalMs = sum(musicListens.msPlayed).mapWith(Number);
  const [row] = await db
    .select({ name: artists.name, totalMs })
    .from(musicListens)
    .innerJoin(artists, eq(artists.id, musicListens.artistId))
    .where(inMusicWindow(period))
    .groupBy(artists.name)
    .orderBy(desc(totalMs))
    .limit(1);
  return row ? { name: row.name, minutes: Math.round((row.totalMs ?? 0) / 60_000) } : null;
}

/**
 * Most-listened genre tag, by the same listening-time metric as the artist
 * above.
 *
 * Genres come from Spotify's per-artist tags (`artistGenres`), so an artist
 * carrying five tags contributes its full listening time to all five. The
 * totals therefore overlap and deliberately do not sum to the year's
 * listening time — this is "your most-listened genre tag", not a partition
 * of your year. Splitting the time evenly across an artist's tags was
 * considered and rejected: it would invent precision the source data
 * doesn't have, and it would rank an artist tagged with one genre above an
 * equally-played artist tagged with four for no real reason.
 */
async function topGenre(period: RecapPeriod): Promise<RecapListenPick | null> {
  const db = getDb();
  const totalMs = sum(musicListens.msPlayed).mapWith(Number);
  const [row] = await db
    .select({ name: genres.name, totalMs })
    .from(musicListens)
    .innerJoin(artistGenres, eq(artistGenres.artistId, musicListens.artistId))
    .innerJoin(genres, eq(genres.id, artistGenres.genreId))
    .where(inMusicWindow(period))
    .groupBy(genres.name)
    .orderBy(desc(totalMs))
    .limit(1);
  return row ? { name: row.name, minutes: Math.round((row.totalMs ?? 0) / 60_000) } : null;
}

// --- Top picks (#528) ------------------------------------------------------

/** Rows per list. Five, where the people & places leaderboard shows ten:
 * there are four of these in a row inside one section, and the full tables
 * live on each medium's own leaderboard page. */
const PICKS_SIZE = 5;

export type RecapTopPicks = {
  songs: LeaderboardRow[];
  podcasts: LeaderboardRow[];
  games: LeaderboardRow[];
  /** TV shows by hours watched (#658). */
  shows: LeaderboardRow[];
  sports: LeaderboardRow[];
  /** What `sports` ranks, so the table's headers match its rows. */
  sportsMode: "team" | "league";
};

/**
 * The rules, per medium — each the same metric that medium's own
 * leaderboard page ranks by, so the recap and the page can't disagree:
 *
 * - **Songs** and **podcast shows**: listening *time*, not play count (see
 *   `topArtist`). A song is a title + artist, as on the music page.
 * - **Games**: hours played per title. A *session* is one `gameSessions`
 *   row — one logged sitting — and a title's count is how many of those
 *   there were.
 * - **TV shows** (#658): hours watched per show, so a show you binged for
 *   a weekend can outrank one you caught an episode of every week —
 *   which is the same call the games list makes, and the one the
 *   leaderboard page's By Title mode makes. A *session* is one logged
 *   episode watch. Watches with no date (backfilled history) can't be
 *   placed in a period and never match `inPeriod`.
 * - **Sports**: hours watched per *team*; a game credits both teams in
 *   full. A watch logged without teams can't be credited to one, so if
 *   no team was logged at all in the period the list falls back to leagues
 *   rather than vanishing.
 *
 * A list with fewer than `MIN_DAYS_FOR_TOTAL` rows is empty, and the
 * section simply omits it — same "nothing logged" state as the totals.
 */
export function toRecapPicks(rows: LeaderboardRow[]): LeaderboardRow[] {
  if (rows.length < MIN_DAYS_FOR_TOTAL) return [];
  // Drop movement: a recap period is a fixed window, so "rank a week
  // ago" (computed against the latest session, not the period) would be
  // noise. The table hides those columns when no row carries them.
  return rows
    .filter((row) => row.rank <= PICKS_SIZE)
    .map((row) => ({ ...row, previousRanks: null, gained: null }));
}

const inPeriod = (date: string, period: RecapPeriod) => date >= period.start && date <= period.end;

export function buildGamePicks(sessions: EntertainmentSession[], period: RecapPeriod): LeaderboardRow[] {
  const inWindow = sessions.filter((s) => inPeriod(s.date, period));
  return toRecapPicks(buildEntertainmentLeaderboard(inWindow, "title", "game"));
}

export function buildShowPicks(sessions: EntertainmentSession[], period: RecapPeriod): LeaderboardRow[] {
  const inWindow = sessions.filter((s) => inPeriod(s.date, period));
  return toRecapPicks(buildEntertainmentLeaderboard(inWindow, "title", "tv"));
}

export function buildSportsPicks(
  watches: SportsWatch[],
  period: RecapPeriod,
): { rows: LeaderboardRow[]; mode: "team" | "league" } {
  const inWindow = watches.filter((w) => inPeriod(w.date, period));
  const teams = toRecapPicks(buildSportsLeaderboard(inWindow, "team"));
  if (teams.length > 0) return { rows: teams, mode: "team" };
  return { rows: toRecapPicks(buildSportsLeaderboard(inWindow, "league")), mode: "league" };
}

async function topPicks(period: RecapPeriod): Promise<RecapTopPicks> {
  const from = parseDate(period.start);
  const to = parseDate(addDays(period.end, 1));
  const [songs, podcasts, sessions, watches] = await Promise.all([
    // Fetch a little past the cut so ties at the boundary share a rank
    // instead of being arbitrarily split; `toRecapPicks` trims by rank.
    getPeriodMusicLeaderboard("song", from, to, PICKS_SIZE * 4),
    getPeriodPodcastLeaderboard("show", from, to, PICKS_SIZE * 4),
    getEntertainmentSessions(),
    getSportsWatches(),
  ]);
  const sportsPicks = buildSportsPicks(watches, period);
  return {
    songs: toRecapPicks(songs),
    podcasts: toRecapPicks(podcasts),
    games: buildGamePicks(sessions, period),
    shows: buildShowPicks(sessions, period),
    sports: sportsPicks.rows,
    sportsMode: sportsPicks.mode,
  };
}

// --- Firsts ----------------------------------------------------------------

export type RecapFirsts = {
  /** Artists whose first-ever listen falls inside the period. */
  newArtists: { total: number; examples: string[] };
  /** Movie genres watched for the first time ever inside the period. */
  newMovieGenres: string[];
};

/**
 * "First of its kind" — things that appear in the period and have never
 * appeared before it.
 *
 * The rule is *earliest appearance anywhere in the usage tables*, not the
 * catalog row's `createdAt`. That distinction is load-bearing rather than
 * pedantic: rows migrated from the legacy app all share an import
 * timestamp, so a `createdAt`-based query would report a decade of
 * discoveries as having happened on migration day and would be flatly wrong
 * for every historical year — which #130 requires generating.
 *
 * This is the same query shape #172 needs for new people/places and #174
 * needs for its first-time moments. Whichever lands next should lift these
 * into one shared helper rather than write a third variant.
 */
async function firsts(period: RecapPeriod): Promise<RecapFirsts> {
  const db = getDb();

  const [artistRows, watchRows] = await Promise.all([
    // One row per artist, carrying the earliest listen across all time —
    // the aggregate does the work, so no listen history crosses the wire.
    db
      .select({ name: artists.name, firstListen: min(musicListens.playedAt).mapWith(musicListens.playedAt) })
      .from(musicListens)
      .innerJoin(artists, eq(artists.id, musicListens.artistId))
      .groupBy(artists.name),
    // Genres live in an array column on `movies`, so grouping by genre in
    // SQL would need `unnest` — a raw fragment, which this codebase's data
    // layer otherwise never uses. Fetching (date, genres) per watch and
    // folding it in TypeScript keeps the query in the builder and makes the
    // first-appearance rule itself testable, which matters more here than
    // the aggregation: these are personal-scale tables (a few thousand
    // watches across the app's whole history), not something worth raw SQL.
    db
      .select({ date: movieWatches.date, genres: movies.genres })
      .from(movieWatches)
      .innerJoin(movies, eq(movies.id, movieWatches.movieId)),
  ]);

  const newArtists = firstSeenInPeriod(
    period,
    artistRows.flatMap((row) =>
      row.firstListen ? [{ key: row.name, date: toDateString(row.firstListen) }] : []
    )
  );
  const newMovieGenres = firstSeenInPeriod(
    period,
    watchRows.flatMap((row) => row.genres.map((genre) => ({ key: genre, date: row.date })))
  );

  return {
    newArtists: { total: newArtists.length, examples: newArtists.slice(0, 3) },
    newMovieGenres,
  };
}

// --- The section -----------------------------------------------------------

export type RecapEntertainment = {
  totals: RecapMediumTotal[];
  topMovie: RecapRankedPick | null;
  topBook: RecapRankedPick | null;
  topArtist: RecapListenPick | null;
  topGenre: RecapListenPick | null;
  firsts: RecapFirsts;
  picks: RecapTopPicks;
  /** How the movie and book rankings moved in the period (#660). */
  rankings: RecapRankings;
  /** Null when no chess.com games were played (#716). */
  chess: ChessRecap | null;
};

export async function getRecapEntertainment(
  period: RecapPeriod,
  prior: RecapPeriod
): Promise<RecapEntertainment> {
  const [current, previous, movie, book, artist, genre, firstTimes, picks, rankings, chess] = await Promise.all([
    countsFor(period),
    countsFor(prior),
    topRankedMovie(period),
    topRankedBook(period),
    topArtist(period),
    topGenre(period),
    firsts(period),
    topPicks(period),
    getRecapRankings(period),
    getChessRecap(period),
  ]);

  const totals = (Object.keys(MEDIUM_LABELS) as RecapMediumKey[]).map((key) => ({
    key,
    ...MEDIUM_LABELS[key],
    count: current[key],
    priorCount: previous[key],
  }));

  return {
    totals,
    topMovie: movie,
    topBook: book,
    topArtist: artist,
    topGenre: genre,
    firsts: firstTimes,
    picks,
    rankings,
    chess,
  };
}
