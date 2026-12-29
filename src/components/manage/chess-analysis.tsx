"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GroupByPicker, type GroupByOption } from "@/components/charts/interactive/group-by-picker";
import { gamesIn, scoreOf, type ChessAnalysis, type EndingRow, type TallyRow } from "@/lib/chess/analysis";
import { TIME_CLASS_LABELS } from "@/lib/chess/charts";
import { AREA_TAIL_COLOR, categoricalColor } from "@/lib/viz/color";
import { formatPercent } from "@/lib/viz/format";

// "How you play" on the chess game's page (#715). Plain HTML bars, not a
// chart primitive: every row is a handful of labelled numbers, and the
// numbers are what gets read. Colours match the results chart above.

const RESULT_COLORS = { wins: categoricalColor(0), draws: AREA_TAIL_COLOR, losses: categoricalColor(4) };
/** Below this a percentage says little, so it's dimmed. */
export const FEW_GAMES = 20;
const OPENINGS_SHOWN = 8;

/** A share that rounds to nothing still happened. */
const share = (fraction: number) => (fraction > 0 && fraction < 0.005 ? "<1%" : formatPercent(fraction));

const count = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "game" : "games"}`;

export function Section({
  title,
  note,
  filters,
  empty,
  emptyText = "Not enough games for this yet.",
  children,
}: {
  title: string;
  note?: string;
  filters?: React.ReactNode;
  empty: boolean;
  emptyText?: string;
  children: React.ReactNode;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <div className="flex flex-col gap-3">
          <CardTitle>{title}</CardTitle>
          {filters}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {empty ? <p className="text-sm text-muted-foreground">{emptyText}</p> : children}
        {note && !empty ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </CardContent>
    </Card>
  );
}

/** One group of games: its won/drew/lost split, a headline rate, and how
 * many games that rate rests on. */
export function ResultRow({
  row,
  value,
  marker,
  detail,
}: {
  row: TallyRow;
  value: number;
  marker?: number;
  detail?: string;
}) {
  const games = gamesIn(row);
  const parts = [
    ["Won", row.wins, RESULT_COLORS.wins],
    ["Drew", row.draws, RESULT_COLORS.draws],
    ["Lost", row.losses, RESULT_COLORS.losses],
  ] as const;
  const split = parts.map(([label, n]) => `${label} ${n}`).join(", ");
  return (
    <li className="flex flex-col gap-1" title={split}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{row.label}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {count(games)}
          <span className={`ml-3 inline-block w-10 text-right font-mono text-sm ${games < FEW_GAMES ? "" : "text-foreground"}`}>
            {formatPercent(value)}
          </span>
        </span>
      </div>
      <div className="relative">
        <div role="img" aria-label={split} className="flex h-2 gap-px overflow-hidden rounded-full">
          {parts.map(([label, n, color]) =>
            n > 0 ? <span key={label} style={{ width: `${(100 * n) / games}%`, backgroundColor: color }} /> : null
          )}
        </div>
        {marker !== undefined ? (
          <span
            aria-hidden
            className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded bg-foreground"
            style={{ left: `${100 * marker}%` }}
          />
        ) : null}
      </div>
      {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
    </li>
  );
}

export function WinRateRows({ rows }: { rows: TallyRow[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <ResultRow key={row.label} row={row} value={row.wins / gamesIn(row)} />
      ))}
    </ul>
  );
}

const COLOR_OPTIONS: GroupByOption<"white" | "black">[] = [
  { id: "white", label: "As White" },
  { id: "black", label: "As Black" },
];

function Openings({ analysis }: { analysis: ChessAnalysis }) {
  const [color, setColor] = useState<"white" | "black">("white");
  const [all, setAll] = useState(false);
  const rows = analysis.openings.filter((o) => o.color === color);
  return (
    <Section
      title="Openings"
      filters={<GroupByPicker value={color} onChange={setColor} options={COLOR_OPTIONS} label="Playing" />}
      note="Win rate for each opening, most played first. Variations are grouped together."
      empty={rows.length === 0}
    >
      <WinRateRows rows={all ? rows : rows.slice(0, OPENINGS_SHOWN)} />
      {rows.length > OPENINGS_SHOWN ? (
        <Button type="button" variant="outline" size="xs" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </Button>
      ) : null}
    </Section>
  );
}

function Strength({ analysis }: { analysis: ChessAnalysis }) {
  return (
    <Section
      title="Opponent strength"
      note="Opponent's rating compared with yours, rated games only. The percentage is your score, with a draw worth half. The mark is the score Elo predicts."
      empty={analysis.strength.length === 0}
    >
      <ul className="flex flex-col gap-4">
        {analysis.strength.map((row) => (
          <ResultRow
            key={row.label}
            row={row}
            value={scoreOf(row)}
            marker={row.expected}
            detail={`Elo predicts ${formatPercent(row.expected)}`}
          />
        ))}
      </ul>
    </Section>
  );
}

function EndingList({ title, rows, color }: { title: string; rows: EndingRow[]; color: string }) {
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (total === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm text-muted-foreground">
        {title} ({count(total)})
      </h3>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{r.label}</span>
              <span className="text-xs text-muted-foreground">
                {r.count.toLocaleString("en-US")}
                <span className="ml-3 inline-block w-10 text-right font-mono text-sm text-foreground">
                  {share(r.count / total)}
                </span>
              </span>
            </div>
            <span className="h-2 rounded-full" style={{ width: `${(100 * r.count) / total}%`, backgroundColor: color }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChessAnalysisCards({ analyses }: { analyses: Record<string, ChessAnalysis> }) {
  const [filter, setFilter] = useState("all");
  const options = Object.keys(analyses).map((id) => ({ id, label: id === "all" ? "All" : TIME_CLASS_LABELS[id] }));
  // Two time controls or more, or "All" and the only one say the same thing.
  const choices = options.length > 2 ? options : [];
  const analysis = analyses[filter] ?? analyses.all;
  // Played over days, so there's no clock to run down and no sitting.
  const liveOnly = filter === "daily" ? "This doesn't apply to daily games." : undefined;

  return (
    <>
      <div className="flex flex-col gap-3 pt-2">
        <h2 className="font-heading text-lg font-medium">How you play</h2>
        <GroupByPicker value={filter} onChange={setFilter} options={choices} label="Time control" />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {(["wins", "draws", "losses"] as const).map((key) => (
            <span key={key} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm" style={{ backgroundColor: RESULT_COLORS[key] }} />
              {{ wins: "Won", draws: "Drew", losses: "Lost" }[key]}
            </span>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          From {count(analysis.games)} of standard chess on chess.com. A few points&apos; difference between rows with under
          100 games is usually chance.
        </p>
      </div>
      <Openings analysis={analysis} />
      <Strength analysis={analysis} />
      <Section title="How games end" empty={analysis.games === 0}>
        <EndingList title="When you win" rows={analysis.endings.win} color={RESULT_COLORS.wins} />
        <EndingList title="When you lose" rows={analysis.endings.loss} color={RESULT_COLORS.losses} />
        <EndingList title="When you draw" rows={analysis.endings.draw} color={RESULT_COLORS.draws} />
      </Section>
      <Section
        title="Time pressure"
        note="Win rate by how much of your starting time was left at the end. Losing on time counts as none left. Long games use more clock, so this isn't only about rushing."
        empty={analysis.clock.length === 0}
        emptyText={liveOnly}
      >
        <WinRateRows rows={analysis.clock} />
      </Section>
      <Section
        title="Losing streaks"
        note="Win rate right after a win or a run of losses, with no more than 30 minutes between games."
        empty={analysis.streaks.length === 0}
        emptyText={liveOnly}
      >
        <WinRateRows rows={analysis.streaks} />
      </Section>
      <Section
        title="Games in one sitting"
        note="Win rate by how far into a sitting the game was. A break of over 30 minutes starts a new one."
        empty={analysis.sitting.length === 0}
        emptyText={liveOnly}
      >
        <WinRateRows rows={analysis.sitting} />
      </Section>
    </>
  );
}
