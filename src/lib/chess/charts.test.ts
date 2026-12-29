import { describe, expect, it } from "vitest";
import { buildCalendarDays, buildRatingLines, buildResultPoints, filterResults, type ChessResultDay } from "./charts";
import { toDateString } from "@/lib/date";

const rating = (date: string, close: number, high = close, timeClass = "blitz") => ({ date, timeClass, close, high });
const result = (date: string, wins: number, losses: number, draws = 0, timeClass = "blitz"): ChessResultDay => ({
  date,
  timeClass,
  wins,
  losses,
  draws,
});

describe("buildRatingLines", () => {
  it("marks a peak reached mid-day at its real value, then the day's finish", () => {
    const [line] = buildRatingLines([rating("2026-01-01", 1000), rating("2026-01-02", 1010, 1040), rating("2026-01-03", 1020)]);
    expect(line.peak).toEqual({ date: "2026-01-02", rating: 1040 });
    expect(line.points.map((p) => [toDateString(p.x), p.y, p.isPeak])).toEqual([
      ["2026-01-01", 1000, false],
      ["2026-01-02", 1040, true],
      ["2026-01-02", 1010, false],
      ["2026-01-03", 1020, false],
    ]);
    expect(line.points[1].x < line.points[2].x).toBe(true);
  });

  it("keeps the first day a tied peak was reached, and one line per time control", () => {
    const lines = buildRatingLines([
      rating("2026-01-01", 900, 900, "rapid"),
      rating("2026-01-01", 1000),
      rating("2026-01-02", 1000),
    ]);
    expect(lines.map((l) => [l.timeClass, l.peak.date, l.points.length])).toEqual([
      ["blitz", "2026-01-01", 2],
      ["rapid", "2026-01-01", 1],
    ]);
  });
});

describe("buildCalendarDays", () => {
  const results = [result("2026-01-02", 1, 0, 1), result("2026-01-01", 3, 1), result("2026-01-02", 0, 2, 0, "bullet")];

  it("adds up a day across time controls", () => {
    expect(buildCalendarDays(results, "games")).toEqual([
      { date: "2026-01-01", value: 4 },
      { date: "2026-01-02", value: 4 },
    ]);
    expect(buildCalendarDays(results, "winRate").map((d) => d.value)).toEqual([75, 25]);
  });

  it("can be narrowed to one time control", () => {
    expect(buildCalendarDays(filterResults(results, "bullet"), "games")).toEqual([{ date: "2026-01-02", value: 2 }]);
  });
});

describe("buildResultPoints", () => {
  it("shows a month without games as zero, not a slope between its neighbours", () => {
    const points = buildResultPoints([result("2026-03-05", 1, 0), result("2026-01-10", 2, 1, 1), result("2026-01-20", 1, 0)], "month");
    expect(points.map((p) => [toDateString(p.x), p.values])).toEqual([
      ["2026-01-01", { win: 3, draw: 1, loss: 1 }],
      ["2026-02-01", { win: 0, draw: 0, loss: 0 }],
      ["2026-03-01", { win: 1, draw: 0, loss: 0 }],
    ]);
  });

  it("is empty without games", () => {
    expect(buildResultPoints([], "week")).toEqual([]);
  });
});
