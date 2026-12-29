// "How you play" (#715): pure analysis over the full game history. Runs on
// the server and returns small tables, so the games themselves never reach
// the browser.
import { CHESS_TIME_CLASSES } from "@/lib/chess/charts";

/** The slice of a game the analysis needs. Standard chess only. */
export type AnalysisGame = {
  startedAt: Date | null;
  endedAt: Date;
  timeClass: string;
  timeControl: string | null;
  rated: boolean;
  color: string;
  result: string;
  endReason: string;
  rating: number;
  opponentRating: number;
  opening: string | null;
  /** The end of the PGN, enough to hold both players' last clocks. */
  pgnTail: string | null;
};

export type ResultTally = { wins: number; draws: number; losses: number };
export type TallyRow = ResultTally & { label: string };
export type OpeningRow = TallyRow & { color: string };
/** `expected` is the score Elo predicts, 0-1, with a draw worth half. */
export type StrengthRow = TallyRow & { expected: number };
export type EndingRow = { label: string; count: number };

export type ChessAnalysis = {
  games: number;
  openings: OpeningRow[];
  strength: StrengthRow[];
  endings: Record<"win" | "loss" | "draw", EndingRow[]>;
  clock: TallyRow[];
  streaks: TallyRow[];
  sitting: TallyRow[];
};

/** Games this close together count as one sitting. */
const SITTING_GAP_MS = 30 * 60 * 1000;

export const gamesIn = (t: ResultTally) => t.wins + t.draws + t.losses;
/** Points per game, 0-1, with a draw worth half: what Elo predicts. */
export const scoreOf = (t: ResultTally) => (t.wins + t.draws / 2) / gamesIn(t);

/** The chance-weighted score Elo predicts against an opponent. */
export function expectedScore(rating: number, opponentRating: number): number {
  return 1 / (1 + 10 ** ((opponentRating - rating) / 400));
}

const FAMILY = /^.*?\b(Defense|Opening|Game|Gambit|Attack|System)\b/;

/** "Pirc Defense Classical Variation" → "Pirc Defense". chess.com names
 * hundreds of variations, most played only a handful of times. */
export function openingFamily(opening: string): string {
  return opening.match(FAMILY)?.[0] ?? opening;
}

/** Starting seconds from "180" or "180+2". Null for daily games ("1/86400"). */
function startingSeconds(timeControl: string | null): number | null {
  const match = timeControl?.match(/^(\d+)(\+\d+)?$/);
  return match ? Number(match[1]) : null;
}

/** Seconds left on a player's clock after their last move, from the end of
 * a PGN: "57. Nd5 {[%clk 0:00:09.1]} 57... Rh2 {[%clk 0:00:31]}". */
export function lastClock(pgnTail: string | null, color: string): number | null {
  if (!pgnTail) return null;
  let seconds: number | null = null;
  for (const m of pgnTail.matchAll(/\d(\.{3}|\.) [^\s{]+ \{\[%clk (\d+):(\d+):([\d.]+)\]\}/g)) {
    if ((m[1] === "...") !== (color === "black")) continue;
    seconds = Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4]);
  }
  return seconds;
}

const CLOCK_BANDS: [label: string, below: number][] = [
  ["Under 10% left", 0.1],
  ["10–25% left", 0.25],
  ["25–50% left", 0.5],
  ["Over 50% left", Infinity],
];

function clockBand(g: AnalysisGame): string | null {
  const start = startingSeconds(g.timeControl);
  if (g.timeClass === "daily" || !start) return null;
  // Losing on time leaves the clock at its last recorded value, not zero.
  const left = g.result === "loss" && g.endReason === "timeout" ? 0 : lastClock(g.pgnTail, g.color);
  return left === null ? null : CLOCK_BANDS.find(([, below]) => left / start < below)![0];
}

const STRENGTH_BANDS: [label: string, below: number][] = [
  ["150+ lower", -149],
  ["50–149 lower", -49],
  ["Within 49", 50],
  ["50–149 higher", 150],
  ["150+ higher", Infinity],
];

const STREAKS = ["After a win", "After 1 loss", "After 2 losses", "After 3+ losses"];
const SITTING_BANDS: [label: string, upTo: number][] = [
  ["1st game", 1],
  ["2nd–3rd", 3],
  ["4th–6th", 6],
  ["7th–10th", 10],
  ["11th or later", Infinity],
];

const END_LABELS: Record<string, string> = {
  checkmated: "Checkmate",
  resigned: "Resignation",
  timeout: "Time",
  abandoned: "Abandoned",
  agreed: "Agreement",
  repetition: "Repetition",
  stalemate: "Stalemate",
  insufficient: "Not enough pieces",
  timevsinsufficient: "Time, not enough pieces",
  "50move": "50-move rule",
};

