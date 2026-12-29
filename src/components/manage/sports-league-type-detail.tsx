"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DeleteCatalogItem } from "@/components/manage/delete-catalog-item";
import type { SportsLeagueTypeItem, SportsLeagueTypeUsage } from "@/lib/catalog-admin";

export function SportsLeagueTypeDetail({
  leagueType: initial,
  usage,
}: {
  leagueType: SportsLeagueTypeItem;
  usage: SportsLeagueTypeUsage;
}) {
  const router = useRouter();
  const [leagueType, setGameType] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(initial.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cancelEdit() {
    setName(leagueType.name);
    setError(null);
    setEditing(false);
  }

  async function handleSave() {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/sports-league-types/${leagueType.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to save");
        return;
      }
      setGameType(body as SportsLeagueTypeItem);
      setEditing(false);
      router.refresh();
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <Link
          href="/manage/entertainment/sports/league-types"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          &larr; League types
        </Link>
      </div>

      <Card size="sm">
        <CardHeader>
          <CardTitle>{editing ? "Edit league type" : leagueType.name}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {editing ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="sports-league-type-name">Name</Label>
                <Input id="sports-league-type-name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <p className="text-xs text-muted-foreground">
                Renaming doesn&rsquo;t update leagues that already carry the old name — edit the league&rsquo;s own
                Type field to change that.
              </p>
              {error ? <span className="text-sm text-destructive">{error}</span> : null}
              <div className="flex gap-2">
                <Button type="button" onClick={handleSave} disabled={saving}>
                  {saving ? "Saving…" : "Save"}
                </Button>
                <Button type="button" variant="outline" onClick={cancelEdit} disabled={saving}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Leagues</dt>
                <dd>{usage.leagueCount}</dd>
              </dl>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(true)}>
                  Edit
                </Button>
                <DeleteCatalogItem
                  itemLabel={leagueType.name}
                  isBlocked={usage.leagueCount > 0}
                  afterDeleteHref="/manage/entertainment/sports/league-types"
                  onDelete={async () => {
                    const res = await fetch(`/api/sports-league-types/${leagueType.id}`, { method: "DELETE" });
                    if (!res.ok) throw new Error("Failed to delete");
                  }}
                  blockedContent={
                    <p>
                      {usage.leagueCount === 1 ? "1 league still uses" : `${usage.leagueCount} leagues still use`} this
                      league type.
                    </p>
                  }
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Leagues</CardTitle>
        </CardHeader>
        <CardContent className="flex max-h-96 flex-col gap-2 overflow-y-auto">
          {usage.leagues.length === 0 ? <p className="text-sm text-muted-foreground">No leagues use this yet.</p> : null}
          {usage.leagues.map((league) => (
            <Link
              key={league.id}
              href={`/manage/entertainment/sports/leagues/${league.id}`}
              className="rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:bg-accent"
            >
              {league.name}
            </Link>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
