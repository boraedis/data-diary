"use client";

import { useEffect, useState } from "react";
import { FEW_GAMES, ResultRow, Section, WinRateRows } from "@/components/manage/chess-analysis";
import { gamesIn } from "@/lib/chess/analysis";
import type { ChessDiary, HappinessRow } from "@/lib/chess/diary";
import { categoricalColor } from "@/lib/viz/color";

/** The same slot happiness has on Work vs. Happiness, and none of the
 * won/drew/lost colors above. */
const HAPPINESS_COLOR = categoricalColor(3);

function HappinessRows({ rows }: { rows: HappinessRow[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map(({ label, days, mean, low, high }) => (
        <li key={label} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span>{label}</span>
            <span className="text-xs text-muted-foreground">
              {days.toLocaleString("en-US")} {days === 1 ? "day" : "days"}
              <span className={`ml-3 inline-block w-10 text-right font-mono text-sm ${days < FEW_GAMES ? "" : "text-foreground"}`}>
                {Math.round(mean)}%
              </span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-full rounded-full" style={{ width: `${mean}%`, backgroundColor: HAPPINESS_COLOR }} />
          </div>
          {days > 1 ? (
            <span className="text-xs text-muted-foreground">
              Likely range {Math.round(low)}–{Math.round(high)}%
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Chess next to the rest of the diary (#716), on the chess game's page. */
export function ChessDiaryCards() {
  const [diary, setDiary] = useState<ChessDiary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    fetch(`/api/chess/diary?${new URLSearchParams({ timeZone })}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(setDiary)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <div className="flex flex-col gap-3 pt-2">
        <h2 className="font-heading text-lg font-medium">Chess and your days</h2>
        <p className="text-xs text-muted-foreground">
          Live chess.com games next to what you logged that day. These are links, not causes, and chess.com matches you
          with players near your level, which keeps win rates close to 50%.
        </p>
        {!diary ? (
          <p className="text-sm text-muted-foreground">{failed ? "Couldn't load this. Try reloading the page." : "Loading…"}</p>
        ) : null}
      </div>
      {diary ? (
        <>
          <Section
            title="Sleep the night before"
            note="Win rate by how long you slept before playing. Games after midnight count toward the sleep before them. Accuracy only covers games you had chess.com analyze."
            empty={diary.sleep.length === 0}
          >
            <ul className="flex flex-col gap-3">
              {diary.sleep.map((row) => (
                <ResultRow
                  key={row.label}
                  row={row}
                  value={row.wins / gamesIn(row)}
                  detail={
                    row.accuracy === null
                      ? undefined
                      : `Accuracy ${row.accuracy.toFixed(1)}% in ${row.analyzed.toLocaleString("en-US")} analyzed ${row.analyzed === 1 ? "game" : "games"}`
                  }
                />
              ))}
            </ul>
          </Section>
          <Section
            title="Happiness on chess days"
            note="Average happiness on days you played, in person included, and days you didn't since your first game."
            empty={diary.playedHappiness.length < 2}
          >
            <HappinessRows rows={diary.playedHappiness} />
          </Section>
          <Section
            title="Happiness on winning and losing days"
            note="Average happiness on days you won more games than you lost, and the reverse."
            empty={diary.resultHappiness.length < 2}
          >
            <HappinessRows rows={diary.resultHappiness} />
          </Section>
          <Section
            title="Work days and days off"
            note="Win rate by the type of day. Days off include vacation. Travel, sick and jobless days are left out."
            empty={diary.dayTypes.length < 2}
          >
            <WinRateRows rows={diary.dayTypes} />
          </Section>
          <Section
            title="Time of day"
            note="Win rate by when the game started, in your current time zone, so games from a trip can land in the wrong part of the day."
            empty={diary.timeOfDay.length === 0}
          >
            <WinRateRows rows={diary.timeOfDay} />
          </Section>
        </>
      ) : null}
    </>
  );
}
