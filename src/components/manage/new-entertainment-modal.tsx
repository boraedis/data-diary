"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { NameCatalogField } from "@/components/entry-forms/name-catalog-field";
import type { EntertainmentCatalogItem } from "@/lib/days";
import type { EntertainmentKindItem } from "@/lib/catalog-admin";

// Kind choices are restricted to custom (non-system) kinds — Movie/TV
// show/Sport/Book/Game each have their own dedicated catalog and entry
// flow (TMDB, Google Books, the sport/league/team hierarchy); creating one
// through this generic modal instead would fragment the data (see the
// entertainmentKinds table comment in schema.ts). The server enforces this
// too (createEntertainmentCatalogEntry in src/lib/days.ts) — filtering the
// dropdown here is just so the rejection never has to happen.
export function NewEntertainmentModal({
  open,
  onClose,
  onCreated,
  kinds,
  onKindCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (item: EntertainmentCatalogItem) => void;
  kinds: EntertainmentKindItem[];
  onKindCreated: (kind: EntertainmentKindItem) => void;
}) {
  const customKinds = kinds.filter((k) => !k.isSystem);
  // By name rather than id so a kind added from "+ New" can be selected
  // before the new row has reached the `kinds` prop; names are unique.
  const [kindName, setKindName] = useState<string | null>(customKinds[0]?.name ?? null);
  const kindId = customKinds.find((k) => k.name === kindName)?.id ?? null;
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setKindName(customKinds[0]?.name ?? null);
    setTitle("");
    setDetail("");
    setError(null);
  }

  async function handleCreate() {
    if (!title.trim() || kindId === null) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/entertainment-catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kindId, title: title.trim(), detail: detail.trim() || null }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to create");
        return;
      }
      onCreated(body as EntertainmentCatalogItem);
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
      title="New entertainment"
    >
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="manage-new-entertainment-kind">Kind</Label>
          <NameCatalogField
            id="manage-new-entertainment-kind"
            value={kindName}
            onChange={setKindName}
            items={customKinds}
            onCreated={(item) => onKindCreated({ ...item, isSystem: false })}
            apiPath="/api/entertainment-kinds"
            modalTitle="New kind"
            emptyLabel="— Select kind —"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="manage-new-entertainment-title">Title</Label>
          <Input
            id="manage-new-entertainment-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="manage-new-entertainment-detail">Detail</Label>
          <Input
            id="manage-new-entertainment-detail"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="year, author, platform…"
          />
        </div>
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
        <Button type="button" onClick={handleCreate} disabled={creating || !title.trim() || kindId === null}>
          {creating ? "Adding…" : "Add"}
        </Button>
      </div>
    </Modal>
  );
}
