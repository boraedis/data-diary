// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GamesSection, type GameRow } from "./games-section";
import type { ChessDay } from "@/lib/chess/sync";

// Chess.com stats on day entry (#713). jsdom: wiring, not appearance.

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const fetchMock = vi.fn(async () => Response.json({ added: 0 }));
beforeEach(() => {
  refresh.mockClear();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const summary = { games: 2, wins: 1, losses: 1, draws: 0, minutes: 12, ratings: [{ timeClass: "blitz", before: 1010, after: 1012 }] };
const TEXT = "Chess.com: 2 games · 1W 1L · Blitz 1010 → 1012";
const row = (gameId: number, durationMinutes = 30): GameRow => ({ gameId, durationMinutes, deviceType: null, locationType: "Home" });

function show(rows: GameRow[], chessDay: ChessDay | null) {
  const onRowsChange = vi.fn();
  render(
    <GamesSection
      catalog={[{ id: 1, name: "Chess", type: null, subtype: null }, { id: 2, name: "Go", type: null, subtype: null }]}
      categories={[]}
      deviceTypes={[]}
      locationTypes={[{ id: 1, name: "Home" }]}
      onLocationTypeCreated={() => {}}
      rows={rows}
      onRowsChange={onRowsChange}
      pendingOpen={null}
      chessDay={chessDay}
    />
  );
  return onRowsChange;
}

it("shows the stats on one Chess entry only, leaving an in-person one plain", () => {
  show([row(2), row(1), row(1, 60)], { gameId: 1, connected: false, summary });
  expect(screen.getAllByText(TEXT)).toHaveLength(1);
  expect(screen.queryByText("+ Add entry")).toBeNull();
});

it("shows nothing on a Chess entry when no chess.com games were played", () => {
  show([row(1)], { gameId: 1, connected: false, summary: null });
  expect(screen.queryByText(/Chess\.com/)).toBeNull();
});

it("offers to add an entry and fill in the time, without doing either itself", () => {
  const onRowsChange = show([], { gameId: 1, connected: false, summary });
  expect(onRowsChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("+ Add entry"));
  fireEvent.click(screen.getByText("Use 12 min"));
  fireEvent.change(document.getElementById("game-detail-location")!, { target: { value: "Home" } });
  fireEvent.click(screen.getByText("Save"));
  expect(onRowsChange).toHaveBeenCalledWith([row(1, 12)]);
});

it("syncs on open only when connected, and refreshes only when games arrived", async () => {
  show([], { gameId: 1, connected: false, summary: null });
  await Promise.resolve();
  expect(fetchMock).not.toHaveBeenCalled();

  fetchMock.mockResolvedValueOnce(Response.json({ added: 3 }));
  show([], { gameId: 1, connected: true, summary: null });
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("keeps working when chess.com can't be reached", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: "Couldn't reach chess.com" }, { status: 502 }));
  show([row(1)], { gameId: 1, connected: true, summary: null });
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.getByText("Chess")).toBeTruthy();
});
