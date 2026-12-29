"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/** Fetches new chess.com games when a page that shows them opens, then
 * refreshes the page's server data if there were any (client state, such as
 * a half-filled form, survives that). The server skips the request to
 * chess.com when it synced recently, so this is cheap to mount anywhere. */
export function useChessSync(connected: boolean) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingMonths, setMissingMonths] = useState<string[]>([]);
  const started = useRef(false);

  const sync = useCallback(
    async (force = false) => {
      setSyncing(true);
      setError(null);
      try {
        const res = await fetch("/api/chess/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, force }),
        });
        const body = await res.json();
        if (!res.ok) {
          setError(typeof body?.error === "string" ? body.error : "Sync failed");
          return;
        }
        setMissingMonths(body.missingMonths ?? []);
        if (force || body.added > 0) router.refresh();
      } catch {
        setError("Network error");
      } finally {
        setSyncing(false);
      }
    },
    [router]
  );

  useEffect(() => {
    if (!connected || started.current) return;
    started.current = true;
    // Deferred: setting state directly in an effect body forces a second
    // synchronous render.
    queueMicrotask(() => void sync());
  }, [connected, sync]);

  return { sync, syncing, error, missingMonths };
}
