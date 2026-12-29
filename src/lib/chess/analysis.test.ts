import { describe, expect, it } from "vitest";
import { analyzeChess, expectedScore, lastClock, openingFamily, type AnalysisGame } from "./analysis";

const T0 = Date.UTC(2026, 0, 1, 18);
/** `at` is minutes after T0 that the game started; it lasts five. */
const game = (at: number, over: Partial<AnalysisGame> = {}): AnalysisGame => ({
  startedAt: new Date(T0 + at * 60_000),
  endedAt: new Date(T0 + (at + 5) * 60_000),
  timeClass: "blitz",
  timeControl: "180+2",
  rated: true,
  color: "white",
  result: "win",
  endReason: "resigned",
  rating: 1000,
  opponentRating: 1000,
  opening: "Pirc Defense Classical Variation",
  pgnTail: null,
  ...over,
});
const loss = { result: "loss", endReason: "checkmated" };
const labels = (rows: { label: string }[]) => rows.map((r) => r.label);

it("groups variations into their opening", () => {
  expect(openingFamily("Closed Sicilian Defense Fianchetto Variation")).toBe("Closed Sicilian Defense");
  expect(openingFamily("Four Knights Game Glek Variation")).toBe("Four Knights Game");
  expect(openingFamily("Something Else")).toBe("Something Else");
});

it("predicts scores the way Elo does", () => {
  expect(expectedScore(1500, 1500)).toBe(0.5);
  expect(expectedScore(1500, 1900)).toBeCloseTo(1 / 11);
});

describe("lastClock", () => {
  const tail = " 32... Qxd4+ {[%clk 0:00:04.5]} 33. Kf1 {[%clk 0:01:01.7]} 33... Rd8 {[%clk 0:00:03.3]} 0-1";
  it("reads each player's own last clock", () => {
    expect(lastClock(tail, "white")).toBeCloseTo(61.7);
    expect(lastClock(tail, "black")).toBeCloseTo(3.3);
  });
  it("is null without clocks", () => {
    expect(lastClock("33. Kf1 Rd8 0-1", "white")).toBeNull();
    expect(lastClock(null, "white")).toBeNull();
  });
});

describe("analyzeChess", () => {
  it("compares opponents with the rating going into the game", () => {
    const { all } = analyzeChess([game(0, { rating: 1000 }), game(10, { rating: 1200, opponentRating: 1160 })]);
    // The first game has no earlier rating to compare with.
    expect(all.strength).toHaveLength(1);
    expect(all.strength[0]).toMatchObject({ label: "150+ higher", wins: 1 });
    expect(all.strength[0].expected).toBeCloseTo(expectedScore(1000, 1160));
  });

  it("counts a loss on time as no time left, whatever the last clock said", () => {
    const pgnTail = "33. Kf1 {[%clk 0:02:00]} 33... Rd8 {[%clk 0:00:03.3]}";
    const { all } = analyzeChess([game(0, { pgnTail }), game(10, { pgnTail, result: "loss", endReason: "timeout" })]);
    expect(all.clock).toEqual([
      { label: "Under 10% left", wins: 0, draws: 0, losses: 1 },
      { label: "Over 50% left", wins: 1, draws: 0, losses: 0 },
    ]);
  });

  it("follows losing streaks within a sitting, and resets them after a break", () => {
    const { all } = analyzeChess([
      game(0, loss),
      game(6, loss),
      game(12, loss),
      game(18, loss),
      game(24), // after four losses
      game(30), // after a win
      game(36, loss),
      game(100), // a new sitting: no streak carries over
    ]);
    expect(all.streaks).toEqual([
      { label: "After a win", wins: 1, draws: 0, losses: 1 },
      { label: "After 1 loss", wins: 0, draws: 0, losses: 1 },
      { label: "After 2 losses", wins: 0, draws: 0, losses: 1 },
      { label: "After 3+ losses", wins: 1, draws: 0, losses: 1 },
    ]);
    expect(all.sitting).toEqual([
      { label: "1st game", wins: 1, draws: 0, losses: 1 },
      { label: "2nd–3rd", wins: 0, draws: 0, losses: 2 },
      { label: "4th–6th", wins: 2, draws: 0, losses: 1 },
      { label: "7th–10th", wins: 0, draws: 0, losses: 1 },
    ]);
  });

  it("carries a streak across time controls, and ignores daily games between", () => {
    const result = analyzeChess([
      game(0, { ...loss, timeClass: "bullet" }),
      game(3, { timeClass: "daily", startedAt: new Date(T0 - 1e9), timeControl: "1/86400" }),
      game(6),
    ]);
    expect(result.blitz.streaks).toEqual([{ label: "After 1 loss", wins: 1, draws: 0, losses: 0 }]);
    expect(result.daily).toMatchObject({ games: 1, streaks: [], sitting: [], clock: [] });
    expect(result.rapid).toBeUndefined();
  });

  it("splits openings by color and endings by result", () => {
    const { all } = analyzeChess([
      game(0),
      game(10, { opening: "Pirc Defense Main Line" }),
      game(20, { color: "black", ...loss }),
      game(30, { opening: null, result: "draw", endReason: "agreed" }),
    ]);
    expect(all.openings.map((o) => [o.color, o.label, o.wins, o.losses])).toEqual([
      ["white", "Pirc Defense", 2, 0],
      ["black", "Pirc Defense", 0, 1],
    ]);
    expect(labels(all.endings.win)).toEqual(["Resignation"]);
    expect(labels(all.endings.loss)).toEqual(["Checkmate"]);
    expect(labels(all.endings.draw)).toEqual(["Agreement"]);
  });
});
