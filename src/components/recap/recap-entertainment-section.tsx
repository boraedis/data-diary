import { ChartCard } from "@/components/charts/chart-card";
import type { RecapRankings } from "@/lib/recap-ranking";
import { LeaderboardTable } from "@/components/charts/leaderboard";
import { RecapStatCard } from "@/components/recap/recap-stat-card";
import { TIME_CLASS_LABELS } from "@/lib/chess/charts";
import type { ChessRecap } from "@/lib/chess/recap";
import { MIN_DAYS_FOR_TOTAL, toRecapStat } from "@/lib/recap";
import { entertainmentColumns } from "@/lib/leaderboards/entertainment";
import { musicColumns, podcastColumns } from "@/lib/leaderboards/listens";
import type { LeaderboardColumns, LeaderboardRow } from "@/lib/leaderboards/rows";
import { sportsColumns } from "@/lib/leaderboards/sports";
import { formatDate, formatPercent } from "@/lib/viz/format";
import type { RecapEntertainment } from "@/lib/recap-entertainment";

// The entertainment section of the recap report (issue #171, epic #130).
//
// Every total goes through the foundation's `toRecapStat` with the count
// itself standing in as the coverage number. That's what makes an
// untracked medium behave: a year before the Spotify import reads
// "Nothing logged this period" rather than a confident zero, and its
// year-over-year line disappears instead of comparing against a year the
// medium didn't exist in.

/** The first year a medium is tracked, *everything* in it is technically a
 * first — true, but a fifteen-genre list stops being a highlight. Cap the
 * named ones and count the rest. */
const MAX_LISTED_GENRES = 4;

// The recap's top-pick tables reuse each medium's own `*Columns(mode)`
// config (#528) so headers and value descriptions can't drift from the
// leaderboard pages. Games drop the Type column: every row is a game.
const SONG_COLUMNS = musicColumns("song");
const PODCAST_COLUMNS = podcastColumns("show");
const GAME_COLUMNS: LeaderboardColumns = {
  ...entertainmentColumns("title"),
  nameHeader: "Game",
  contextHeader: undefined,
  contextDescription: undefined,
};

const SHOW_COLUMNS: LeaderboardColumns = { ...GAME_COLUMNS, nameHeader: "Show" };

