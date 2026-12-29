import { describe, expect, it } from "vitest";
import { buildChessDiary, localMinutes, type DiaryDay, type DiaryGame } from "./diary";
import { favoriteOpening } from "./recap";

const game = (date: string, hour: number, result = "win", accuracy: number | null = null): DiaryGame => ({
  date,
  startMinute: hour * 60,
  result,
  accuracy,
});
const day = (date: string, happiness: number | null, dayType: string | null = null): DiaryDay => ({ date, happiness, dayType });
/** Asleep at 23:00, or `bed`, for `hours`. */
const night = (date: string, hours: number, bed = 23) => ({ date, durationMinutes: hours * 60, bedtimeMinutes: bed * 60 });
const none = { wins: 0, draws: 0, losses: 0 };

it("reads the clock in the given zone, through daylight saving", () => {
  const ny = localMinutes("America/New_York");
  expect(ny(new Date("2026-01-10T01:30:00Z"))).toBe(20 * 60 + 30);
  expect(ny(new Date("2026-07-10T04:05:00Z"))).toBe(5);
});

describe("sleep", () => {
  const nights = [night("2026-01-01", 8), night("2026-01-02", 5, 2)]; // up at 7:00 on both days
  it("pairs a game with the night that ended that day", () => {
    const { sleep } = buildChessDiary([game("2026-01-02", 20, "loss", 70)], [], nights, []);
    expect(sleep).toEqual([{ label: "Under 6 hours", ...none, losses: 1, accuracy: 70, analyzed: 1 }]);
  });
  it("pairs a 1am game with the night before, not the sleep after it", () => {
    const { sleep } = buildChessDiary([game("2026-01-02", 1)], [], nights, []);
    expect(sleep).toEqual([{ label: "8 hours or more", ...none, wins: 1, accuracy: null, analyzed: 0 }]);
  });
  it("leaves out games with no sleep logged", () => {
    expect(buildChessDiary([game("2026-03-01", 20)], [], nights, []).sleep).toEqual([]);
  });
});

describe("happiness", () => {
  const days = [
    day("2025-12-31", 10), // before the first game
    day("2026-01-01", 80),
    day("2026-01-02", 60),
    day("2026-01-03", 50),
    day("2026-01-04", 70), // in person only
    day("2026-01-05", null),
  ];
  const games = [
    game("2026-01-01", 20),
    game("2026-01-01", 21),
    game("2026-01-01", 22, "loss"),
    game("2026-01-02", 20, "loss"),
    game("2026-01-05", 20),
  ];
  const { playedHappiness, resultHappiness } = buildChessDiary(games, days, [], ["2026-01-04"]);
  it("compares days played, in person included, with other days since the first game", () => {
    expect(playedHappiness.map((r) => [r.label, r.days, r.mean])).toEqual([
      ["Played", 3, 70],
      ["Didn't play", 1, 50],
    ]);
    expect(playedHappiness[0].high).toBeLessThanOrEqual(100);
  });
  it("splits days by whether more games were won or lost", () => {
    expect(resultHappiness.map((r) => [r.label, r.days, r.mean])).toEqual([
      ["Won more", 1, 80],
      ["Lost more", 1, 60],
    ]);
  });
});

it("groups by day type and time of day, with night wrapping past midnight", () => {
  const { dayTypes, timeOfDay } = buildChessDiary(
    [game("2026-01-01", 23), game("2026-01-02", 1), game("2026-01-02", 5, "draw"), game("2026-01-03", 17, "loss")],
    [day("2026-01-01", null, "work"), day("2026-01-02", null, "vacation"), day("2026-01-03", null, "sick")],
    [],
    []
  );
  expect(dayTypes).toEqual([
    { label: "Work days", ...none, wins: 1 },
    { label: "Days off", ...none, wins: 1, draws: 1 },
  ]);
  expect(timeOfDay).toEqual([
    { label: "Morning (5am–noon)", ...none, draws: 1 },
    { label: "Evening (5pm–10pm)", ...none, losses: 1 },
    { label: "Night (10pm–5am)", ...none, wins: 2 },
  ]);
});

it("counts an opening's variations together for the recap", () => {
  expect(
    favoriteOpening([
      { opening: "French Defense", games: 3, wins: 3 },
      { opening: "Pirc Defense Main Line", games: 2, wins: 1 },
      { opening: "Pirc Defense", games: 2, wins: 0 },
      { opening: null, games: 9, wins: 9 },
    ])
  ).toEqual({ name: "Pirc Defense", games: 4, wins: 1 });
  expect(favoriteOpening([])).toBeNull();
});
