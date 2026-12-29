import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchChessMonth, fetchChessMonths, fetchChessUsername } from "./chesscom";

const reply = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
afterEach(() => vi.unstubAllGlobals());

describe("a 404 from chess.com", () => {
  it("only means a wrong username when looking up the account", async () => {
    reply(404, { code: 0 });
    await expect(fetchChessUsername("me")).rejects.toThrow("No chess.com account with that username");
    await expect(fetchChessMonths("me")).rejects.toThrow("didn't return your list of games");
    await expect(fetchChessMonth("me", "2024/01")).resolves.toBeNull();
  });

  it("isn't confused with an outage, which must stop the sync", async () => {
    reply(503, {});
    await expect(fetchChessMonth("me", "2024/01")).rejects.toThrow("503");
  });
});
