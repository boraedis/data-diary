import { NextResponse } from "next/server";
import { ChesscomError, isValidTimeZone } from "@/lib/chess/chesscom";
import { syncChess } from "@/lib/chess/sync";

export const dynamic = "force-dynamic";
// The first sync fetches years of monthly archives one at a time.
export const maxDuration = 300;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { timeZone, force } = (body ?? {}) as { timeZone?: unknown; force?: unknown };
  if (!isValidTimeZone(timeZone)) {
    return NextResponse.json({ error: "Invalid timezone" }, { status: 400 });
  }
  try {
    return NextResponse.json(await syncChess(timeZone, { force: force === true }));
  } catch (error) {
    if (error instanceof ChesscomError) return NextResponse.json({ error: error.message }, { status: 502 });
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}
