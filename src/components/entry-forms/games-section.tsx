"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { DurationInput } from "@/components/ui/duration-input";
import { GameCategoryFields, type GameCategoryWithSubcategories } from "@/components/entry-forms/game-category-fields";
import { NameCatalogField } from "@/components/entry-forms/name-catalog-field";
import { usePendingOpenMatch, type PendingOpen } from "@/lib/use-pending-open";
import type { EntertainmentLocationTypeItem, GameDeviceTypeItem } from "@/lib/catalog-admin";
import type { GameCatalogItem } from "@/lib/days";
import { addToCatalog } from "@/lib/catalog-list";

export type GameRow = {
  gameId: number;
  durationMinutes: number | null;
  deviceType: string | null;
  locationType: string | null;
};

/** "+ New game" catalog-creation modal — name plus an optional category/
 * subcategory, picked from (or added to) the real catalogs via the
 * GameCategoryFields every game form shares (#706). */
function NewGameModal({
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
          <Label htmlFor="new-game-name">Name</Label>
          <Input id="new-game-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <GameCategoryFields
          idPrefix="new-game"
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

/** The "log this session" modal — duration, device type, and where (issue
 * #68), same baseline shape as EntertainmentDetailModal in
 * other-entertainment-section.tsx. */
function GameSessionDetailModal({
  open,
  game,
  initial,
  deviceTypes,
  onDeviceTypeCreated,
  locationTypes,
  onLocationTypeCreated,
  onClose,
  onSave,
}: {
  open: boolean;
  game: GameCatalogItem | null;
  initial: Omit<GameRow, "gameId"> | null;
  deviceTypes: GameDeviceTypeItem[];
  onDeviceTypeCreated: (item: GameDeviceTypeItem) => void;
  locationTypes: EntertainmentLocationTypeItem[];
  onLocationTypeCreated: (item: EntertainmentLocationTypeItem) => void;
  onClose: () => void;
  onSave: (value: Omit<GameRow, "gameId">) => void;
}) {
  const [durationMinutes, setDurationMinutes] = useState<number | null>(initial?.durationMinutes ?? null);
  const [deviceType, setDeviceType] = useState(initial?.deviceType ?? "");
  const [locationType, setLocationType] = useState(initial?.locationType ?? "");

  return (
    <Modal open={open} onClose={onClose} title={game?.name ?? ""}>
      {game ? (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            {[game.type, game.subtype].filter(Boolean).join(" · ") || null}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="game-detail-duration">Time played</Label>
            <DurationInput id="game-detail-duration" totalMinutes={durationMinutes} onChange={setDurationMinutes} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="game-detail-device-type">Device type</Label>
            <NameCatalogField
              id="game-detail-device-type"
              value={deviceType || null}
              onChange={(value) => setDeviceType(value ?? "")}
              items={deviceTypes}
              onCreated={onDeviceTypeCreated}
              apiPath="/api/game-device-types"
              modalTitle="New device type"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="game-detail-location">Where</Label>
            <NameCatalogField
              id="game-detail-location"
              value={locationType || null}
              onChange={(value) => setLocationType(value ?? "")}
              items={locationTypes}
              onCreated={onLocationTypeCreated}
              apiPath="/api/entertainment-location-types"
              modalTitle="New location type"
            />
          </div>
          <Button
            type="button"
            disabled={!locationType.trim() || durationMinutes === null}
            onClick={() =>
              onSave({
                durationMinutes,
                deviceType: deviceType.trim() || null,
                locationType: locationType.trim() || null,
              })
            }
          >
            Save
          </Button>
        </div>
      ) : null}
    </Modal>
  );
}

/** An already-cataloged game is picked via the shared top-level unified
 * search in entertainment-day-form.tsx (same as every other kind there) —
 * this section only owns "+ New game" for a genuinely new one, matching
 * other-entertainment-section.tsx's shape (issue #68). */
export function GamesSection({
  catalog,
  categories: initialCategories,
  deviceTypes: initialDeviceTypes,
  locationTypes,
  onLocationTypeCreated,
  rows,
  onRowsChange,
  pendingOpen,
}: {
  catalog: GameCatalogItem[];
  categories: GameCategoryWithSubcategories[];
  deviceTypes: GameDeviceTypeItem[];
  locationTypes: EntertainmentLocationTypeItem[];
  onLocationTypeCreated: (item: EntertainmentLocationTypeItem) => void;
  rows: GameRow[];
  onRowsChange: (rows: GameRow[]) => void;
  pendingOpen: PendingOpen;
}) {
  const [items, setItems] = useState<GameCatalogItem[]>(catalog);
  const [categories, setCategories] = useState(initialCategories);
  const [deviceTypes, setDeviceTypes] = useState<GameDeviceTypeItem[]>(initialDeviceTypes);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [detail, setDetail] = useState<{ game: GameCatalogItem; editIndex: number | null } | null>(null);

  const editingRow = detail?.editIndex !== null && detail?.editIndex !== undefined ? rows[detail.editIndex] : null;

  const pendingGameId = usePendingOpenMatch(pendingOpen, "game");
  if (pendingGameId !== null) {
    const game = items.find((g) => g.id === pendingGameId);
    if (game) setDetail({ game, editIndex: null });
  }

  function handleCreated(item: GameCatalogItem) {
    setItems((prev) => addToCatalog(prev, item));
    setDetail({ game: item, editIndex: null });
  }

  function handleDeviceTypeCreated(item: GameDeviceTypeItem) {
    setDeviceTypes((prev) => addToCatalog(prev, item));
  }

  function openForEdit(index: number) {
    const row = rows[index];
    const game = items.find((g) => g.id === row.gameId);
    if (!game) return;
    setDetail({ game, editIndex: index });
  }

  function saveDetail(value: Omit<GameRow, "gameId">) {
    if (!detail) return;
    if (detail.editIndex !== null) {
      const next = [...rows];
      next[detail.editIndex] = { gameId: detail.game.id, ...value };
      onRowsChange(next);
    } else {
      onRowsChange([...rows, { gameId: detail.game.id, ...value }]);
    }
    setDetail(null);
  }

  function removeRow(index: number) {
    onRowsChange(rows.filter((_, i) => i !== index));
  }

  return (
    <Card size="sm">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Games</CardTitle>
          <Button type="button" variant="outline" size="xs" onClick={() => setNewModalOpen(true)}>
            + New game
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">None logged yet.</p> : null}
        {rows.map((row, i) => {
          const game = items.find((g) => g.id === row.gameId);
          return (
            <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
              <button type="button" onClick={() => openForEdit(i)} className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm">{game?.name ?? "Unknown"}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {row.durationMinutes ? `${row.durationMinutes} min` : null}
                  {row.deviceType ? ` · ${row.deviceType}` : ""}
                  {row.locationType ? ` · ${row.locationType}` : ""}
                </p>
              </button>
              <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove" onClick={() => removeRow(i)}>
                &times;
              </Button>
            </div>
          );
        })}
      </CardContent>

      <NewGameModal
        open={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        onCreated={handleCreated}
        categories={categories}
        onCategoriesChange={setCategories}
      />

      <GameSessionDetailModal
        key={detail ? `${detail.game.id}-${detail.editIndex ?? "new"}` : "closed"}
        open={detail !== null}
        game={detail?.game ?? null}
        initial={editingRow ?? null}
        deviceTypes={deviceTypes}
        onDeviceTypeCreated={handleDeviceTypeCreated}
        locationTypes={locationTypes}
        onLocationTypeCreated={onLocationTypeCreated}
        onClose={() => setDetail(null)}
        onSave={saveDetail}
      />
    </Card>
  );
}
