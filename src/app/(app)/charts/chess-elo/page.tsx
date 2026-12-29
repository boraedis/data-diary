import { ChessEloChart } from "@/components/charts/chess-elo-chart";
import { getChessRatings, getChessStatus } from "@/lib/chess/sync";

export const dynamic = "force-dynamic";

export default async function ChessEloChartPage() {
  const [ratings, status] = await Promise.all([getChessRatings(), getChessStatus()]);
  return <ChessEloChart ratings={ratings} connected={status.username !== null} />;
}
