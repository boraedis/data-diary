import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { SportsLeagueTypesManageList } from "@/components/manage/sports-league-types-manage-list";
import { listSportsLeagueTypes } from "@/lib/catalog-admin";

export const dynamic = "force-dynamic";

export default async function ManageSportsLeagueTypesPage() {
  const leagueTypes = await listSportsLeagueTypes();

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8 md:max-w-2xl md:gap-6 md:py-12">
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-2xl font-medium tracking-tight md:text-3xl">League types</h1>
        <Link href="/manage/entertainment/sports" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Sports
        </Link>
      </div>
      <SportsLeagueTypesManageList initial={leagueTypes} />
    </main>
  );
}
