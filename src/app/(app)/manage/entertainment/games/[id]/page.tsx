import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ChessAnalysisCards } from "@/components/manage/chess-analysis";
import { ChessCharts } from "@/components/manage/chess-charts";
import { ChessDiaryCards } from "@/components/manage/chess-diary";
import { ChessConnectCard } from "@/components/manage/chess-connect-card";
import { GameDetail } from "@/components/manage/game-detail";
import { getGameCatalogEntry, getGameUsage } from "@/lib/days";
import { listGameCategories } from "@/lib/catalog-admin";
import { getChessAnalysis, getChessChartData, getChessStatus } from "@/lib/chess/sync";

export const dynamic = "force-dynamic";

async function ChessAnalysisSection() {
  return <ChessAnalysisCards analyses={await getChessAnalysis()} />;
}

export default async function ManageGamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id)) {
    notFound();
  }

  const game = await getGameCatalogEntry(id);
  if (!game) {
    notFound();
    return;
  }
  const [usage, categories, chess] = await Promise.all([getGameUsage(id), listGameCategories(), getChessStatus()]);
  const showChess = chess.gameId === null ? /chess/i.test(game.name) : chess.gameId === id;
  const chessCharts = chess.gameId === id && chess.gameCount > 0 ? await getChessChartData() : null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8 md:max-w-2xl md:gap-6 md:py-12">
      <GameDetail game={game} usage={usage} categories={categories} />
      {chessCharts ? <ChessCharts data={chessCharts} /> : null}
      {chessCharts ? (
        // Reads the whole history, so it streams in after the page.
        <Suspense fallback={<p className="text-sm text-muted-foreground">Working out how you play…</p>}>
          <ChessAnalysisSection />
        </Suspense>
      ) : null}
      {/* Keyed so games brought in by a sync show up here too. */}
      {chessCharts ? <ChessDiaryCards key={chess.gameCount} /> : null}
      {showChess ? <ChessConnectCard gameId={id} status={chess} /> : null}
    </main>
  );
}
