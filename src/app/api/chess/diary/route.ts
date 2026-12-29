import { NextResponse } from "next/server";
import { isValidTimeZone } from "@/lib/chess/chesscom";
import { getChessDiary } from "@/lib/chess/sync";

export const dynamic = "force-dynamic";

/** A route and not part of the page, because time of day needs the
 * visitor's time zone, which the server doesn't know when it renders. */
export async function GET(request: Request) {
  const timeZone = new URL(request.url).searchParams.get("timeZone");
  if (!isValidTimeZone(timeZone)) return NextResponse.json({ error: "Invalid timezone" }, { status: 400 });
  return NextResponse.json(await getChessDiary(timeZone));
}
