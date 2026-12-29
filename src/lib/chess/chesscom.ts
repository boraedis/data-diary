// chess.com's public "Published Data" API: read-only, no key, just a
// username. Parsing is pure and separate from fetching so it can be tested
// without the network.
//
// Requests must stay serial: chess.com doesn't limit those, but may block
// parallel ones.

const API = "https://api.chess.com/pub/player";
const HEADERS = { "User-Agent": "personal-chess-log/1.0" };
const TIMEOUT_MS = 20_000;

export type ChessResult = "win" | "loss" | "draw";

export type ParsedChessGame = {
  url: string;
  date: string;
  startedAt: Date | null;
  endedAt: Date;
  timeClass: string;
  timeControl: string | null;
  rules: string;
  rated: boolean;
  color: "white" | "black";
  result: ChessResult;
  endReason: string;
  rating: number;
  opponent: string;
  opponentRating: number;
  accuracy: number | null;
  opponentAccuracy: number | null;
  eco: string | null;
  opening: string | null;
  pgn: string | null;
};

type RawPlayer = { username: string; rating: number; result: string };

export type RawChessGame = {
  url: string;
  pgn?: string;
  time_control?: string;
  end_time: number;
  rated: boolean;
  time_class: string;
  rules: string;
  accuracies?: { white?: number; black?: number };
  white: RawPlayer;
  black: RawPlayer;
};

/** An error whose message is fit to show in the app. */
export class ChesscomError extends Error {}
/** chess.com answered 404. What that means depends on what was asked for,
 * so each caller words it. */
class ChesscomNotFoundError extends ChesscomError {}

const DRAW_CODES = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);

function pgnTag(pgn: string | undefined, tag: string): string | null {
  return pgn?.match(new RegExp(`\\[${tag} "([^"]*)"\\]`))?.[1] || null;
}

function startOf(pgn: string | undefined): Date | null {
  const day = pgnTag(pgn, "UTCDate");
  const time = pgnTag(pgn, "UTCTime");
  if (!day || !time) return null;
  const parsed = new Date(`${day.replaceAll(".", "-")}T${time}Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** "…/openings/Caro-Kann-Defense-Exchange-Variation...8.Nf3-O-O" →
 * "Caro Kann Defense Exchange Variation". The API gives the opening only as
 * a link, with the specific moves appended after the name. */
function openingName(ecoUrl: string | null): string | null {
  const slug = ecoUrl?.split("/openings/")[1];
  if (!slug) return null;
  return slug.replace(/(\.{3}|-\d+\.).*$/, "").replaceAll("-", " ").trim() || null;
}

/** The calendar day an instant falls on in a timezone, as YYYY-MM-DD. */
export function localDate(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** One API game from `username`'s point of view, or null if they aren't in
 * it. */
export function parseChessGame(raw: RawChessGame, username: string, timeZone: string): ParsedChessGame | null {
  const name = username.toLowerCase();
  const color =
    raw.white.username.toLowerCase() === name ? "white" : raw.black.username.toLowerCase() === name ? "black" : null;
  if (!color) return null;
  const other = color === "white" ? "black" : "white";
  const me = raw[color];
  const them = raw[other];
  const result: ChessResult = me.result === "win" ? "win" : DRAW_CODES.has(me.result) ? "draw" : "loss";
  const endedAt = new Date(raw.end_time * 1000);
  const startedAt = startOf(raw.pgn);
  const playedAt = raw.time_class === "daily" ? endedAt : (startedAt ?? endedAt);
  return {
    url: raw.url,
    date: localDate(playedAt, timeZone),
    startedAt,
    endedAt,
    timeClass: raw.time_class,
    timeControl: raw.time_control ?? null,
    rules: raw.rules,
    rated: raw.rated,
    color,
    result,
    // The winner's own code is just "win"; how it ended is on the loser.
    endReason: result === "win" ? them.result : me.result,
    rating: me.rating,
    opponent: them.username,
    opponentRating: them.rating,
    accuracy: raw.accuracies?.[color] ?? null,
    opponentAccuracy: raw.accuracies?.[other] ?? null,
    eco: pgnTag(raw.pgn, "ECO"),
    opening: openingName(pgnTag(raw.pgn, "ECOUrl")),
    pgn: raw.pgn ?? null,
  };
}

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ChesscomError("Couldn't reach chess.com");
  }
  if (res.status === 404) throw new ChesscomNotFoundError("chess.com couldn't find that");
  if (!res.ok) throw new ChesscomError(`chess.com returned an error (${res.status})`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new ChesscomError("chess.com returned something unexpected");
  }
}

/** The username as chess.com spells it. Throws if there's no such account. */
export async function fetchChessUsername(username: string): Promise<string> {
  const player = await getJson<{ username: string; url?: string }>(
    `${API}/${encodeURIComponent(username.toLowerCase())}`
  ).catch((error) => {
    if (error instanceof ChesscomNotFoundError) throw new ChesscomError("No chess.com account with that username");
    throw error;
  });
  // `username` comes back lowercased; the profile link keeps the real casing.
  const cased = player.url?.split("/").pop();
  return cased?.toLowerCase() === player.username.toLowerCase() ? cased : player.username;
}

/** Months with games, oldest first, as "YYYY/MM". */
export async function fetchChessMonths(username: string): Promise<string[]> {
  const { archives } = await getJson<{ archives: string[] }>(
    `${API}/${encodeURIComponent(username.toLowerCase())}/games/archives`
  ).catch((error) => {
    // The account was checked when it was connected, so this isn't a typo.
    if (error instanceof ChesscomNotFoundError) {
      throw new ChesscomError("chess.com didn't return your list of games. Try again later.");
    }
    throw error;
  });
  return archives.map((url) => url.split("/").slice(-2).join("/")).filter((m) => /^\d{4}\/\d{2}$/.test(m)).sort();
}

/** Null when chess.com lists the month but answers 404 for it, which has
 * been seen on a real account: one bad month shouldn't stop the rest. */
export async function fetchChessMonth(username: string, month: string): Promise<RawChessGame[] | null> {
  try {
    const { games } = await getJson<{ games: RawChessGame[] }>(
      `${API}/${encodeURIComponent(username.toLowerCase())}/games/${month}`
    );
    return games;
  } catch (error) {
    if (error instanceof ChesscomNotFoundError) return null;
    throw error;
  }
}
