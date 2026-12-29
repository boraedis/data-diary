import { notFound } from "next/navigation";
import { SportsLeagueTypeDetail } from "@/components/manage/sports-league-type-detail";
import { getSportsLeagueType, getSportsLeagueTypeUsage } from "@/lib/catalog-admin";

export const dynamic = "force-dynamic";

export default async function ManageSportsLeagueTypePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id)) {
    notFound();
  }

  const leagueType = await getSportsLeagueType(id);
  if (!leagueType) {
    notFound();
    return;
  }
  const usage = await getSportsLeagueTypeUsage(id);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8 md:max-w-2xl md:gap-6 md:py-12">
      <SportsLeagueTypeDetail leagueType={leagueType} usage={usage} />
    </main>
  );
}
