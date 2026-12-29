import { notFound } from "next/navigation";
import { TvShowDetail } from "@/components/manage/tvshow-detail";
import { listEntertainmentLocationTypes } from "@/lib/catalog-admin";
import { getTvShowCatalogEntry, getTvShowUsage } from "@/lib/days";

export const dynamic = "force-dynamic";

export default async function ManageTvShowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id)) {
    notFound();
  }

  const show = await getTvShowCatalogEntry(id);
  if (!show) {
    notFound();
    return;
  }
  const [usage, locationTypes] = await Promise.all([getTvShowUsage(id), listEntertainmentLocationTypes()]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8 md:max-w-2xl md:gap-6 md:py-12">
      <TvShowDetail show={show} usage={usage} locationTypes={locationTypes} />
    </main>
  );
}
