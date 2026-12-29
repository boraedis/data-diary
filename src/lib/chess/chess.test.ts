import { describe, expect, it } from "vitest";
import { isValidTimeZone, localDate, parseChessGame, type RawChessGame } from "./chesscom";
import { formatChessDay, summarizeChessDay, type ChessDayGame } from "./summary";

const PGN = `[UTCDate "2026.12.28"]
[UTCTime "03:07:14"]
[ECO "B13"]
[ECOUrl "https://www.chess.com/openings/Caro-Kann-Defense-Exchange-Rubinstein-Variation...8.Nf3-O-O-9.O-O-Bf5"]

1. e4 g6`;

const raw = (over: Partial<RawChessGame> = {}): RawChessGame => ({
  url: "https://www.chess.com/game/live/1",
  pgn: PGN,
  time_control: "180",
  end_time: Date.UTC(2026, 11, 28, 3, 12, 44) / 1000,
  rated: true,
  time_class: "blitz",
  rules: "chess",
  accuracies: { white: 65.6, black: 74.2 },
  white: { username: "Rival", rating: 1050, result: "resigned" },
  black: { username: "Me", rating: 1034, result: "win" },
  ...over,
});

describe("parseChessGame", () => {
  it("reads the game from the player's side, whatever the username's casing", () => {
    expect(parseChessGame(raw(), "mE", "UTC")).toMatchObject({
      color: "black",
      result: "win",
      endReason: "resigned",
      rating: 1034,
      opponent: "Rival",
      opponentRating: 1050,
      accuracy: 74.2,
      opponentAccuracy: 65.6,
      eco: "B13",
      opening: "Caro Kann Defense Exchange Rubinstein Variation",
    });
    expect(parseChessGame(raw(), "someone", "UTC")).toBeNull();
  });

  it("dates a game by the local day, not UTC", () => {
    expect(parseChessGame(raw(), "me", "UTC")?.date).toBe("2026-12-28");
    expect(parseChessGame(raw(), "me", "America/New_York")?.date).toBe("2026-12-27");
  });

  it("counts a live game for the day it started and a daily game for the day it ended", () => {
    const end_time = Date.UTC(2026, 11, 30, 12) / 1000;
    expect(parseChessGame(raw({ end_time }), "me", "UTC")?.date).toBe("2026-12-28");
    expect(parseChessGame(raw({ end_time, time_class: "daily" }), "me", "UTC")?.date).toBe("2026-12-30");
  });

  it("tells draws from losses", () => {
    const as = (result: string) =>
      parseChessGame(raw({ black: { username: "Me", rating: 1, result } }), "me", "UTC")?.result;
    expect(["stalemate", "timevsinsufficient", "agreed"].map(as)).toEqual(["draw", "draw", "draw"]);
    expect(["timeout", "checkmated", "abandoned"].map(as)).toEqual(["loss", "loss", "loss"]);
  });

  it("copes with a game that has no moves or analysis", () => {
    expect(parseChessGame(raw({ pgn: undefined, accuracies: undefined }), "me", "UTC")).toMatchObject({
      startedAt: null,
      date: "2026-12-28",
      accuracy: null,
      opening: null,
    });
  });
});

it("validates timezones", () => {
  expect(isValidTimeZone("America/New_York")).toBe(true);
  expect(isValidTimeZone("Nowhere/Else")).toBe(false);
  expect(isValidTimeZone(undefined)).toBe(false);
  expect(localDate(new Date("2026-01-01T00:30:00Z"), "America/New_York")).toBe("2025-12-31");
});

describe("summarizeChessDay", () => {
  const game = (over: Partial<ChessDayGame> = {}): ChessDayGame => ({
    startedAt: new Date("2026-12-28T18:00:00Z"),
    endedAt: new Date("2026-12-28T18:06:00Z"),
    timeClass: "blitz",
    rules: "chess",
    rated: true,
    result: "win",
    rating: 1020,
    ...over,
  });

  it("is null on a day with no games", () => {
    expect(summarizeChessDay([], {})).toBeNull();
  });

  it("sums the record, time and rating change", () => {
    const s = summarizeChessDay([game(), game({ result: "loss", rating: 1012 })], { blitz: 1010 })!;
    expect(s).toMatchObject({ games: 2, wins: 1, losses: 1, minutes: 12 });
    expect(formatChessDay(s)).toBe("2 games · 1W 1L · Blitz 1010 → 1012");
  });

  it("leaves daily games out of time played, and variants and unrated games out of ratings", () => {
    const s = summarizeChessDay(
      [
        game({ timeClass: "daily", startedAt: new Date("2026-12-20T18:00:00Z"), rating: 900 }),
        game({ rules: "chess960", rating: 700 }),
        game({ rated: false, rating: 800 }),
      ],
      {}
    )!;
    expect(s.minutes).toBe(12);
    expect(s.ratings).toEqual([{ timeClass: "daily", before: null, after: 900 }]);
    expect(formatChessDay(s)).toBe("3 games · 3W · Daily 900");
  });
});
