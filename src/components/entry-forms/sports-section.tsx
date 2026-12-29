"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { DurationInput } from "@/components/ui/duration-input";
import { NameCatalogField } from "@/components/entry-forms/name-catalog-field";
import { usePendingOpenMatch, type PendingOpen } from "@/lib/use-pending-open";
import type { EntertainmentLocationTypeItem, SportsDivisionItem, SportsGameTypeItem, SportsLeagueTypeItem, SportsSeasonItem } from "@/lib/catalog-admin";
import type { SportCatalogItem, SportsLeagueItem, SportsTeamItem } from "@/lib/days";
import { addToCatalog, addToScopedCatalog } from "@/lib/catalog-list";
import { formatMatchup } from "@/lib/sports-matchup";
import { compareSeasonsNewestFirst, latestSeasonName } from "@/lib/sports-season";

// The nested shape GET /api/sports actually returns — leagues and teams
// hydrated onto each sport so the picker cascade (sport -> league -> team)
// never needs a second round trip.
export type SportsCatalogEntry = SportCatalogItem & { leagues: SportsLeagueItem[]; teams: SportsTeamItem[] };

export type SportsRow = {
  sportId: number;
  leagueId: number | null;
  season: string | null;
  gameType: string | null;
  homeTeamId: number | null;
  awayTeamId: number | null;
  watchedLive: boolean;
  durationMinutes: number | null;
  locationType: string | null;
};

// Home/away team options grouped by league (issue #61) — the currently
// selected league's teams first (unlabeled, since that's the group you're
// actually choosing from), then every other league as its own labeled
// group (alphabetical), then any team with no league last.
function groupTeamsByLeague(teams: SportsTeamItem[], leagues: SportsLeagueItem[], selectedLeagueId: number | null) {
  const byLeague = new Map<number | null, SportsTeamItem[]>();
  for (const t of teams) {
    const list = byLeague.get(t.leagueId) ?? [];
    list.push(t);
    byLeague.set(t.leagueId, list);
  }
  const sortedLeagues = [...leagues].sort((a, b) => a.name.localeCompare(b.name));
  const otherLeagues = sortedLeagues.filter((l) => l.id !== selectedLeagueId);
  const selectedLeague = sortedLeagues.find((l) => l.id === selectedLeagueId) ?? null;
  return {
    selected: selectedLeague ? (byLeague.get(selectedLeague.id) ?? []) : [],
    selectedLeague,
    other: otherLeagues.map((l) => ({ league: l, teams: byLeague.get(l.id) ?? [] })).filter((g) => g.teams.length > 0),
    unassigned: byLeague.get(null) ?? [],
  };
}

function TeamSelect({
  id,
  label,
  value,
  onChange,
  teams,
  leagues,
  selectedLeagueId,
  onNew,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (id: number | null) => void;
  teams: SportsTeamItem[];
  leagues: SportsLeagueItem[];
  selectedLeagueId: number | null;
  onNew?: () => void;
}) {
  const grouped = groupTeamsByLeague(teams, leagues, selectedLeagueId);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {onNew ? (
          <Button type="button" variant="ghost" size="xs" onClick={onNew}>
            + New
          </Button>
        ) : null}
      </div>
      <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">None</option>
        {grouped.selected.length > 0 ? (
          <optgroup label={grouped.selectedLeague?.name ?? "This league"}>
            {grouped.selected.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        ) : null}
        {grouped.other.map(({ league, teams: leagueTeams }) => (
          <optgroup key={league.id} label={league.name}>
            {leagueTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        ))}
        {grouped.unassigned.length > 0 ? (
          <optgroup label="No league">
            {grouped.unassigned.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </Select>
    </div>
  );
}

/** "+ New sport" — a fallback for a sport with no leagues cataloged yet
 * (the unified search only surfaces leagues, per issue #61 — a sport needs
 * at least one league before it's reachable that way). */
function NewSportModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (item: SportCatalogItem) => void;
}) {
  const [name, setName] = useState("");
  const [isTeamSport, setIsTeamSport] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName("");
    setIsTeamSport(true);
    setError(null);
  }

  async function handleCreate() {
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/sports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), isTeamSport }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to create");
        return;
      }
      onCreated(body as SportCatalogItem);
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
      title="New sport"
    >
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="new-sport-name">Name</Label>
          <Input id="new-sport-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            className="size-4 rounded border-input accent-primary"
            checked={isTeamSport}
            onChange={(e) => setIsTeamSport(e.target.checked)}
          />
          Team sport (unchecked = individual athletes)
        </label>
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
        <Button type="button" onClick={handleCreate} disabled={creating || !name.trim()}>
          {creating ? "Adding…" : "Add"}
        </Button>
      </div>
    </Modal>
  );
}

