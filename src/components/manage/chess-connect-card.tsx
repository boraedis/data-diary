"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useChessSync } from "@/hooks/use-chess-sync";
import { formatDate } from "@/lib/viz/format";
import type { ChessStatus } from "@/lib/chess/sync";

/** Connects a game in the catalog to a chess.com account (#713). The page
 * only renders this for the connected game, or for one that looks like
 * chess while nothing is connected. */
export function ChessConnectCard({ gameId, status }: { gameId: number; status: ChessStatus }) {
  const router = useRouter();
  const connected = status.username !== null && status.gameId === gameId;
  const { sync, syncing, error: syncError, missingMonths } = useChessSync(connected);
  const [editing, setEditing] = useState(false);
  const [username, setUsername] = useState(status.username ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConnect() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/chess/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), gameId }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to save");
        return;
      }
      setEditing(false);
      router.refresh();
      void sync(true);
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  }

  const showForm = !connected || editing;
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Chess.com</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {showForm ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="chess-username">Username</Label>
              <Input id="chess-username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
            </div>
            <p className="text-xs text-muted-foreground">
              {connected
                ? "Switching accounts replaces the imported games."
                : "Imports your games and shows each day's on its Chess entry."}
            </p>
            <div className="flex gap-2">
              <Button type="button" onClick={handleConnect} disabled={saving || syncing || !username.trim()}>
                {saving ? "Checking…" : connected ? "Save" : "Connect"}
              </Button>
              {editing ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => {
                    setUsername(status.username ?? "");
                    setError(null);
                    setEditing(false);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Username</dt>
              <dd>{status.username}</dd>
              <dt className="text-muted-foreground">Games imported</dt>
              <dd>{status.gameCount.toLocaleString("en-US")}</dd>
            </dl>
            <p className="text-xs text-muted-foreground">New games can take up to a day to appear on chess.com&apos;s side.</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => void sync(true)} disabled={syncing}>
                {syncing ? "Syncing…" : "Sync now"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditing(true)} disabled={syncing}>
                Change
              </Button>
            </div>
          </>
        )}
        {syncing && status.gameCount === 0 ? (
          <p className="text-sm text-muted-foreground">Importing your history. This can take a few minutes.</p>
        ) : null}
        {missingMonths.length > 0 && !syncing ? (
          <p className="text-xs text-muted-foreground">
            Chess.com couldn&apos;t return your games for{" "}
            {missingMonths.map((m) => formatDate(`${m.replace("/", "-")}-01`, "monthYear")).join(", ")}. Everything else is
            synced, and the next sync tries again.
          </p>
        ) : null}
        {error || syncError ? <span className="text-sm text-destructive">{error ?? syncError}</span> : null}
      </CardContent>
    </Card>
  );
}
