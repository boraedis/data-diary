"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CatalogBrowser } from "@/components/manage/catalog-browser";
import { NewSportsLeagueTypeModal } from "@/components/manage/new-sports-league-type-modal";
import type { SportsLeagueTypeItem } from "@/lib/catalog-admin";
import type { SearchItem } from "@/components/entry-forms/search-panel";

function toSearchItem(item: SportsLeagueTypeItem): SearchItem {
  return { id: item.id, primary: item.name };
}

export function SportsLeagueTypesManageList({ initial }: { initial: SportsLeagueTypeItem[] }) {
  const [items, setItems] = useState(initial);
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <CatalogBrowser
        items={items.map(toSearchItem)}
        basePath="/manage/entertainment/sports/league-types"
        placeholder="Search league types…"
        emptyMessage="No league types yet."
        trailingAction={
          <Button type="button" variant="outline" className="shrink-0" onClick={() => setModalOpen(true)}>
            + New league type
          </Button>
        }
      />
      <NewSportsLeagueTypeModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(item) => setItems((prev) => [...prev, item].sort((a, b) => a.name.localeCompare(b.name)))}
      />
    </div>
  );
}