function NewLeagueModal({
  open,
  sportId,
  leagueTypes,
  onLeagueTypeCreated,
  onClose,
  onCreated,
}: {
  open: boolean;
  sportId: number | null;
  leagueTypes: SportsLeagueTypeItem[];
  onLeagueTypeCreated: (item: SportsLeagueTypeItem) => void;
  onClose: () => void;
  onCreated: (item: SportsLeagueItem) => void;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName("");
    setType("");
    setError(null);
  }

  async function handleCreate() {
    if (!name.trim() || sportId === null) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/sports/${sportId}/leagues`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), type: type.trim() || null }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to create");
        return;
      }
      onCreated(body as SportsLeagueItem);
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
      title="New league"
    >
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="new-league-name">Name</Label>
          <Input id="new-league-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-league-type">Type</Label>
          <NameCatalogField
            id="new-league-type"
            value={type || null}
            onChange={(value) => setType(value ?? "")}
            items={leagueTypes}
            onCreated={onLeagueTypeCreated}
            apiPath="/api/sports-league-types"
            modalTitle="New league type"
          />
        </div>
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
        <Button type="button" onClick={handleCreate} disabled={creating || !name.trim()}>
          {creating ? "Adding…" : "Add"}
        </Button>
      </div>
    </Modal>
  );
}

function NewTeamModal({
  open,
  sportId,
  defaultLeagueId,
  leagues,
  divisionsByLeague,
  onDivisionCreated,
  onClose,
  onCreated,
}: {
  open: boolean;
  sportId: number | null;
  defaultLeagueId: number | null;
  leagues: SportsLeagueItem[];
  divisionsByLeague: Record<number, SportsDivisionItem[]>;
  onDivisionCreated: (leagueId: number, division: SportsDivisionItem) => void;
  onClose: () => void;
  onCreated: (item: SportsTeamItem) => void;
}) {
  const [name, setName] = useState("");
  const [leagueId, setLeagueId] = useState<number | null>(defaultLeagueId);
  const [alias, setAlias] = useState("");
  const [homeLocation, setHomeLocation] = useState("");
  const [color, setColor] = useState("");
  const [division, setDivision] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const divisionOptions = leagueId !== null ? (divisionsByLeague[leagueId] ?? []) : [];

  function reset() {
    setName("");
    setLeagueId(defaultLeagueId);
    setAlias("");
    setHomeLocation("");
    setColor("");
    setDivision("");
    setError(null);
  }

  async function handleCreate() {
    if (!name.trim() || sportId === null) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/sports/${sportId}/teams`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          leagueId,
          alias: alias.trim() || null,
          homeLocation: homeLocation.trim() || null,
          color: color.trim() || null,
          division: division || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to create");
        return;
      }
      onCreated(body as SportsTeamItem);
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
      title="New team"
    >
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="new-team-name">Name</Label>
          <Input id="new-team-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        {leagues.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="new-team-league">League</Label>
            <Select
              id="new-team-league"
              value={leagueId ?? ""}
              onChange={(e) => {
                setLeagueId(e.target.value ? Number(e.target.value) : null);
                setDivision("");
              }}
            >
              <option value="">No league</option>
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor="new-team-division">Division</Label>
          <NameCatalogField
            id="new-team-division"
            value={division || null}
            onChange={(value) => setDivision(value ?? "")}
            items={divisionOptions}
            onCreated={(item) => {
              if (leagueId !== null) onDivisionCreated(leagueId, { ...item, leagueId });
            }}
            apiPath={`/api/sports-leagues/${leagueId}/divisions`}
            modalTitle="New division"
            disabled={leagueId === null}
          />
          {leagueId === null ? (
            <p className="text-xs text-muted-foreground">Pick a league to set a division.</p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-team-alias">Alias</Label>
          <Input id="new-team-alias" value={alias} onChange={(e) => setAlias(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-team-location">Home location</Label>
          <Input id="new-team-location" value={homeLocation} onChange={(e) => setHomeLocation(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-team-color">Color</Label>
          <Input
            id="new-team-color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            placeholder="#xxxxxx"
            pattern="^#[0-9a-fA-F]{6}$"
            title="Use format #xxxxxx"
          />
        </div>
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
        <Button type="button" onClick={handleCreate} disabled={creating || !name.trim()}>
          {creating ? "Adding…" : "Add"}
        </Button>
      </div>
    </Modal>
  );
}

/** "+ New season", scoped to whichever league is currently selected in the
 * parent modal — same nested-under-a-parent shape as NewLeagueModal itself. */
function NewSeasonModal({
  open,
  leagueId,
  onClose,
  onCreated,
}: {
  open: boolean;
  leagueId: number | null;
  onClose: () => void;
  onCreated: (item: SportsSeasonItem) => void;
}) {
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName("");
    setError(null);
  }

  async function handleCreate() {
    if (!name.trim() || leagueId === null) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/sports-leagues/${leagueId}/seasons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : "Failed to create");
        return;
      }
      onCreated(body as SportsSeasonItem);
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
      title="New season"
    >
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="new-sports-season-name">Name</Label>
          <Input
            id="new-sports-season-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. 2023-24"
            autoFocus
          />
        </div>
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
        <Button type="button" onClick={handleCreate} disabled={creating || !name.trim()}>
          {creating ? "Adding…" : "Add"}
        </Button>
      </div>
    </Modal>
  );
}

/** The season a new watch in this league should start on: its most recent. */
function defaultSeasonFor(seasonsByLeague: Record<number, SportsSeasonItem[]>, leagueId: number | null): string {
  if (leagueId === null) return "";
  return latestSeasonName((seasonsByLeague[leagueId] ?? []).map((s) => s.name)) ?? "";
}

/** The "log this watch" modal — opens the moment a league is picked (from
 * the unified search) or the sport-only "+ New sport" fallback, and is also
 * how an already-logged watch gets edited. Season is scoped to whichever
 * league is currently chosen (same cross-filtering SleepLocationField uses
 * for type -> subtype); Game type is a flat catalog like Location Type. */
function SportsWatchDetailModal({
  open,
  sport,
  initial,
  initialLeagueId,
  locationTypes,
  onLocationTypeCreated,
  gameTypes,
  onGameTypeCreated,
  seasonsByLeague,
  onSeasonCreated,
  divisionsByLeague,
  onDivisionCreated,
  leagueTypes,
  onLeagueTypeCreated,
  onClose,
  onSave,
  onLeagueCreated,
  onTeamCreated,
}: {
  open: boolean;
  sport: SportsCatalogEntry | null;
  initial: Omit<SportsRow, "sportId"> | null;
  initialLeagueId: number | null;
  locationTypes: EntertainmentLocationTypeItem[];
  onLocationTypeCreated: (item: EntertainmentLocationTypeItem) => void;
  gameTypes: SportsGameTypeItem[];
  onGameTypeCreated: (item: SportsGameTypeItem) => void;
  seasonsByLeague: Record<number, SportsSeasonItem[]>;
  divisionsByLeague: Record<number, SportsDivisionItem[]>;
  onDivisionCreated: (leagueId: number, division: SportsDivisionItem) => void;
  leagueTypes: SportsLeagueTypeItem[];
  onLeagueTypeCreated: (item: SportsLeagueTypeItem) => void;
  onSeasonCreated: (leagueId: number, season: SportsSeasonItem) => void;
  onClose: () => void;
  onSave: (value: Omit<SportsRow, "sportId">) => void;
  onLeagueCreated: (sportId: number, league: SportsLeagueItem) => void;
  onTeamCreated: (sportId: number, team: SportsTeamItem) => void;
}) {
  const [leagueId, setLeagueId] = useState<number | null>(initial?.leagueId ?? initialLeagueId);
  const [homeTeamId, setHomeTeamId] = useState<number | null>(initial?.homeTeamId ?? null);
  const [awayTeamId, setAwayTeamId] = useState<number | null>(initial?.awayTeamId ?? null);
  // A new watch starts on its league's most recent season and watched live
  // (issue #641) — the two defaults most watches land on. An existing watch
  // keeps exactly what was saved, including an empty season.
  const [season, setSeason] = useState(initial ? (initial.season ?? "") : defaultSeasonFor(seasonsByLeague, initialLeagueId));
  const [gameType, setGameType] = useState(initial?.gameType ?? "");
  const [watchedLive, setWatchedLive] = useState(initial?.watchedLive ?? true);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(initial?.durationMinutes ?? null);
  const [locationType, setLocationType] = useState(initial?.locationType ?? "");
  const [newLeagueOpen, setNewLeagueOpen] = useState(false);
  const [newTeamOpen, setNewTeamOpen] = useState(false);
  const [newTeamSlot, setNewTeamSlot] = useState<"home" | "away">("home");
  const [newSeasonOpen, setNewSeasonOpen] = useState(false);
  // issue #143: this is the biggest fillout in the app (league, both teams,
  // season, game type, duration, location) and the Modal shell closes on a
  // single backdrop click with no confirmation — easy to lose the whole
  // thing by missing the card. `dirty` only needs to flip once and stay
  // true; the modal is remounted fresh per open via the `key` its parent
  // (SportsSection) passes, so there's no stale-true case to worry about.
  const [dirty, setDirty] = useState(false);
  // A nested Modal, not window.confirm() — see confirm-link.tsx's header
  // comment (same file, this PR) for why: window.confirm() from anywhere
  // not a dead-simple synchronous click handler risks iOS Safari silently
  // swallowing it. This one IS a plain onClick with no framework transition
  // in the way, so it likely would've been fine, but there's no reason to
  // keep two different confirm mechanisms in the same PR for the same
  // problem.
  const [confirmingClose, setConfirmingClose] = useState(false);

  function wrapChange<T>(setter: (value: T) => void) {
    return (value: T) => {
      setDirty(true);
      setter(value);
    };
  }

  function handleClose() {
    if (dirty) {
      setConfirmingClose(true);
      return;
    }
    onClose();
  }

  // Shared by the league select and "+ New" league (#706), so both move the
  // season along. A new watch follows its league: seasons are per league, so
  // the previous league's season wouldn't be in this list.
  function selectLeague(nextLeagueId: number | null) {
    setDirty(true);
    setLeagueId(nextLeagueId);
    if (!initial) setSeason(defaultSeasonFor(seasonsByLeague, nextLeagueId));
  }

  if (!sport) return null;

  // Newest first, so the season a new watch defaults to is the top entry.
  const seasonOptions = (leagueId !== null ? (seasonsByLeague[leagueId] ?? []) : [])
    .slice()
    .sort((a, b) => compareSeasonsNewestFirst(a.name, b.name));
  const hasUnlistedSeason = season.trim() !== "" && !seasonOptions.some((s) => s.name === season);
  // The warning colour (issue #641, --warning) marks the most recent season
  // so it catches the eye — a heads-up, not an error, so it stays amber
  // rather than red. The option colour is a bonus: iOS Safari ignores it, so
  // the select itself also takes the colour when the latest season is picked.
  const latestSeason = seasonOptions[0]?.name;
  const seasonIsLatest = season !== "" && season === latestSeason;

  return (
    <>
      <Modal open={open} onClose={handleClose} title={sport.name}>
        <div className="flex flex-col gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="sports-detail-league">League</Label>
              <Button type="button" variant="ghost" size="xs" onClick={() => setNewLeagueOpen(true)}>
                + New
              </Button>
            </div>
            <Select
              id="sports-detail-league"
              value={leagueId ?? ""}
              onChange={(e) => selectLeague(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">None</option>
              {sport.leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </div>

          {/* Away above home (#583) — the order a US scoreboard or
              schedule lists them, and the order formatMatchup prints. An
              individual sport has no away side; its one "Athlete" picker
              still fills the home slot, so nothing about storage moves. */}
          {sport.isTeamSport ? (
            <TeamSelect
              id="sports-detail-away"
              label="Away team"
              value={awayTeamId}
              onChange={wrapChange(setAwayTeamId)}
              teams={sport.teams}
              leagues={sport.leagues}
              selectedLeagueId={leagueId}
              onNew={() => {
                setNewTeamSlot("away");
                setNewTeamOpen(true);
              }}
            />
          ) : null}

          <TeamSelect
            id="sports-detail-home"
            label={sport.isTeamSport ? "Home team" : "Athlete"}
            value={homeTeamId}
            onChange={wrapChange(setHomeTeamId)}
            teams={sport.teams}
            leagues={sport.leagues}
            selectedLeagueId={leagueId}
            onNew={() => {
              setNewTeamSlot("home");
              setNewTeamOpen(true);
            }}
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="sports-detail-season">Season</Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setNewSeasonOpen(true)}
                disabled={leagueId === null}
              >
                + New
              </Button>
            </div>
            <Select
              id="sports-detail-season"
              className={seasonIsLatest ? "font-medium text-warning" : undefined}
              value={season}
              onChange={(e) => {
                setDirty(true);
                setSeason(e.target.value);
              }}
              disabled={leagueId === null}
            >
              <option value="">None</option>
              {hasUnlistedSeason ? <option value={season}>{season}</option> : null}
              {seasonOptions.map((s) => {
                const isLatest = s.name === latestSeason;
                return (
                  <option key={s.id} value={s.name} className={isLatest ? "font-medium text-warning" : undefined}>
                    {isLatest ? `${s.name} (latest)` : s.name}
                  </option>
                );
              })}
            </Select>
            {leagueId === null ? <p className="text-xs text-muted-foreground">Pick a league to set a season.</p> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sports-detail-gametype">Game type</Label>
            <NameCatalogField
              id="sports-detail-gametype"
              value={gameType || null}
              onChange={(value) => {
                setDirty(true);
                setGameType(value ?? "");
              }}
              items={gameTypes}
              onCreated={onGameTypeCreated}
              apiPath="/api/sports-game-types"
              modalTitle="New game type"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="size-4 rounded border-input accent-primary"
              checked={watchedLive}
              onChange={(e) => {
                setDirty(true);
                setWatchedLive(e.target.checked);
              }}
            />
            Watched live
          </label>

          <div className="space-y-1.5">
            <Label htmlFor="sports-detail-duration">Watch time</Label>
            <DurationInput
              id="sports-detail-duration"
              totalMinutes={durationMinutes}
              onChange={wrapChange(setDurationMinutes)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sports-detail-location">Where</Label>
            <NameCatalogField
              id="sports-detail-location"
              value={locationType || null}
              onChange={(value) => {
                setDirty(true);
                setLocationType(value ?? "");
              }}
              items={locationTypes}
              onCreated={onLocationTypeCreated}
              apiPath="/api/entertainment-location-types"
              modalTitle="New location type"
            />
          </div>

          <Button
            type="button"
            disabled={
              leagueId === null ||
              !season.trim() ||
              homeTeamId === null ||
              (sport.isTeamSport && awayTeamId === null) ||
              !locationType.trim() ||
              durationMinutes === null
            }
            onClick={() =>
              onSave({
                leagueId,
                homeTeamId,
                awayTeamId,
                season: season.trim() || null,
                gameType: gameType.trim() || null,
                watchedLive,
                durationMinutes,
                locationType: locationType.trim() || null,
              })
            }
          >
            Save
          </Button>
        </div>
      </Modal>

      <NewLeagueModal
        open={newLeagueOpen}
        sportId={sport.id}
        leagueTypes={leagueTypes}
        onLeagueTypeCreated={onLeagueTypeCreated}
        onClose={() => setNewLeagueOpen(false)}
        onCreated={(league) => {
          onLeagueCreated(sport.id, league);
          selectLeague(league.id);
        }}
      />
      {/* Keyed by league: the modal reads its default league once, on mount,
          so without this it kept offering whichever league was selected when
          this form opened (#706). */}
      <NewTeamModal
        key={leagueId ?? "none"}
        open={newTeamOpen}
        sportId={sport.id}
        defaultLeagueId={leagueId}
        leagues={sport.leagues}
        divisionsByLeague={divisionsByLeague}
        onDivisionCreated={onDivisionCreated}
        onClose={() => setNewTeamOpen(false)}
        onCreated={(team) => {
          onTeamCreated(sport.id, team);
          if (newTeamSlot === "home") setHomeTeamId(team.id);
          else setAwayTeamId(team.id);
        }}
      />
      <NewSeasonModal
        open={newSeasonOpen}
        leagueId={leagueId}
        onClose={() => setNewSeasonOpen(false)}
        onCreated={(created) => {
          if (leagueId !== null) onSeasonCreated(leagueId, created);
          setSeason(created.name);
        }}
      />

      <Modal open={confirmingClose} onClose={() => setConfirmingClose(false)} title="Unsaved changes">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">You have unsaved changes. Leave anyway?</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmingClose(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmingClose(false);
                onClose();
              }}
            >
              Leave
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export function SportsSection({
  catalog,
  locationTypes,
  onLocationTypeCreated,
  gameTypes: initialGameTypes,
  seasonsByLeague: initialSeasonsByLeague,
  divisionsByLeague: initialDivisionsByLeague,
  leagueTypes: initialLeagueTypes,
  rows,
  onRowsChange,
  pendingOpen,
}: {
  catalog: SportsCatalogEntry[];
  locationTypes: EntertainmentLocationTypeItem[];
  onLocationTypeCreated: (item: EntertainmentLocationTypeItem) => void;
  gameTypes: SportsGameTypeItem[];
  seasonsByLeague: Record<number, SportsSeasonItem[]>;
  divisionsByLeague: Record<number, SportsDivisionItem[]>;
  leagueTypes: SportsLeagueTypeItem[];
  rows: SportsRow[];
  onRowsChange: (rows: SportsRow[]) => void;
  pendingOpen: PendingOpen;
}) {
  const [items, setItems] = useState<SportsCatalogEntry[]>(catalog);
  const [gameTypes, setGameTypes] = useState(initialGameTypes);
  const [seasonsByLeague, setSeasonsByLeague] = useState(initialSeasonsByLeague);
  const [divisionsByLeague, setDivisionsByLeague] = useState(initialDivisionsByLeague);
  const [leagueTypes, setLeagueTypes] = useState(initialLeagueTypes);
  const [newSportOpen, setNewSportOpen] = useState(false);
  const [detail, setDetail] = useState<{ sport: SportsCatalogEntry; leagueId: number | null; editIndex: number | null } | null>(
    null
  );

  const editingRow = detail?.editIndex !== null && detail?.editIndex !== undefined ? rows[detail.editIndex] : null;

  // The unified search encodes a LEAGUE id (issue #61) — find the sport
  // that owns it.
  const pendingLeagueId = usePendingOpenMatch(pendingOpen, "sports");
  if (pendingLeagueId !== null) {
    const sport = items.find((s) => s.leagues.some((l) => l.id === pendingLeagueId));
    if (sport) setDetail({ sport, leagueId: pendingLeagueId, editIndex: null });
  }

  function updateCatalogSport(sportId: number, updater: (s: SportsCatalogEntry) => SportsCatalogEntry) {
    setItems((prev) => prev.map((s) => (s.id === sportId ? updater(s) : s)));
    setDetail((prev) => (prev && prev.sport.id === sportId ? { ...prev, sport: updater(prev.sport) } : prev));
  }

  function handleSportCreated(item: SportCatalogItem) {
    const entry: SportsCatalogEntry = { ...item, leagues: [], teams: [] };
    setItems((prev) => [...prev, entry].sort((a, b) => a.name.localeCompare(b.name)));
    setNewSportOpen(false);
    setDetail({ sport: entry, leagueId: null, editIndex: null });
  }

  function handleLeagueCreated(sportId: number, league: SportsLeagueItem) {
    updateCatalogSport(sportId, (s) => ({ ...s, leagues: addToCatalog(s.leagues, league) }));
  }

  function handleTeamCreated(sportId: number, team: SportsTeamItem) {
    updateCatalogSport(sportId, (s) => ({ ...s, teams: addToCatalog(s.teams, team) }));
  }

  function handleSeasonCreated(leagueId: number, season: SportsSeasonItem) {
    setSeasonsByLeague((prev) => addToScopedCatalog(prev, leagueId, season));
  }

  function openForEdit(index: number) {
    const row = rows[index];
    const sport = items.find((s) => s.id === row.sportId);
    if (!sport) return;
    setDetail({ sport, leagueId: row.leagueId, editIndex: index });
  }

  function saveDetail(value: Omit<SportsRow, "sportId">) {
    if (!detail) return;
    if (detail.editIndex !== null) {
      const next = [...rows];
      next[detail.editIndex] = { sportId: detail.sport.id, ...value };
      onRowsChange(next);
    } else {
      onRowsChange([...rows, { sportId: detail.sport.id, ...value }]);
    }
    setDetail(null);
  }

  function removeRow(index: number) {
    onRowsChange(rows.filter((_, i) => i !== index));
  }

  function describeRow(row: SportsRow): string {
    const sport = items.find((s) => s.id === row.sportId);
    const home = items.flatMap((s) => s.teams).find((t) => t.id === row.homeTeamId);
    const away = items.flatMap((s) => s.teams).find((t) => t.id === row.awayTeamId);
    const parts = [
      sport?.name ?? "Unknown",
      formatMatchup(away?.name, home?.name),
      row.season,
      row.watchedLive ? "live" : null,
    ].filter(Boolean);
    return parts.join(" · ");
  }

  return (
    <Card size="sm">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Sports</CardTitle>
          <Button type="button" variant="outline" size="xs" onClick={() => setNewSportOpen(true)}>
            + New sport
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">None logged yet.</p> : null}
        {rows.map((row, i) => (
          <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
            <button type="button" onClick={() => openForEdit(i)} className="min-w-0 flex-1 text-left">
              <p className="truncate text-sm">{describeRow(row)}</p>
            </button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove" onClick={() => removeRow(i)}>
              &times;
            </Button>
          </div>
        ))}
      </CardContent>

      <NewSportModal open={newSportOpen} onClose={() => setNewSportOpen(false)} onCreated={handleSportCreated} />

      <SportsWatchDetailModal
        key={detail ? `${detail.sport.id}-${detail.editIndex ?? "new"}` : "closed"}
        open={detail !== null}
        sport={detail?.sport ?? null}
        initial={editingRow ?? null}
        initialLeagueId={detail?.leagueId ?? null}
        locationTypes={locationTypes}
        onLocationTypeCreated={onLocationTypeCreated}
        gameTypes={gameTypes}
        onGameTypeCreated={(item) => setGameTypes((prev) => addToCatalog(prev, item))}
        seasonsByLeague={seasonsByLeague}
        onSeasonCreated={handleSeasonCreated}
        divisionsByLeague={divisionsByLeague}
        onDivisionCreated={(leagueId, division) =>
          setDivisionsByLeague((prev) => addToScopedCatalog(prev, leagueId, division))
        }
        leagueTypes={leagueTypes}
        onLeagueTypeCreated={(item) => setLeagueTypes((prev) => addToCatalog(prev, item))}
        onClose={() => setDetail(null)}
        onSave={saveDetail}
        onLeagueCreated={handleLeagueCreated}
        onTeamCreated={handleTeamCreated}
      />
    </Card>
  );
}
