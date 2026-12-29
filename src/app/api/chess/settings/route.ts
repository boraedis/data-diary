import { NextResponse } from "next/server";
import { ChesscomError } from "@/lib/chess/chesscom";
import { connectChess, getChessStatus } from "@/lib/chess/sync";

export const dynamic = "force-dynamic";

// PUT, not POST: one record that always exists in effect, same as
// /api/profile/settings.
export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { username, gameId } = (body ?? {}) as { username?: unknown; gameId?: unknown };
  const name = typeof username === "string" ? username.trim() : "";
  if (!/^[\w-]{1,50}$/.test(name)) {
    return NextResponse.json({ error: "Enter a chess.com username" }, { status: 400 });
  }
  if (!Number.isInteger(gameId)) {
    return NextResponse.json({ error: "Invalid game" }, { status: 400 });
  }
  try {
    await connectChess(name, gameId as number);
    return NextResponse.json(await getChessStatus());
  } catch (error) {
    if (error instanceof ChesscomError) return NextResponse.json({ error: error.message }, { status: 422 });
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}
