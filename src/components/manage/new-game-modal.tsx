"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { GameCategoryFields, type GameCategoryWithSubcategories } from "@/components/entry-forms/game-category-fields";
import type { GameCatalogItem } from "@/lib/days";

/** Same fields as the games entry form's own "+ New game" modal — kept as a
 * separate copy rather than importing that one, since it's private to that
 * file and the entry-form and manage contexts are reasonable to let drift
 * independently (same call already made for people/places/entertainment).
 * The category fields are the exception: they carry real logic, so both use
 * GameCategoryFields (#706). */
export function NewGameModal({
  open,
  onClose,
  onCreated,
  categories,
  onCategoriesChange,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (item: GameCatalogItem) => void;
  categories: GameCategoryWithSubcategories[];
  onCategoriesChange: Dispatch<SetStateAction<GameCategoryWithSubcategories[]>>;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [subtype, setSubtype] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName("");
    setType("");
    setSubtype("");
    setError(null);
  }

  async function handleCreate() {
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), type: type.trim() || null, subtype: subtype.trim() || null }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to create");
        return;
      }
      onCreated(body as GameCatalogItem);
      reset();
      onClose();
    } catch {
      setError("Network error");
    } finally {
      setCreating(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="New game"
    >
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="manage-new-game-name">Name</Label>
          <Input id="manage-new-game-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <GameCategoryFields
          idPrefix="manage-new-game"
          categories={categories}
          onCategoriesChange={onCategoriesChange}
          category={type || null}
          subcategory={subtype || null}
          onChange={(next) => {
            setType(next.category ?? "");
            setSubtype(next.subcategory ?? "");
          }}
        />
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
        <Button type="button" onClick={handleCreate} disabled={creating || !name.trim()}>
          {creating ? "Adding…" : "Add"}
        </Button>
      </div>
    </Modal>
  );
}