type Annotated = AnalysisGame & {
  ratingBefore: number | null;
  streak: string | null;
  sittingBand: string | null;
};

/** Works out what depends on the games before each one. Done once over
 * every time control, so a blitz game after two bullet losses still counts
 * as being on a losing streak when only blitz is shown. */
function annotate(games: readonly AnalysisGame[]): Annotated[] {
  const ordered = [...games].sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime());
  const lastRating = new Map<string, number>();
  let previous: AnalysisGame | null = null;
  let losses = 0;
  let position = 0;
  return ordered.map((g) => {
    const ratingBefore = g.rated ? (lastRating.get(g.timeClass) ?? null) : null;
    if (g.rated) lastRating.set(g.timeClass, g.rating);
    // Daily games are played over days alongside everything else, so they
    // have no place in a sitting.
    if (g.timeClass === "daily" || !g.startedAt) return { ...g, ratingBefore, streak: null, sittingBand: null };

    const sameSitting = previous !== null && g.startedAt.getTime() - previous.endedAt.getTime() <= SITTING_GAP_MS;
    position = sameSitting ? position + 1 : 1;
    if (!sameSitting) losses = 0;
    const streak = !sameSitting
      ? null
      : losses > 0
        ? STREAKS[Math.min(losses, 3)]
        : previous!.result === "win"
          ? STREAKS[0]
          : null;
    losses = g.result === "loss" ? losses + 1 : 0;
    previous = g;
    return { ...g, ratingBefore, streak, sittingBand: SITTING_BANDS.find(([, upTo]) => position <= upTo)![0] };
  });
}

function tally<T extends { result: string }>(games: readonly T[], labelOf: (g: T) => string | null): Map<string, TallyRow> {
  const rows = new Map<string, TallyRow>();
  for (const g of games) {
    const label = labelOf(g);
    if (label === null) continue;
    const row = rows.get(label) ?? { label, wins: 0, draws: 0, losses: 0 };
    if (g.result === "win") row.wins++;
    else if (g.result === "draw") row.draws++;
    else row.losses++;
    rows.set(label, row);
  }
  return rows;
}

const inOrder = (rows: Map<string, TallyRow>, labels: readonly string[]) =>
  labels.flatMap((label) => rows.get(label) ?? []);

/** Results per label, in the order of `labels`. A null label leaves the
 * game out, and labels with no games are dropped. */
export const tallyBy = <T extends { result: string }>(
  games: readonly T[],
  labelOf: (g: T) => string | null,
  labels: readonly string[]
) => inOrder(tally(games, labelOf), labels);

function analyze(games: readonly Annotated[]): ChessAnalysis {
  const openings = ["white", "black"].flatMap((color) =>
    [
      ...tally(
        games.filter((g) => g.color === color),
        (g) => g.opening && openingFamily(g.opening)
      ).values(),
    ]
      .map((row) => ({ ...row, color }))
      .sort((a, b) => gamesIn(b) - gamesIn(a) || a.label.localeCompare(b.label))
  );

  const expected = new Map<string, number>();
  const strengthRows = tally(games, (g) => {
    if (g.ratingBefore === null) return null;
    const label = STRENGTH_BANDS.find(([, below]) => g.opponentRating - g.ratingBefore! < below)![0];
    expected.set(label, (expected.get(label) ?? 0) + expectedScore(g.ratingBefore, g.opponentRating));
    return label;
  });

  const endings = (result: string) => {
    const counts = new Map<string, number>();
    for (const g of games) {
      if (g.result !== result) continue;
      const label = END_LABELS[g.endReason] ?? "Other";
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
  };

  return {
    games: games.length,
    openings,
    strength: inOrder(strengthRows, STRENGTH_BANDS.map(([l]) => l)).map((row) => ({
      ...row,
      expected: expected.get(row.label)! / gamesIn(row),
    })),
    endings: { win: endings("win"), loss: endings("loss"), draw: endings("draw") },
    clock: inOrder(tally(games, clockBand), CLOCK_BANDS.map(([l]) => l)),
    streaks: inOrder(tally(games, (g) => g.streak), STREAKS),
    sitting: inOrder(tally(games, (g) => g.sittingBand), SITTING_BANDS.map(([l]) => l)),
  };
}

/** One analysis for all games, and one per time control played. */
export function analyzeChess(games: readonly AnalysisGame[]): Record<string, ChessAnalysis> {
  const annotated = annotate(games);
  const result: Record<string, ChessAnalysis> = { all: analyze(annotated) };
  for (const timeClass of CHESS_TIME_CLASSES) {
    const own = annotated.filter((g) => g.timeClass === timeClass);
    if (own.length > 0) result[timeClass] = analyze(own);
  }
  return result;
}
