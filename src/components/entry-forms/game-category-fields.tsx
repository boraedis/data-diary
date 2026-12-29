"use client";

import type { Dispatch, SetStateAction } from "react";
import { Label } from "@/components/ui/label";
import { NameCatalogField } from "@/components/entry-forms/name-catalog-field";
import { addToCatalog } from "@/lib/catalog-list";
import type { GameCategoryItem, GameSubcategoryItem } from "@/lib/catalog-admin";

export type GameCategoryWithSubcategories = GameCategoryItem & { subcategories: GameSubcategoryItem[] };

/** Category + subcategory selects for a game, each with "+ New" (#706). One
 * component for all three game forms (day entry's and Manage's "+ New game",
 * and Manage's edit), which were separate free-text copies that let a typo
 * become a category nothing else knew about.
 *
 * Subcategory only offers the chosen category's own, and changing category
 * clears it, same as places. The caller owns `categories` as state so a value
 * added here is still offered the next time the form opens. */
export function GameCategoryFields({
  idPrefix,
  categories,
  onCategoriesChange,
  category,
  subcategory,
  onChange,
}: {
  idPrefix: string;
  categories: GameCategoryWithSubcategories[];
  onCategoriesChange: Dispatch<SetStateAction<GameCategoryWithSubcategories[]>>;
  category: string | null;
  subcategory: string | null;
  onChange: (value: { category: string | null; subcategory: string | null }) => void;
}) {
  // Null for a saved category that isn't in the catalog too: there's no
  // parent row to list or create subcategories under. The saved values still
  // show, since NameCatalogField keeps an unlisted one.
  const selected = categories.find((c) => c.name === category) ?? null;

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-category`}>Category</Label>
        <NameCatalogField
          id={`${idPrefix}-category`}
          value={category}
          onChange={(next) => onChange({ category: next, subcategory: next === category ? subcategory : null })}
          items={categories}
          onCreated={(item) =>
            // An existing category comes back without its subcategories, but
            // addToCatalog keeps the row already in the list.
            onCategoriesChange((prev) => addToCatalog(prev, { ...item, subcategories: [] }))
          }
          apiPath="/api/game-categories"
          modalTitle="New category"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-subcategory`}>Subcategory</Label>
        <NameCatalogField
          id={`${idPrefix}-subcategory`}
          value={subcategory}
          onChange={(next) => onChange({ category, subcategory: next })}
          items={selected?.subcategories ?? []}
          onCreated={(item) => {
            if (!selected) return;
            const categoryId = selected.id;
            onCategoriesChange((prev) =>
              prev.map((c) =>
                c.id === categoryId ? { ...c, subcategories: addToCatalog(c.subcategories, { ...item, categoryId }) } : c
              )
            );
          }}
          apiPath={`/api/game-categories/${selected?.id}/subcategories`}
          modalTitle={selected ? `New ${selected.name} subcategory` : "New subcategory"}
          emptyLabel={selected ? "None" : "— Select a category first —"}
          disabled={!selected}
        />
      </div>
    </>
  );
}