export function RecapEntertainmentSection({
  entertainment,
  periodLabel,
  priorLabel,
}: {
  entertainment: RecapEntertainment;
  periodLabel: string;
  priorLabel: string;
}) {
  const { totals, topMovie, topBook, topArtist, topGenre, firsts, picks } = entertainment;
  const pickTables = [
    { title: "Top songs", rows: picks.songs, columns: SONG_COLUMNS },
    { title: "Top podcasts", rows: picks.podcasts, columns: PODCAST_COLUMNS },
    { title: "Top games", rows: picks.games, columns: GAME_COLUMNS },
    { title: "Top shows", rows: picks.shows, columns: SHOW_COLUMNS },
    { title: picks.sportsMode === "team" ? "Top teams" : "Top leagues", rows: picks.sports, columns: sportsColumns(picks.sportsMode) },
  ].filter((table) => table.rows.length > 0);
  // A medium with nothing in either period isn't a gap worth a tile — it's
  // something this diary has never tracked. Dropping it keeps the section
  // about the year rather than about the schema.
  const tracked = totals.filter((total) => total.count > 0 || total.priorCount > 0);
  const highlights = [
    topMovie ? { label: "Best film watched", value: topMovie.title, note: `#${topMovie.rank} all-time` } : null,
    topBook ? { label: "Best book read", value: topBook.title, note: `#${topBook.rank} all-time` } : null,
    topArtist
      ? { label: "Top artist", value: topArtist.name, note: `${formatMinutes(topArtist.minutes)} listened` }
      : null,
    topGenre
      ? { label: "Top genre", value: topGenre.name, note: `${formatMinutes(topGenre.minutes)} listened` }
      : null,
  ].filter((item) => item !== null);

  const hasFirsts = firsts.newArtists.total > 0 || firsts.newMovieGenres.length > 0;

  return (
    <ChartCard
      title="Entertainment"
      description={`What you watched, read, played and listened to in ${periodLabel}.`}
      empty={tracked.length === 0 && !entertainment.chess}
    >
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tracked.map((total) => (
            <RecapStatCard
              key={total.key}
              label={total.label}
              unit={total.unit}
              priorLabel={priorLabel}
              stat={toRecapStat({
                value: total.count,
                loggedDays: total.count,
                requiredDays: MIN_DAYS_FOR_TOTAL,
                prior: total.priorCount,
                priorLoggedDays: total.priorCount,
              })}
            />
          ))}
        </div>

        {highlights.length > 0 ? (
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {highlights.map((item) => (
              <div key={item.label} className="flex flex-col gap-0.5">
                <dt className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
                  {item.label}
                </dt>
                <dd className="text-lg font-medium">{item.value}</dd>
                <dd className="text-xs text-muted-foreground">{item.note}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        <RankingMovementNote rankings={entertainment.rankings} />

        {entertainment.chess ? <ChessNote chess={entertainment.chess} /> : null}

        {pickTables.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {pickTables.map((table) => (
              <PickTable
                key={table.title}
                title={table.title}
                rows={table.rows}
                columns={table.columns}
                periodLabel={periodLabel}
              />
            ))}
          </div>
        ) : null}

        {hasFirsts ? (
          <div className="flex flex-col gap-1 border-t border-border/60 pt-4">
            <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
              Firsts
            </p>
            {firsts.newArtists.total > 0 ? (
              <p className="text-sm">
                {firsts.newArtists.total} new artist{firsts.newArtists.total === 1 ? "" : "s"}
                {firsts.newArtists.examples.length > 0
                  ? ` — starting with ${listSentence(firsts.newArtists.examples)}`
                  : ""}
              </p>
            ) : null}
            {firsts.newMovieGenres.length > 0 ? (
              <p className="text-sm">
                First film in {listSentence(firsts.newMovieGenres.slice(0, MAX_LISTED_GENRES))}
                {firsts.newMovieGenres.length > MAX_LISTED_GENRES
                  ? ` and ${firsts.newMovieGenres.length - MAX_LISTED_GENRES} more`
                  : ""}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </ChartCard>
  );
}

/**
 * What happened to the film and book rankings in the period (#660): the
 * biggest climber and any new entries. Report-only — no story card, since a
 * ranking edit is a rare, deliberate act and the story's slots are better
 * spent on the year's activity. A list whose history doesn't reach back to
 * the period says so in one line; a list left untouched says nothing.
 */
function RankingMovementNote({ rankings }: { rankings: RecapRankings }) {
  const lists = [
    { label: "Films", movement: rankings.movie },
    { label: "Books", movement: rankings.book },
  ];
  const lines = lists.flatMap(({ label, movement }) => {
    if (movement.status !== "available") return [];
    const parts: string[] = [];
    if (movement.climber) {
      const { title, from, to, places } = movement.climber;
      parts.push(`${title} climbed ${places} ${places === 1 ? "place" : "places"} (#${from} to #${to})`);
    }
    if (movement.entryCount > 0) {
      const named = movement.entries.map((entry) => `${entry.title} (#${entry.rank})`);
      const more = movement.entryCount - named.length;
      parts.push(
        `${movement.entryCount} new ${movement.entryCount === 1 ? "entry" : "entries"}: ${listSentence(named)}${more > 0 ? ` and ${more} more` : ""}`
      );
    }
    return parts.length > 0 ? [{ label, text: parts.join("; ") }] : [];
  });
  const unavailable = lists.filter(({ movement }) => movement.status === "unavailable");
  if (lines.length === 0 && unavailable.length === 0) return null;

  return (
    <div className="flex flex-col gap-1 border-t border-border/60 pt-4">
      <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">Rankings</p>
      {lines.map(({ label, text }) => (
        <p key={label} className="text-sm">
          <span className="text-muted-foreground">{label}:</span> {text}
        </p>
      ))}
      {lines.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Ranking history doesn&apos;t reach back to this period.
        </p>
      ) : null}
    </div>
  );
}

/** The period in chess.com games (#716): rating change, best win and most
 * played opening. */
function ChessNote({ chess }: { chess: ChessRecap }) {
  const { games, wins, ratings, bestWin, opening } = chess;
  const plural = (n: number) => `${n.toLocaleString()} ${n === 1 ? "game" : "games"}`;
  const lines = [
    { label: "Played", text: `${plural(games)}, won ${formatPercent(wins / games)}` },
    ...ratings.map(({ timeClass, before, after }) => ({
      label: `${TIME_CLASS_LABELS[timeClass]} Elo`,
      text:
        before === null
          ? `${after}, your first rating`
          : before === after
            ? `${after}, no change`
            : `${after > before ? "up" : "down"} ${Math.abs(after - before)} (${before} to ${after})`,
    })),
    bestWin && {
      label: "Best win",
      text: `${bestWin.opponent} (${bestWin.opponentRating}), ${TIME_CLASS_LABELS[bestWin.timeClass]?.toLowerCase()} on ${formatDate(bestWin.date, "dayYear")}`,
    },
    opening && {
      label: "Favorite opening",
      text: `${opening.name}, ${plural(opening.games)}, won ${formatPercent(opening.wins / opening.games)}`,
    },
  ].filter((line) => line !== null);
  return (
    <div className="flex flex-col gap-1 border-t border-border/60 pt-4">
      <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">Chess</p>
      {lines.map(({ label, text }) => (
        <p key={label} className="text-sm">
          <span className="text-muted-foreground">{label}:</span> {text}
        </p>
      ))}
    </div>
  );
}

function PickTable({
  title,
  rows,
  columns,
  periodLabel,
}: {
  title: string;
  rows: LeaderboardRow[];
  columns: LeaderboardColumns;
  periodLabel: string;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="text-xs font-medium tracking-widest text-muted-foreground uppercase">{title}</h3>
      <LeaderboardTable rows={rows} columns={columns} ariaLabel={`${title} in ${periodLabel}, ranked.`} />
    </section>
  );
}

/** Listening time reads better in hours once it stops being a lunch break —
 * "31,000 minutes" is a number nobody converts in their head. */
function formatMinutes(minutes: number): string {
  if (minutes < 90) return `${minutes} min`;
  return `${Math.round(minutes / 60).toLocaleString()} hours`;
}

function listSentence(items: string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
