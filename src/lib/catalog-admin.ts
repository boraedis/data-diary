// Admin CRUD for the smaller reference catalogs that back the richer
// people/places/exercises fields added alongside the legacy "database tab"
// research (REBUILD_PLAN.md's "Legacy backend parity" note): tags, exercise
// subtypes/focuses, and place categories/subcategories/metros. Kept
// separate from src/lib/days.ts (which already owns the people/places/
// exercises catalog CRUD these reference) purely to keep that file from
// growing without bound — every function here follows the exact same
// "upsert-by-unique-key on create, get/update/delete + usage check" shape
// established there.
import { and, asc, count, desc, eq, inArray, isNotNull, sql, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/lib/db";
import { parseOptionalHexColor } from "@/lib/color";
import type { SportsWatchHistoryEntry } from "@/lib/days";
import { formatMatchup } from "@/lib/sports-matchup";
import {
  artistGenres,
  artists,
  bookReadingSessions,
  books,
  days,
  entertainmentCatalog,
  entertainmentKinds,
  entertainmentLocationTypes,
  exerciseFocusLinks,
  exerciseFocuses,
  exercises,
  exerciseSubfocuses,
  exerciseSubtypes,
  gameCategories,
  gameDeviceTypes,
  games,
  gameSessions,
  gameSubcategories,
  genreGroups,
  genres,
  metros,
  movies,
  movieWatches,
  musicListens,
  people,
  placeCategories,
  places,
  placeSubcategories,
  podcastCategories,
  podcastShows,
  sleepLocationSubtypes,
  sleepLocationTypes,
  sportsDivisions,
  sportsGameTypes,
  sportsLeagueTypes,
  sportsLeagues,
  sportsSeasons,
  sportsTeams,
  sportsWatches,
  tags,
  tvEpisodes,
  tvEpisodeWatches,
  tvShows,
  workouts,
  type ExerciseCategory,
} from "@/db/schema";

// Aliased twice for sportsWatches' home/away team join — same pattern as
// src/lib/days.ts's own homeSportsTeams/awaySportsTeams (kept separate
// per-module rather than shared, same as every other helper here).
const homeSportsTeams = alias(sportsTeams, "catalog_home_sports_teams");
const awaySportsTeams = alias(sportsTeams, "catalog_away_sports_teams");

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

// --- Tags --------------------------------------------------------------
// See the `tags` table comment in schema.ts: a real catalog now (name +
// color), with `people.tagId` as a proper FK — renaming/recoloring a tag
// is a single UPDATE here, no member-cascade needed the way legacy's
// name-denormalized-onto-every-person-doc design required.

export type TagCatalogItem = { id: number; name: string; color: string | null };

const TAG_COLUMNS = { id: tags.id, name: tags.name, color: tags.color };

export function validateTagInput(body: unknown): Result<{ name: string; color: string | null }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required" };
  const color = parseOptionalHexColor(b.color);
  if (!color.ok) return { ok: false, error: "Color must be in format #xxxxxx" };
  return { ok: true, value: { name, color: color.value } };
}

// Member counts via a left join + count/group-by — legacy computed this by
// scanning every person's tag string client-side each time the tags list
// rendered; a real DB does the aggregate instead.
export async function listTags(): Promise<(TagCatalogItem & { memberCount: number })[]> {
  const db = getDb();
  return db
    .select({ ...TAG_COLUMNS, memberCount: count(people.id) })
    .from(tags)
    .leftJoin(people, eq(people.tagId, tags.id))
    .groupBy(tags.id, tags.name, tags.color)
    .orderBy(asc(tags.name));
}

// No onConflictDoNothing-and-reselect upsert here, unlike every other
// catalog's create function — legacy's create-tag silently overwrote an
// existing tag's color on a duplicate name (a real bug, confirmed while
// researching this), which this deliberately does NOT reproduce. A
// duplicate name should fail loudly (the DB's unique constraint throws;
// the API route translates that into a 409), not silently clobber.
export async function createTag(input: { name: string; color: string | null }): Promise<TagCatalogItem> {
  const db = getDb();
  const [inserted] = await db
    .insert(tags)
    .values({ name: input.name.trim(), color: input.color })
    .returning(TAG_COLUMNS);
  return inserted;
}

export async function getTag(id: number): Promise<TagCatalogItem | null> {
  const db = getDb();
  const [row] = await db.select(TAG_COLUMNS).from(tags).where(eq(tags.id, id));
  return row ?? null;
}

export async function updateTag(id: number, input: { name: string; color: string | null }): Promise<TagCatalogItem> {
  const db = getDb();
  const [updated] = await db
    .update(tags)
    .set({ name: input.name.trim(), color: input.color })
    .where(eq(tags.id, id))
    .returning(TAG_COLUMNS);
  return updated;
}

export type TagUsage = { members: { id: number; name: string }[] };

// people.tagId is onDelete: "restrict" — the DB itself would refuse the
// delete too; this is the "show everyone tagged X" view legacy's tag.js
// had, doubling as the usage check.
export async function getTagUsage(id: number): Promise<TagUsage> {
  const db = getDb();
  const rows = await db
    .select({ id: people.id, name: people.name })
    .from(people)
    .where(eq(people.tagId, id))
    .orderBy(asc(people.name));
  return { members: rows };
}

export async function deleteTag(id: number): Promise<void> {
  const db = getDb();
  await db.delete(tags).where(eq(tags.id, id));
}

// --- Entertainment kinds -------------------------------------------------
// See the `entertainmentKinds` table comment in schema.ts. System rows
// (Movie/TV show/Sport/Book/Game) are seeded once and can't be created,
// renamed, or deleted here — everything below is scoped to the
// user-added "neutral" kinds.

export type EntertainmentKindItem = { id: number; name: string; isSystem: boolean };

const ENTERTAINMENT_KIND_COLUMNS = {
  id: entertainmentKinds.id,
  name: entertainmentKinds.name,
  isSystem: entertainmentKinds.isSystem,
};

export function validateEntertainmentKindInput(body: unknown): Result<{ name: string }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required" };
  return { ok: true, value: { name } };
}

// System kinds first (in their seeded id order — Movie/TV show/Sport/Book/
// Game), then custom kinds alphabetically.
export async function listEntertainmentKinds(): Promise<EntertainmentKindItem[]> {
  const db = getDb();
  return db
    .select(ENTERTAINMENT_KIND_COLUMNS)
    .from(entertainmentKinds)
    .orderBy(desc(entertainmentKinds.isSystem), asc(entertainmentKinds.id), asc(entertainmentKinds.name));
}

// Always a custom kind — there's no flow that creates a new system kind
// after the one-time seed (see scripts/migrate-entertainment-kinds.mjs).
export async function createEntertainmentKindEntry(name: string): Promise<EntertainmentKindItem> {
  const db = getDb();
  const [inserted] = await db
    .insert(entertainmentKinds)
    .values({ name: name.trim(), isSystem: false })
    .returning(ENTERTAINMENT_KIND_COLUMNS);
  return inserted;
}

export type EntertainmentKindUsage = { catalogCount: number };

export async function getEntertainmentKindUsage(id: number): Promise<EntertainmentKindUsage> {
  const db = getDb();
  const rows = await db
    .select({ id: entertainmentCatalog.id })
    .from(entertainmentCatalog)
    .where(eq(entertainmentCatalog.kindId, id));
  return { catalogCount: rows.length };
}

// entertainmentCatalog.kindId is onDelete: "restrict", so the DB would
// refuse this anyway once anything's catalogued under it — the isSystem
// check here just gives a clearer error than a raw FK violation for the
// case that's actually reachable through the UI (there's no "delete kind"
// button next to a system row, but the API route itself only calls this
// for a custom kind's own detail page, so this is defense in depth, not
// the primary guard).
export async function deleteEntertainmentKindEntry(id: number): Promise<void> {
  const db = getDb();
  const [row] = await db.select({ isSystem: entertainmentKinds.isSystem }).from(entertainmentKinds).where(eq(entertainmentKinds.id, id));
  if (row?.isSystem) {
    throw new Error("Movie/TV show/Sport/Book/Game are built in and can't be deleted.");
  }
  await db.delete(entertainmentKinds).where(eq(entertainmentKinds.id, id));
}

// Ported from the legacy app's functions/views/entry/database/tag.js
// (loadRecommendedMembers): people who aren't tagged X but frequently show
// up on the same day as people who are — a nudge toward "you keep logging
// this person alongside your X people, maybe they belong here too" (or,
// when they already carry a different tag, just an interesting overlap).
//
// For every day, count how many of that day's (up to 10) people slots are
// filled by a member of this tag. Every *other* person present that day
// gets that count added to a running score, and +1 to a running
// appearance count — across every day, not just days a member showed up,
// same as legacy. The final ranking score is score / sqrt(appearances):
// dividing by the square root (not the raw count) rewards people who
// consistently co-occur with a lot of this tag's members without letting
// one big day, or one lonely appearance, dominate the ranking the way a
// straight average or a straight total would.
export type RecommendedTagMember = {
  id: number;
  name: string;
  score: number;
  tagName: string | null;
  tagColor: string | null;
};

export async function getRecommendedTagMembers(tagId: number, limit = 25): Promise<RecommendedTagMember[]> {
  const db = getDb();

  const memberRows = await db.select({ id: people.id }).from(people).where(eq(people.tagId, tagId));
  const memberIds = new Set(memberRows.map((r) => r.id));
  if (memberIds.size === 0) return [];

  const dayRows = await db
    .select({
      p1: days.positivePerson1Id,
      p2: days.positivePerson2Id,
      p3: days.positivePerson3Id,
      p4: days.positivePerson4Id,
      p5: days.positivePerson5Id,
      p6: days.positivePerson6Id,
      p7: days.positivePerson7Id,
      n1: days.negativePerson1Id,
      n2: days.negativePerson2Id,
      n3: days.negativePerson3Id,
    })
    .from(days);

  const tally = new Map<number, { score: number; appearances: number }>();
  for (const row of dayRows) {
    const ids = [row.p1, row.p2, row.p3, row.p4, row.p5, row.p6, row.p7, row.n1, row.n2, row.n3].filter(
      (id): id is number => id !== null,
    );
    const unique = [...new Set(ids)];
    const memberCountThisDay = unique.filter((id) => memberIds.has(id)).length;
    for (const id of unique) {
      if (memberIds.has(id)) continue;
      const entry = tally.get(id) ?? { score: 0, appearances: 0 };
      entry.score += memberCountThisDay;
      entry.appearances += 1;
      tally.set(id, entry);
    }
  }

  const ranked = [...tally.entries()]
    .map(([id, { score, appearances }]) => ({
      id,
      value: Math.round((score / Math.sqrt(appearances)) * 100) / 100,
    }))
    .filter((r) => r.value > 1)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
  if (ranked.length === 0) return [];

  const candidateRows = await db
    .select({ id: people.id, name: people.name, tagName: tags.name, tagColor: tags.color })
    .from(people)
    .leftJoin(tags, eq(people.tagId, tags.id))
    .where(
      inArray(
        people.id,
        ranked.map((r) => r.id),
      ),
    );
  const byId = new Map(candidateRows.map((r) => [r.id, r]));

  return ranked.map((r) => {
    const p = byId.get(r.id);
    return { id: r.id, name: p?.name ?? "?", score: r.value, tagName: p?.tagName ?? null, tagColor: p?.tagColor ?? null };
  });
}

// --- Exercise subtypes (catalog, scoped per category) ----------------------

export type ExerciseSubtypeItem = { id: number; category: ExerciseCategory; name: string };

export function validateExerciseSubtypeInput(body: unknown): Result<{ category: ExerciseCategory; name: string }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required" };
  const validCategories = new Set<string>(["distance", "sport", "strength"] satisfies ExerciseCategory[]);
  if (typeof b.category !== "string" || !validCategories.has(b.category)) {
    return { ok: false, error: "Invalid category" };
  }
  return { ok: true, value: { category: b.category as ExerciseCategory, name } };
}

export async function listExerciseSubtypes(category?: ExerciseCategory): Promise<ExerciseSubtypeItem[]> {
  const db = getDb();
  if (category) {
    return db.select().from(exerciseSubtypes).where(eq(exerciseSubtypes.category, category)).orderBy(asc(exerciseSubtypes.name));
  }
  return db.select().from(exerciseSubtypes).orderBy(asc(exerciseSubtypes.category), asc(exerciseSubtypes.name));
}

export async function createExerciseSubtype(input: { category: ExerciseCategory; name: string }): Promise<ExerciseSubtypeItem> {
  const db = getDb();
  const trimmed = input.name.trim();
  const [inserted] = await db
    .insert(exerciseSubtypes)
    .values({ category: input.category, name: trimmed })
    .onConflictDoNothing({ target: [exerciseSubtypes.category, exerciseSubtypes.name] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db
    .select()
    .from(exerciseSubtypes)
    .where(and(eq(exerciseSubtypes.category, input.category), eq(exerciseSubtypes.name, trimmed)));
  return existing;
}

export async function getExerciseSubtype(id: number): Promise<ExerciseSubtypeItem | null> {
  const db = getDb();
  const [row] = await db.select().from(exerciseSubtypes).where(eq(exerciseSubtypes.id, id));
  return row ?? null;
}

export async function updateExerciseSubtype(
  id: number,
  input: { category: ExerciseCategory; name: string }
): Promise<ExerciseSubtypeItem> {
  const db = getDb();
  const [updated] = await db
    .update(exerciseSubtypes)
    .set({ category: input.category, name: input.name.trim() })
    .where(eq(exerciseSubtypes.id, id))
    .returning();
  return updated;
}

// workouts.subtype is a free-text soft reference (like every other flat
// catalog value here), not an FK — deletion can't fail at the DB level.
// getExerciseSubtypeUsage below still surfaces it, for the same reason
// every sibling catalog detail page does: so deleting doesn't silently
// strand already-logged workouts with no way to find them again (#196 —
// the exact problem #137 hit with legacy game-device-type values).
export async function deleteExerciseSubtype(id: number): Promise<void> {
  const db = getDb();
  await db.delete(exerciseSubtypes).where(eq(exerciseSubtypes.id, id));
}

// Matched by name AND category — exerciseSubtypes is unique per (category,
// name), so the same subtype name can exist under two categories (see the
// table's own comment in schema.ts) and only one of them is this row.
export type ExerciseSubtypeUsage = { workoutCount: number; workouts: { date: string; exerciseName: string }[] };

export async function getExerciseSubtypeUsage(id: number): Promise<ExerciseSubtypeUsage> {
  const db = getDb();
  const subtype = await getExerciseSubtype(id);
  if (!subtype) return { workoutCount: 0, workouts: [] };
  const rows = await db
    .select({ date: workouts.date, exerciseName: exercises.name })
    .from(workouts)
    .innerJoin(exercises, eq(workouts.exerciseId, exercises.id))
    .where(and(eq(workouts.subtype, subtype.name), eq(exercises.category, subtype.category)))
    .orderBy(desc(workouts.date));
  return { workoutCount: rows.length, workouts: rows };
}

// --- Exercise focus / subfocus (catalog + many-to-many tagging) -----------

export type ExerciseFocusItem = { id: number; name: string };
export type ExerciseSubfocusItem = { id: number; focusId: number; name: string };

export function validateNameInput(body: unknown): Result<{ name: string }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required" };
  return { ok: true, value: { name } };
}

export async function listExerciseFocuses(): Promise<(ExerciseFocusItem & { subfocuses: ExerciseSubfocusItem[] })[]> {
  const db = getDb();
  const [focusRows, subfocusRows] = await Promise.all([
    db.select().from(exerciseFocuses).orderBy(asc(exerciseFocuses.name)),
    db.select().from(exerciseSubfocuses).orderBy(asc(exerciseSubfocuses.name)),
  ]);
  const byFocus = new Map<number, ExerciseSubfocusItem[]>();
  for (const s of subfocusRows) {
    const list = byFocus.get(s.focusId) ?? [];
    list.push(s);
    byFocus.set(s.focusId, list);
  }
  return focusRows.map((f) => ({ ...f, subfocuses: byFocus.get(f.id) ?? [] }));
}

export async function createExerciseFocus(name: string): Promise<ExerciseFocusItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(exerciseFocuses)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: exerciseFocuses.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(exerciseFocuses).where(eq(exerciseFocuses.name, trimmed));
  return existing;
}

export async function createExerciseSubfocus(focusId: number, name: string): Promise<ExerciseSubfocusItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(exerciseSubfocuses)
    .values({ focusId, name: trimmed })
    .onConflictDoNothing({ target: [exerciseSubfocuses.focusId, exerciseSubfocuses.name] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db
    .select()
    .from(exerciseSubfocuses)
    .where(and(eq(exerciseSubfocuses.focusId, focusId), eq(exerciseSubfocuses.name, trimmed)));
  return existing;
}

export async function getExerciseFocus(id: number): Promise<ExerciseFocusItem | null> {
  const db = getDb();
  const [row] = await db.select().from(exerciseFocuses).where(eq(exerciseFocuses.id, id));
  return row ?? null;
}

export async function updateExerciseFocus(id: number, name: string): Promise<ExerciseFocusItem> {
  const db = getDb();
  const [updated] = await db
    .update(exerciseFocuses)
    .set({ name: name.trim() })
    .where(eq(exerciseFocuses.id, id))
    .returning();
  return updated;
}

// Both subfocusCount and linkCount are real DB-level blocks — exerciseSubfocuses.focusId
// and exerciseFocusLinks.focusId are both onDelete: "restrict" — so the DB
// would refuse this delete on its own if either exists; surfaced here so
// the caller can explain why before hitting that error.
export type ExerciseFocusUsage = {
  subfocusCount: number;
  linkCount: number;
  // A focus tags exercises, not workouts directly — "when was this focus
  // trained" means every logged workout of a tagged exercise (#196).
  workouts: { date: string; exerciseName: string }[];
};

export async function getExerciseFocusUsage(id: number): Promise<ExerciseFocusUsage> {
  const db = getDb();
  const [subfocusRows, linkRows, workoutRows] = await Promise.all([
    db.select({ id: exerciseSubfocuses.id }).from(exerciseSubfocuses).where(eq(exerciseSubfocuses.focusId, id)),
    db.select({ id: exerciseFocusLinks.id }).from(exerciseFocusLinks).where(eq(exerciseFocusLinks.focusId, id)),
    db
      .select({ date: workouts.date, exerciseName: exercises.name })
      .from(exerciseFocusLinks)
      .innerJoin(exercises, eq(exerciseFocusLinks.exerciseId, exercises.id))
      .innerJoin(workouts, eq(workouts.exerciseId, exercises.id))
      .where(eq(exerciseFocusLinks.focusId, id))
      .orderBy(desc(workouts.date)),
  ]);
  return { subfocusCount: subfocusRows.length, linkCount: linkRows.length, workouts: workoutRows };
}

export async function deleteExerciseFocus(id: number): Promise<void> {
  const db = getDb();
  await db.delete(exerciseFocuses).where(eq(exerciseFocuses.id, id));
}

export function validateExerciseSubfocusInput(body: unknown): Result<{ focusId: number; name: string }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required" };
  if (typeof b.focusId !== "number" || !Number.isInteger(b.focusId)) {
    return { ok: false, error: "Invalid focusId" };
  }
  return { ok: true, value: { focusId: b.focusId, name } };
}

export async function getExerciseSubfocus(id: number): Promise<ExerciseSubfocusItem | null> {
  const db = getDb();
  const [row] = await db.select().from(exerciseSubfocuses).where(eq(exerciseSubfocuses.id, id));
  return row ?? null;
}

export async function updateExerciseSubfocus(
  id: number,
  input: { focusId: number; name: string }
): Promise<ExerciseSubfocusItem> {
  const db = getDb();
  const [updated] = await db
    .update(exerciseSubfocuses)
    .set({ focusId: input.focusId, name: input.name.trim() })
    .where(eq(exerciseSubfocuses.id, id))
    .returning();
  return updated;
}

// exerciseFocusLinks.subfocusId is onDelete: "restrict" — a real DB-level
// block, surfaced here the same way as everywhere else.
export type ExerciseSubfocusUsage = { linkCount: number };

export async function getExerciseSubfocusUsage(id: number): Promise<ExerciseSubfocusUsage> {
  const db = getDb();
  const rows = await db.select({ id: exerciseFocusLinks.id }).from(exerciseFocusLinks).where(eq(exerciseFocusLinks.subfocusId, id));
  return { linkCount: rows.length };
}

export async function deleteExerciseSubfocus(id: number): Promise<void> {
  const db = getDb();
  await db.delete(exerciseSubfocuses).where(eq(exerciseSubfocuses.id, id));
}

export type ExerciseFocusLink = {
  id: number;
  exerciseId: number;
  focusId: number;
  subfocusId: number | null;
  label: string | null;
  focusName: string;
  subfocusName: string | null;
};

export function validateExerciseFocusLinkInput(
  body: unknown
): Result<{ focusId: number; subfocusId: number | null; label: string | null }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.focusId !== "number" || !Number.isInteger(b.focusId)) {
    return { ok: false, error: "Invalid focusId" };
  }
  let subfocusId: number | null = null;
  if (b.subfocusId !== null && b.subfocusId !== undefined) {
    if (typeof b.subfocusId !== "number" || !Number.isInteger(b.subfocusId)) {
      return { ok: false, error: "Invalid subfocusId" };
    }
    subfocusId = b.subfocusId;
  }
  const label = typeof b.label === "string" && b.label.trim() ? b.label.trim() : null;
  return { ok: true, value: { focusId: b.focusId, subfocusId, label } };
}

// An exercise can carry more than one focus/subfocus pair (legacy stored
// this as an array on the exercise doc) — this is the join table backing
// that, listed with names resolved so a caller doesn't need a second
// round-trip against the focus/subfocus catalogs just to render it.
export async function listExerciseFocusLinks(exerciseId: number): Promise<ExerciseFocusLink[]> {
  const db = getDb();
  return db
    .select({
      id: exerciseFocusLinks.id,
      exerciseId: exerciseFocusLinks.exerciseId,
      focusId: exerciseFocusLinks.focusId,
      subfocusId: exerciseFocusLinks.subfocusId,
      label: exerciseFocusLinks.label,
      focusName: exerciseFocuses.name,
      subfocusName: exerciseSubfocuses.name,
    })
    .from(exerciseFocusLinks)
    .innerJoin(exerciseFocuses, eq(exerciseFocusLinks.focusId, exerciseFocuses.id))
    .leftJoin(exerciseSubfocuses, eq(exerciseFocusLinks.subfocusId, exerciseSubfocuses.id))
    .where(eq(exerciseFocusLinks.exerciseId, exerciseId))
    .orderBy(asc(exerciseFocuses.name));
}

export async function addExerciseFocusLink(
  exerciseId: number,
  input: { focusId: number; subfocusId: number | null; label: string | null }
): Promise<{ id: number }> {
  const db = getDb();
  const [inserted] = await db
    .insert(exerciseFocusLinks)
    .values({ exerciseId, focusId: input.focusId, subfocusId: input.subfocusId, label: input.label })
    .returning({ id: exerciseFocusLinks.id });
  return inserted;
}

export async function removeExerciseFocusLink(linkId: number): Promise<void> {
  const db = getDb();
  await db.delete(exerciseFocusLinks).where(eq(exerciseFocusLinks.id, linkId));
}

// --- Place categories / subcategories / metros ------------------------------
// See the `placeCategories`/`placeSubcategories`/`metros` table comments in
// schema.ts — these are the maintained catalogs a place picker reads from;
// `places.category`/`places.subcategory` themselves stay plain free-text
// strings (matching how legacy actually stored them on a place doc), so
// there's no FK here to validate against on the places side.

export type PlaceCategoryItem = { id: number; name: string };
export type PlaceSubcategoryItem = { id: number; categoryId: number; name: string };

export async function listPlaceCategories(): Promise<(PlaceCategoryItem & { subcategories: PlaceSubcategoryItem[] })[]> {
  const db = getDb();
  const [catRows, subRows] = await Promise.all([
    db.select().from(placeCategories).orderBy(asc(placeCategories.name)),
    db.select().from(placeSubcategories).orderBy(asc(placeSubcategories.name)),
  ]);
  const byCategory = new Map<number, PlaceSubcategoryItem[]>();
  for (const s of subRows) {
    const list = byCategory.get(s.categoryId) ?? [];
    list.push(s);
    byCategory.set(s.categoryId, list);
  }
  return catRows.map((c) => ({ ...c, subcategories: byCategory.get(c.id) ?? [] }));
}

export async function createPlaceCategory(name: string): Promise<PlaceCategoryItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(placeCategories)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: placeCategories.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(placeCategories).where(eq(placeCategories.name, trimmed));
  return existing;
}

export async function getPlaceCategory(id: number): Promise<PlaceCategoryItem | null> {
  const db = getDb();
  const [row] = await db.select().from(placeCategories).where(eq(placeCategories.id, id));
  return row ?? null;
}

export async function updatePlaceCategory(id: number, name: string): Promise<PlaceCategoryItem> {
  const db = getDb();
  const [updated] = await db
    .update(placeCategories)
    .set({ name: name.trim() })
    .where(eq(placeCategories.id, id))
    .returning();
  return updated;
}

// places.category is a plain free-text string (see the `places` table
// comment in schema.ts — matches how legacy stored it too), not an FK, so
// nothing at the DB level stops deleting a category still referenced by a
// place's `category` string. This checks that soft reference at the app
// level instead, same "block if still used" spirit as every FK-backed
// usage check elsewhere. `subcategoryCount` doubles as a real DB guard too
// — placeSubcategories.categoryId is onDelete: "restrict", so the DB would
// refuse this delete on its own if subcategories exist; checking it here
// just lets the caller explain why before hitting that error.
export type PlaceCategoryUsage = { placeCount: number; subcategoryCount: number };

export async function getPlaceCategoryUsage(id: number): Promise<PlaceCategoryUsage> {
  const db = getDb();
  const category = await getPlaceCategory(id);
  if (!category) return { placeCount: 0, subcategoryCount: 0 };
  const [placeRows, subcategoryRows] = await Promise.all([
    db.select({ id: places.id }).from(places).where(eq(places.category, category.name)),
    db.select({ id: placeSubcategories.id }).from(placeSubcategories).where(eq(placeSubcategories.categoryId, id)),
  ]);
  return { placeCount: placeRows.length, subcategoryCount: subcategoryRows.length };
}

export async function deletePlaceCategory(id: number): Promise<void> {
  const db = getDb();
  await db.delete(placeCategories).where(eq(placeCategories.id, id));
}

export async function createPlaceSubcategory(categoryId: number, name: string): Promise<PlaceSubcategoryItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(placeSubcategories)
    .values({ categoryId, name: trimmed })
    .onConflictDoNothing({ target: [placeSubcategories.categoryId, placeSubcategories.name] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db
    .select()
    .from(placeSubcategories)
    .where(and(eq(placeSubcategories.categoryId, categoryId), eq(placeSubcategories.name, trimmed)));
  return existing;
}

export async function getPlaceSubcategory(id: number): Promise<PlaceSubcategoryItem | null> {
  const db = getDb();
  const [row] = await db.select().from(placeSubcategories).where(eq(placeSubcategories.id, id));
  return row ?? null;
}

export async function updatePlaceSubcategory(id: number, name: string): Promise<PlaceSubcategoryItem> {
  const db = getDb();
  const [updated] = await db
    .update(placeSubcategories)
    .set({ name: name.trim() })
    .where(eq(placeSubcategories.id, id))
    .returning();
  return updated;
}

// Same soft-reference reasoning as getPlaceCategoryUsage — places.subcategory
// is free text, not an FK, so this checks the string match by hand.
export type PlaceSubcategoryUsage = { placeCount: number };

export async function getPlaceSubcategoryUsage(id: number): Promise<PlaceSubcategoryUsage> {
  const db = getDb();
  const subcategory = await getPlaceSubcategory(id);
  if (!subcategory) return { placeCount: 0 };
  const rows = await db.select({ id: places.id }).from(places).where(eq(places.subcategory, subcategory.name));
  return { placeCount: rows.length };
}

export async function deletePlaceSubcategory(id: number): Promise<void> {
  const db = getDb();
  await db.delete(placeSubcategories).where(eq(placeSubcategories.id, id));
}

// --- Game categories / subcategories / device types (catalog) ---------------
// See the `gameCategories`/`gameSubcategories`/`gameDeviceTypes` table
// comments in schema.ts (issue #68) — same "maintained catalog a picker
// reads from, games.type/subtype/gameSessions.deviceType stay free-text
// matched by name" shape as placeCategories/placeSubcategories above.

export type GameCategoryItem = { id: number; name: string };
export type GameSubcategoryItem = { id: number; categoryId: number; name: string };

export async function listGameCategories(): Promise<(GameCategoryItem & { subcategories: GameSubcategoryItem[] })[]> {
  const db = getDb();
  const [catRows, subRows] = await Promise.all([
    db.select().from(gameCategories).orderBy(asc(gameCategories.name)),
    db.select().from(gameSubcategories).orderBy(asc(gameSubcategories.name)),
  ]);
  const byCategory = new Map<number, GameSubcategoryItem[]>();
  for (const s of subRows) {
    const list = byCategory.get(s.categoryId) ?? [];
    list.push(s);
    byCategory.set(s.categoryId, list);
  }
  return catRows.map((c) => ({ ...c, subcategories: byCategory.get(c.id) ?? [] }));
}

export async function createGameCategory(name: string): Promise<GameCategoryItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(gameCategories)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: gameCategories.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(gameCategories).where(eq(gameCategories.name, trimmed));
  return existing;
}

export async function getGameCategory(id: number): Promise<GameCategoryItem | null> {
  const db = getDb();
  const [row] = await db.select().from(gameCategories).where(eq(gameCategories.id, id));
  return row ?? null;
}

export async function updateGameCategory(id: number, name: string): Promise<GameCategoryItem> {
  const db = getDb();
  const [updated] = await db
    .update(gameCategories)
    .set({ name: name.trim() })
    .where(eq(gameCategories.id, id))
    .returning();
  return updated;
}

// games.type is a plain free-text string (see the `games` table comment in
// schema.ts), not an FK, so this checks that soft reference at the app
// level — same reasoning as getPlaceCategoryUsage. subcategoryCount also
// doubles as a real DB guard: gameSubcategories.categoryId is onDelete:
// "restrict".
export type GameCategoryUsage = {
  gameCount: number;
  subcategoryCount: number;
  // Sessions of any game tagged with this category — a category has no
  // date of its own, so "when was this category played" means "when was a
  // game of this category's `type` logged" (#196).
  sessions: { date: string; gameName: string }[];
};

export async function getGameCategoryUsage(id: number): Promise<GameCategoryUsage> {
  const db = getDb();
  const category = await getGameCategory(id);
  if (!category) return { gameCount: 0, subcategoryCount: 0, sessions: [] };
  const [gameRows, subcategoryRows, sessionRows] = await Promise.all([
    db.select({ id: games.id }).from(games).where(eq(games.type, category.name)),
    db.select({ id: gameSubcategories.id }).from(gameSubcategories).where(eq(gameSubcategories.categoryId, id)),
    db
      .select({ date: gameSessions.date, gameName: games.name })
      .from(gameSessions)
      .innerJoin(games, eq(gameSessions.gameId, games.id))
      .where(eq(games.type, category.name))
      .orderBy(desc(gameSessions.date)),
  ]);
  return { gameCount: gameRows.length, subcategoryCount: subcategoryRows.length, sessions: sessionRows };
}

export async function deleteGameCategory(id: number): Promise<void> {
  const db = getDb();
  await db.delete(gameCategories).where(eq(gameCategories.id, id));
}

export async function createGameSubcategory(categoryId: number, name: string): Promise<GameSubcategoryItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(gameSubcategories)
    .values({ categoryId, name: trimmed })
    .onConflictDoNothing({ target: [gameSubcategories.categoryId, gameSubcategories.name] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db
    .select()
    .from(gameSubcategories)
    .where(and(eq(gameSubcategories.categoryId, categoryId), eq(gameSubcategories.name, trimmed)));
  return existing;
}

export async function getGameSubcategory(id: number): Promise<GameSubcategoryItem | null> {
  const db = getDb();
  const [row] = await db.select().from(gameSubcategories).where(eq(gameSubcategories.id, id));
  return row ?? null;
}

export async function updateGameSubcategory(id: number, name: string): Promise<GameSubcategoryItem> {
  const db = getDb();
  const [updated] = await db
    .update(gameSubcategories)
    .set({ name: name.trim() })
    .where(eq(gameSubcategories.id, id))
    .returning();
  return updated;
}

// Same soft-reference reasoning as getGameCategoryUsage — games.subtype is
// free text, not an FK.
export type GameSubcategoryUsage = { gameCount: number };

export async function getGameSubcategoryUsage(id: number): Promise<GameSubcategoryUsage> {
  const db = getDb();
  const subcategory = await getGameSubcategory(id);
  if (!subcategory) return { gameCount: 0 };
  const rows = await db.select({ id: games.id }).from(games).where(eq(games.subtype, subcategory.name));
  return { gameCount: rows.length };
}

export async function deleteGameSubcategory(id: number): Promise<void> {
  const db = getDb();
  await db.delete(gameSubcategories).where(eq(gameSubcategories.id, id));
}

// Named "device type" rather than "device" (issue #75 follow-up) — this is
// a category like "Console"/"PC"/"Phone", not a specific physical device.
export type GameDeviceTypeItem = { id: number; name: string };

export async function listGameDeviceTypes(): Promise<GameDeviceTypeItem[]> {
  const db = getDb();
  return db.select().from(gameDeviceTypes).orderBy(asc(gameDeviceTypes.name));
}

export async function createGameDeviceType(name: string): Promise<GameDeviceTypeItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(gameDeviceTypes)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: gameDeviceTypes.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(gameDeviceTypes).where(eq(gameDeviceTypes.name, trimmed));
  return existing;
}

export async function getGameDeviceType(id: number): Promise<GameDeviceTypeItem | null> {
  const db = getDb();
  const [row] = await db.select().from(gameDeviceTypes).where(eq(gameDeviceTypes.id, id));
  return row ?? null;
}

export async function updateGameDeviceType(id: number, name: string): Promise<GameDeviceTypeItem> {
  const db = getDb();
  const [updated] = await db
    .update(gameDeviceTypes)
    .set({ name: name.trim() })
    .where(eq(gameDeviceTypes.id, id))
    .returning();
  return updated;
}

// gameSessions.deviceType is a plain free-text string, not an FK — same
// soft-reference check as getEntertainmentLocationTypeUsage, just scoped to
// the one table that has a deviceType column.
export type GameDeviceTypeUsage = {
  sessionCount: number;
  sessions: { date: string; gameName: string }[];
};

export async function getGameDeviceTypeUsage(id: number): Promise<GameDeviceTypeUsage> {
  const db = getDb();
  const deviceType = await getGameDeviceType(id);
  if (!deviceType) return { sessionCount: 0, sessions: [] };
  const rows = await db
    .select({ date: gameSessions.date, gameName: games.name })
    .from(gameSessions)
    .innerJoin(games, eq(gameSessions.gameId, games.id))
    .where(eq(gameSessions.deviceType, deviceType.name))
    .orderBy(desc(gameSessions.date));
  return { sessionCount: rows.length, sessions: rows };
}

export async function deleteGameDeviceType(id: number): Promise<void> {
  const db = getDb();
  await db.delete(gameDeviceTypes).where(eq(gameDeviceTypes.id, id));
}

export type MetroItem = { id: number; name: string; country: string | null; alias: string | null };

export function validateMetroInput(body: unknown): Result<{ name: string; country: string | null; alias: string | null }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required" };
  const country = typeof b.country === "string" && b.country.trim() ? b.country.trim() : null;
  const alias = typeof b.alias === "string" && b.alias.trim() ? b.alias.trim() : null;
  return { ok: true, value: { name, country, alias } };
}

export async function listMetros(): Promise<MetroItem[]> {
  const db = getDb();
  return db.select().from(metros).orderBy(asc(metros.name));
}

export async function createMetro(input: { name: string; country: string | null; alias: string | null }): Promise<MetroItem> {
  const db = getDb();
  const trimmed = input.name.trim();
  const [inserted] = await db
    .insert(metros)
    .values({ name: trimmed, country: input.country, alias: input.alias })
    .onConflictDoNothing({ target: metros.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(metros).where(eq(metros.name, trimmed));
  return existing;
}

export async function getMetro(id: number): Promise<MetroItem | null> {
  const db = getDb();
  const [row] = await db.select().from(metros).where(eq(metros.id, id));
  return row ?? null;
}

export async function updateMetro(
  id: number,
  input: { name: string; country: string | null; alias: string | null }
): Promise<MetroItem> {
  const db = getDb();
  const [updated] = await db
    .update(metros)
    .set({ name: input.name.trim(), country: input.country, alias: input.alias })
    .where(eq(metros.id, id))
    .returning();
  return updated;
}

// places.metroId is onDelete: "set null" (unlike the "restrict" FKs
// elsewhere) — legacy's metro picker was an optional refinement on top of
// the Region/Municipality category special-case, not a hard dependency, so
// losing a metro here just clears the field on any place that had it. This
// is informational only: the caller can warn ("N places will lose their
// metro"), not block.
export type MetroUsage = { placeCount: number };

export async function getMetroUsage(id: number): Promise<MetroUsage> {
  const db = getDb();
  const rows = await db.select({ id: places.id }).from(places).where(eq(places.metroId, id));
  return { placeCount: rows.length };
}

export async function deleteMetro(id: number): Promise<void> {
  const db = getDb();
  await db.delete(metros).where(eq(metros.id, id));
}

// --- Sleep location types / subtypes (catalog) ------------------------------
// See the `sleepLocationTypes`/`sleepLocationSubtypes` table comments in
// schema.ts (issue #59) — same shape as placeCategories/placeSubcategories
// above: days.sleepLocationType/sleepLocationSubtype stay plain free-text
// strings, so there's no FK here to validate against on the days side either.

export type SleepLocationTypeItem = { id: number; name: string };
export type SleepLocationSubtypeItem = { id: number; typeId: number; name: string };

export async function listSleepLocationTypes(): Promise<(SleepLocationTypeItem & { subtypes: SleepLocationSubtypeItem[] })[]> {
  const db = getDb();
  const [typeRows, subtypeRows] = await Promise.all([
    db.select().from(sleepLocationTypes).orderBy(asc(sleepLocationTypes.name)),
    db.select().from(sleepLocationSubtypes).orderBy(asc(sleepLocationSubtypes.name)),
  ]);
  const byType = new Map<number, SleepLocationSubtypeItem[]>();
  for (const s of subtypeRows) {
    const list = byType.get(s.typeId) ?? [];
    list.push(s);
    byType.set(s.typeId, list);
  }
  return typeRows.map((t) => ({ ...t, subtypes: byType.get(t.id) ?? [] }));
}

export async function createSleepLocationType(name: string): Promise<SleepLocationTypeItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(sleepLocationTypes)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: sleepLocationTypes.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(sleepLocationTypes).where(eq(sleepLocationTypes.name, trimmed));
  return existing;
}

export async function getSleepLocationType(id: number): Promise<SleepLocationTypeItem | null> {
  const db = getDb();
  const [row] = await db.select().from(sleepLocationTypes).where(eq(sleepLocationTypes.id, id));
  return row ?? null;
}

export async function updateSleepLocationType(id: number, name: string): Promise<SleepLocationTypeItem> {
  const db = getDb();
  const [updated] = await db
    .update(sleepLocationTypes)
    .set({ name: name.trim() })
    .where(eq(sleepLocationTypes.id, id))
    .returning();
  return updated;
}

// days.sleepLocationType is a plain free-text string, not an FK, so this
// checks the soft reference by hand — same reasoning as
// getPlaceCategoryUsage. subtypeCount also doubles as a real DB guard —
// sleepLocationSubtypes.typeId is onDelete: "restrict".
export type SleepLocationTypeUsage = { dayCount: number; subtypeCount: number };

export async function getSleepLocationTypeUsage(id: number): Promise<SleepLocationTypeUsage> {
  const db = getDb();
  const type = await getSleepLocationType(id);
  if (!type) return { dayCount: 0, subtypeCount: 0 };
  const [dayRows, subtypeRows] = await Promise.all([
    db.select({ date: days.date }).from(days).where(eq(days.sleepLocationType, type.name)),
    db.select({ id: sleepLocationSubtypes.id }).from(sleepLocationSubtypes).where(eq(sleepLocationSubtypes.typeId, id)),
  ]);
  return { dayCount: dayRows.length, subtypeCount: subtypeRows.length };
}

export async function deleteSleepLocationType(id: number): Promise<void> {
  const db = getDb();
  await db.delete(sleepLocationTypes).where(eq(sleepLocationTypes.id, id));
}

export async function createSleepLocationSubtype(typeId: number, name: string): Promise<SleepLocationSubtypeItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(sleepLocationSubtypes)
    .values({ typeId, name: trimmed })
    .onConflictDoNothing({ target: [sleepLocationSubtypes.typeId, sleepLocationSubtypes.name] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db
    .select()
    .from(sleepLocationSubtypes)
    .where(and(eq(sleepLocationSubtypes.typeId, typeId), eq(sleepLocationSubtypes.name, trimmed)));
  return existing;
}

export async function getSleepLocationSubtype(id: number): Promise<SleepLocationSubtypeItem | null> {
  const db = getDb();
  const [row] = await db.select().from(sleepLocationSubtypes).where(eq(sleepLocationSubtypes.id, id));
  return row ?? null;
}

export async function updateSleepLocationSubtype(id: number, name: string): Promise<SleepLocationSubtypeItem> {
  const db = getDb();
  const [updated] = await db
    .update(sleepLocationSubtypes)
    .set({ name: name.trim() })
    .where(eq(sleepLocationSubtypes.id, id))
    .returning();
  return updated;
}

// Same soft-reference reasoning as getSleepLocationTypeUsage —
// days.sleepLocationSubtype is free text, not an FK.
export type SleepLocationSubtypeUsage = { dayCount: number };

export async function getSleepLocationSubtypeUsage(id: number): Promise<SleepLocationSubtypeUsage> {
  const db = getDb();
  const subtype = await getSleepLocationSubtype(id);
  if (!subtype) return { dayCount: 0 };
  const rows = await db.select({ date: days.date }).from(days).where(eq(days.sleepLocationSubtype, subtype.name));
  return { dayCount: rows.length };
}

export async function deleteSleepLocationSubtype(id: number): Promise<void> {
  const db = getDb();
  await db.delete(sleepLocationSubtypes).where(eq(sleepLocationSubtypes.id, id));
}

// --- Entertainment location types (catalog) ---------------------------------
// See the `entertainmentLocationTypes` table comment in schema.ts (issue
// #59) — backs the free-text `locationType` column shared by movieWatches,
// tvEpisodeWatches, bookReadingSessions, sportsWatches, and gameSessions, all
// matched by name, not an FK.

export type EntertainmentLocationTypeItem = { id: number; name: string };

export async function listEntertainmentLocationTypes(): Promise<EntertainmentLocationTypeItem[]> {
  const db = getDb();
  return db.select().from(entertainmentLocationTypes).orderBy(asc(entertainmentLocationTypes.name));
}

export async function createEntertainmentLocationType(name: string): Promise<EntertainmentLocationTypeItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(entertainmentLocationTypes)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: entertainmentLocationTypes.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(entertainmentLocationTypes).where(eq(entertainmentLocationTypes.name, trimmed));
  return existing;
}

export async function getEntertainmentLocationType(id: number): Promise<EntertainmentLocationTypeItem | null> {
  const db = getDb();
  const [row] = await db.select().from(entertainmentLocationTypes).where(eq(entertainmentLocationTypes.id, id));
  return row ?? null;
}

export async function updateEntertainmentLocationType(id: number, name: string): Promise<EntertainmentLocationTypeItem> {
  const db = getDb();
  const [updated] = await db
    .update(entertainmentLocationTypes)
    .set({ name: name.trim() })
    .where(eq(entertainmentLocationTypes.id, id))
    .returning();
  return updated;
}

// Every one of the five entertainment tables' locationType columns is a
// plain free-text string matched by name, not an FK (same reasoning as
// getPlaceCategoryUsage) — so this checks all five soft references by hand.
export type EntertainmentLocationTypeUsage = {
  movieCount: number;
  tvEpisodeCount: number;
  bookCount: number;
  sportsCount: number;
  gameCount: number;
  // Merged across all five tables and re-sorted by date — the only usage
  // history here that spans more than one source table (#196), since a
  // location type is shared across every entertainment kind rather than
  // scoped to one.
  history: { date: string; kind: string; label: string | null }[];
};

export async function getEntertainmentLocationTypeUsage(id: number): Promise<EntertainmentLocationTypeUsage> {
  const db = getDb();
  const type = await getEntertainmentLocationType(id);
  if (!type) return { movieCount: 0, tvEpisodeCount: 0, bookCount: 0, sportsCount: 0, gameCount: 0, history: [] };
  const [movieRows, tvRows, bookRows, sportsRows, gameRows] = await Promise.all([
    db
      .select({ date: movieWatches.date, label: movies.title })
      .from(movieWatches)
      .innerJoin(movies, eq(movieWatches.movieId, movies.id))
      .where(eq(movieWatches.locationType, type.name)),
    // tvEpisodeWatches.date is nullable (a legacy "watched at some point,
    // exact date unknown" bulk mark, see the table's schema.ts comment) —
    // there's no day page to link a null date to, so those rows are
    // excluded from history but still counted below.
    db
      .select({
        date: tvEpisodeWatches.date,
        showTitle: tvShows.title,
        season: tvEpisodes.season,
        episode: tvEpisodes.episode,
      })
      .from(tvEpisodeWatches)
      .innerJoin(tvEpisodes, eq(tvEpisodeWatches.episodeId, tvEpisodes.id))
      .innerJoin(tvShows, eq(tvEpisodes.showId, tvShows.id))
      .where(and(eq(tvEpisodeWatches.locationType, type.name), isNotNull(tvEpisodeWatches.date))),
    db
      .select({ date: bookReadingSessions.date, label: books.title })
      .from(bookReadingSessions)
      .innerJoin(books, eq(bookReadingSessions.bookId, books.id))
      .where(eq(bookReadingSessions.locationType, type.name)),
    db
      .select({ date: sportsWatches.date, homeTeamName: homeSportsTeams.name, awayTeamName: awaySportsTeams.name })
      .from(sportsWatches)
      .leftJoin(homeSportsTeams, eq(sportsWatches.homeTeamId, homeSportsTeams.id))
      .leftJoin(awaySportsTeams, eq(sportsWatches.awayTeamId, awaySportsTeams.id))
      .where(eq(sportsWatches.locationType, type.name)),
    db
      .select({ date: gameSessions.date, label: games.name })
      .from(gameSessions)
      .innerJoin(games, eq(gameSessions.gameId, games.id))
      .where(eq(gameSessions.locationType, type.name)),
  ]);

  const history = [
    ...movieRows.map((r) => ({ date: r.date, kind: "Movie", label: r.label as string | null })),
    ...tvRows.map((r) => ({ date: r.date as string, kind: "TV", label: `${r.showTitle} S${r.season}E${r.episode}` })),
    ...bookRows.map((r) => ({ date: r.date, kind: "Book", label: r.label as string | null })),
    ...sportsRows.map((r) => ({
      date: r.date,
      kind: "Sports",
      label: r.homeTeamName && r.awayTeamName ? formatMatchup(r.awayTeamName, r.homeTeamName) : null,
    })),
    ...gameRows.map((r) => ({ date: r.date, kind: "Game", label: r.label as string | null })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return {
    movieCount: movieRows.length,
    tvEpisodeCount: tvRows.length,
    bookCount: bookRows.length,
    sportsCount: sportsRows.length,
    gameCount: gameRows.length,
    history,
  };
}

export async function deleteEntertainmentLocationType(id: number): Promise<void> {
  const db = getDb();
  await db.delete(entertainmentLocationTypes).where(eq(entertainmentLocationTypes.id, id));
}

// --- Sports seasons (catalog, scoped per league) -----------------------------
// See the `sportsSeasons` table comment in schema.ts (issue #61) — same
// shape as placeSubcategories/sleepLocationSubtypes: sportsWatches.season
// stays a plain free-text string matched by name, so there's no FK here to
// validate against on the sportsWatches side.

export type SportsSeasonItem = { id: number; leagueId: number; name: string };

export async function listSportsSeasonsByLeague(leagueId: number): Promise<SportsSeasonItem[]> {
  const db = getDb();
  return db.select().from(sportsSeasons).where(eq(sportsSeasons.leagueId, leagueId)).orderBy(asc(sportsSeasons.name));
}

export async function createSportsSeason(leagueId: number, name: string): Promise<SportsSeasonItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(sportsSeasons)
    .values({ leagueId, name: trimmed })
    .onConflictDoNothing({ target: [sportsSeasons.leagueId, sportsSeasons.name] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db
    .select()
    .from(sportsSeasons)
    .where(and(eq(sportsSeasons.leagueId, leagueId), eq(sportsSeasons.name, trimmed)));
  return existing;
}

export async function getSportsSeason(id: number): Promise<SportsSeasonItem | null> {
  const db = getDb();
  const [row] = await db.select().from(sportsSeasons).where(eq(sportsSeasons.id, id));
  return row ?? null;
}

export async function updateSportsSeason(id: number, name: string): Promise<SportsSeasonItem> {
  const db = getDb();
  const [updated] = await db
    .update(sportsSeasons)
    .set({ name: name.trim() })
    .where(eq(sportsSeasons.id, id))
    .returning();
  return updated;
}

// Same soft-reference reasoning as getSleepLocationTypeUsage —
// sportsWatches.season is free text, not an FK.
export type SportsSeasonUsage = { watchCount: number };

export async function getSportsSeasonUsage(id: number): Promise<SportsSeasonUsage> {
  const db = getDb();
  const season = await getSportsSeason(id);
  if (!season) return { watchCount: 0 };
  const rows = await db.select({ id: sportsWatches.id }).from(sportsWatches).where(eq(sportsWatches.season, season.name));
  return { watchCount: rows.length };
}

export async function deleteSportsSeason(id: number): Promise<void> {
  const db = getDb();
  await db.delete(sportsSeasons).where(eq(sportsSeasons.id, id));
}

// --- Sports divisions (catalog, scoped per league) ---------------------------
// See the `sportsDivisions` table comment in schema.ts (issue #71) — same
// shape as sportsSeasons above, just backing sportsTeams.division instead of
// sportsWatches.season, so usage below counts teams, not watches.

export type SportsDivisionItem = { id: number; leagueId: number; name: string };

export async function listSportsDivisionsByLeague(leagueId: number): Promise<SportsDivisionItem[]> {
  const db = getDb();
  return db.select().from(sportsDivisions).where(eq(sportsDivisions.leagueId, leagueId)).orderBy(asc(sportsDivisions.name));
}

export async function createSportsDivision(leagueId: number, name: string): Promise<SportsDivisionItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(sportsDivisions)
    .values({ leagueId, name: trimmed })
    .onConflictDoNothing({ target: [sportsDivisions.leagueId, sportsDivisions.name] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db
    .select()
    .from(sportsDivisions)
    .where(and(eq(sportsDivisions.leagueId, leagueId), eq(sportsDivisions.name, trimmed)));
  return existing;
}

export async function getSportsDivision(id: number): Promise<SportsDivisionItem | null> {
  const db = getDb();
  const [row] = await db.select().from(sportsDivisions).where(eq(sportsDivisions.id, id));
  return row ?? null;
}

export async function updateSportsDivision(id: number, name: string): Promise<SportsDivisionItem> {
  const db = getDb();
  const [updated] = await db
    .update(sportsDivisions)
    .set({ name: name.trim() })
    .where(eq(sportsDivisions.id, id))
    .returning();
  return updated;
}

// Same soft-reference reasoning as getSportsSeasonUsage — sportsTeams.division
// is free text, not an FK.
export type SportsDivisionUsage = { teamCount: number };

export async function getSportsDivisionUsage(id: number): Promise<SportsDivisionUsage> {
  const db = getDb();
  const division = await getSportsDivision(id);
  if (!division) return { teamCount: 0 };
  const rows = await db.select({ id: sportsTeams.id }).from(sportsTeams).where(eq(sportsTeams.division, division.name));
  return { teamCount: rows.length };
}

export async function deleteSportsDivision(id: number): Promise<void> {
  const db = getDb();
  await db.delete(sportsDivisions).where(eq(sportsDivisions.id, id));
}

// --- Sports game types (catalog) ---------------------------------------------
// See the `sportsGameTypes` table comment in schema.ts (issue #61) — flat,
// mirrors entertainmentLocationTypes exactly. sportsWatches.gameType stays
// free text matched by name, not an FK.

export type SportsGameTypeItem = { id: number; name: string };

export async function listSportsGameTypes(): Promise<SportsGameTypeItem[]> {
  const db = getDb();
  return db.select().from(sportsGameTypes).orderBy(asc(sportsGameTypes.name));
}

export async function createSportsGameType(name: string): Promise<SportsGameTypeItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(sportsGameTypes)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: sportsGameTypes.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(sportsGameTypes).where(eq(sportsGameTypes.name, trimmed));
  return existing;
}

export async function getSportsGameType(id: number): Promise<SportsGameTypeItem | null> {
  const db = getDb();
  const [row] = await db.select().from(sportsGameTypes).where(eq(sportsGameTypes.id, id));
  return row ?? null;
}

export async function updateSportsGameType(id: number, name: string): Promise<SportsGameTypeItem> {
  const db = getDb();
  const [updated] = await db
    .update(sportsGameTypes)
    .set({ name: name.trim() })
    .where(eq(sportsGameTypes.id, id))
    .returning();
  return updated;
}

export type SportsGameTypeUsage = { watchCount: number; watches: SportsWatchHistoryEntry[] };

export async function getSportsGameTypeUsage(id: number): Promise<SportsGameTypeUsage> {
  const db = getDb();
  const gameType = await getSportsGameType(id);
  if (!gameType) return { watchCount: 0, watches: [] };
  const rows = await db
    .select({
      date: sportsWatches.date,
      season: sportsWatches.season,
      gameType: sportsWatches.gameType,
      homeTeamName: homeSportsTeams.name,
      awayTeamName: awaySportsTeams.name,
      watchedLive: sportsWatches.watchedLive,
      durationMinutes: sportsWatches.durationMinutes,
      locationType: sportsWatches.locationType,
    })
    .from(sportsWatches)
    .leftJoin(homeSportsTeams, eq(sportsWatches.homeTeamId, homeSportsTeams.id))
    .leftJoin(awaySportsTeams, eq(sportsWatches.awayTeamId, awaySportsTeams.id))
    .where(eq(sportsWatches.gameType, gameType.name))
    .orderBy(desc(sportsWatches.date));
  return { watchCount: rows.length, watches: rows };
}

export async function deleteSportsGameType(id: number): Promise<void> {
  const db = getDb();
  await db.delete(sportsGameTypes).where(eq(sportsGameTypes.id, id));
}

// --- Sports league types (catalog) --------------------------------------------
// See the `sportsLeagueTypes` table comment in schema.ts (#706) — flat,
// mirrors sportsGameTypes. sportsLeagues.type stays free text matched by
// name, not an FK.

export type SportsLeagueTypeItem = { id: number; name: string };

export async function listSportsLeagueTypes(): Promise<SportsLeagueTypeItem[]> {
  const db = getDb();
  return db.select().from(sportsLeagueTypes).orderBy(asc(sportsLeagueTypes.name));
}

export async function createSportsLeagueType(name: string): Promise<SportsLeagueTypeItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(sportsLeagueTypes)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: sportsLeagueTypes.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(sportsLeagueTypes).where(eq(sportsLeagueTypes.name, trimmed));
  return existing;
}

export async function getSportsLeagueType(id: number): Promise<SportsLeagueTypeItem | null> {
  const db = getDb();
  const [row] = await db.select().from(sportsLeagueTypes).where(eq(sportsLeagueTypes.id, id));
  return row ?? null;
}

export async function updateSportsLeagueType(id: number, name: string): Promise<SportsLeagueTypeItem> {
  const db = getDb();
  const [updated] = await db
    .update(sportsLeagueTypes)
    .set({ name: name.trim() })
    .where(eq(sportsLeagueTypes.id, id))
    .returning();
  return updated;
}

export type SportsLeagueTypeUsage = { leagueCount: number; leagues: { id: number; name: string }[] };

export async function getSportsLeagueTypeUsage(id: number): Promise<SportsLeagueTypeUsage> {
  const db = getDb();
  const leagueType = await getSportsLeagueType(id);
  if (!leagueType) return { leagueCount: 0, leagues: [] };
  const rows = await db
    .select({ id: sportsLeagues.id, name: sportsLeagues.name })
    .from(sportsLeagues)
    .where(eq(sportsLeagues.type, leagueType.name))
    .orderBy(asc(sportsLeagues.name));
  return { leagueCount: rows.length, leagues: rows };
}

export async function deleteSportsLeagueType(id: number): Promise<void> {
  const db = getDb();
  await db.delete(sportsLeagueTypes).where(eq(sportsLeagueTypes.id, id));
}

// --- Music: genre groups (catalog) -----------------------------------------
// See the `genreGroups`/`genres` table comments in schema.ts. Genre rows
// themselves are resolved automatically from Spotify at import time
// (src/lib/music-import.ts) — there's no API-derivable mapping from a
// specific Spotify tag up to a broad bucket like "Rock", so that grouping
// is hand-curated here, same "+ New" / assign flow as tags on people.

export type GenreGroupItem = { id: number; name: string; color: string | null };

const GENRE_GROUP_COLUMNS = { id: genreGroups.id, name: genreGroups.name, color: genreGroups.color };

export function validateGenreGroupInput(body: unknown): Result<{ name: string; color: string | null }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required" };
  const color = parseOptionalHexColor(b.color);
  if (!color.ok) return { ok: false, error: "Color must be in format #xxxxxx" };
  return { ok: true, value: { name, color: color.value } };
}

export async function listGenreGroups(): Promise<(GenreGroupItem & { genreCount: number })[]> {
  const db = getDb();
  return db
    .select({ ...GENRE_GROUP_COLUMNS, genreCount: count(genres.id) })
    .from(genreGroups)
    .leftJoin(genres, eq(genres.groupId, genreGroups.id))
    .groupBy(genreGroups.id, genreGroups.name, genreGroups.color)
    .orderBy(asc(genreGroups.name));
}

export async function createGenreGroup(input: { name: string; color: string | null }): Promise<GenreGroupItem> {
  const db = getDb();
  const [inserted] = await db
    .insert(genreGroups)
    .values({ name: input.name.trim(), color: input.color })
    .returning(GENRE_GROUP_COLUMNS);
  return inserted;
}

export async function getGenreGroup(id: number): Promise<GenreGroupItem | null> {
  const db = getDb();
  const [row] = await db.select(GENRE_GROUP_COLUMNS).from(genreGroups).where(eq(genreGroups.id, id));
  return row ?? null;
}

export async function updateGenreGroup(
  id: number,
  input: { name: string; color: string | null }
): Promise<GenreGroupItem> {
  const db = getDb();
  const [updated] = await db
    .update(genreGroups)
    .set({ name: input.name.trim(), color: input.color })
    .where(eq(genreGroups.id, id))
    .returning(GENRE_GROUP_COLUMNS);
  return updated;
}

export type GenreGroupUsage = { genres: { id: number; name: string }[] };

export async function getGenreGroupUsage(id: number): Promise<GenreGroupUsage> {
  const db = getDb();
  const rows = await db
    .select({ id: genres.id, name: genres.name })
    .from(genres)
    .where(eq(genres.groupId, id))
    .orderBy(asc(genres.name));
  return { genres: rows };
}

export async function deleteGenreGroup(id: number): Promise<void> {
  const db = getDb();
  await db.delete(genreGroups).where(eq(genreGroups.id, id));
}

// --- Music: genres (read + assign group) ------------------------------------
// No create/delete here — genre rows come from the Spotify import pipeline
// only, never hand-typed. The only admin action is assigning (or clearing)
// a genre's group.

export type GenreItem = { id: number; name: string; groupId: number | null };

/** Genres with their artist count and listening time (#540): `hours` is
 * every listen of every artist carrying the genre, credited in full, so
 * genres overlap and don't sum to total listening — fine for ranking which
 * ungrouped genre to assign first, which is all this is for. Most-listened
 * first. */
export async function listGenres(): Promise<(GenreItem & { artistCount: number; hours: number })[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: genres.id,
      name: genres.name,
      groupId: genres.groupId,
      artistCount: count(artistGenres.artistId),
      ms: sql<string | null>`coalesce(sum(l.ms), 0)`,
    })
    .from(genres)
    .leftJoin(artistGenres, eq(artistGenres.genreId, genres.id))
    .leftJoin(
      sql`(select artist_id, sum(ms_played) as ms from music_listens group by artist_id) l`,
      sql`l.artist_id = ${artistGenres.artistId}`,
    )
    .groupBy(genres.id, genres.name, genres.groupId)
    .orderBy(asc(genres.name));
  return rows
    .map(({ ms, ...g }) => ({ ...g, hours: Number(ms ?? 0) / MS_PER_HOUR }))
    .sort((a, b) => b.hours - a.hours);
}

export async function updateGenreGroupAssignment(id: number, groupId: number | null): Promise<GenreItem> {
  const db = getDb();
  const [updated] = await db
    .update(genres)
    .set({ groupId })
    .where(eq(genres.id, id))
    .returning({ id: genres.id, name: genres.name, groupId: genres.groupId });
  return updated;
}

export async function getGenre(id: number): Promise<GenreItem | null> {
  const db = getDb();
  const [row] = await db
    .select({ id: genres.id, name: genres.name, groupId: genres.groupId })
    .from(genres)
    .where(eq(genres.id, id));
  return row ?? null;
}

// --- Music: artists (read + edit aliases) ------------------------------------
// No create/delete either — artist rows come from the import pipeline,
// resolved by the export's artist name (src/lib/music-import.ts). The
// admin action here is fixing up `aliases` so a future import's
// name-matching catches an alternate spelling instead of creating a
// duplicate artist.

export type ArtistItem = { id: number; name: string; aliases: string[]; spotifyId: string | null };

export function validateArtistAliasesInput(body: unknown): Result<{ aliases: string[] }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.aliases) || !b.aliases.every((a) => typeof a === "string")) {
    return { ok: false, error: "aliases must be an array of strings" };
  }
  const aliases = [...new Set(b.aliases.map((a) => a.trim()).filter(Boolean))];
  return { ok: true, value: { aliases } };
}

/** An artist as the manage list shows it (#540): their genres, whether any
 * of those genres has a genre group, and how long I've listened to them.
 * `hasGroup` is what the Music Trend's "No group" band is made of — an
 * artist with no genres at all and one whose genres are all ungrouped both
 * land there — so the list can be filtered to exactly those. */
export type ArtistListItem = ArtistItem & { genres: string[]; hasGroup: boolean; hours: number };

const MS_PER_HOUR = 3_600_000;

/** Every artist, **most-listened first** (#540) — so the biggest gaps in the
 * catalog are the first ones you meet. Listening time is `sum(ms_played)`,
 * the same measure as the leaderboards and the Music Trend; ties (and the
 * never-played) fall back to name order. */
export async function listArtists(): Promise<ArtistListItem[]> {
  const db = getDb();
  const listened = db
    .select({ artistId: musicListens.artistId, ms: sum(musicListens.msPlayed).as("ms") })
    .from(musicListens)
    .groupBy(musicListens.artistId)
    .as("listened");
  const rows = await db
    .select({
      id: artists.id,
      name: artists.name,
      aliases: artists.aliases,
      spotifyId: artists.spotifyId,
      genreName: genres.name,
      genreGroupId: genres.groupId,
      ms: listened.ms,
    })
    .from(artists)
    .leftJoin(artistGenres, eq(artistGenres.artistId, artists.id))
    .leftJoin(genres, eq(genres.id, artistGenres.genreId))
    .leftJoin(listened, eq(listened.artistId, artists.id))
    .orderBy(asc(artists.name));

  const byArtist = new Map<number, ArtistListItem>();
  for (const row of rows) {
    let entry = byArtist.get(row.id);
    if (!entry) {
      entry = {
        id: row.id,
        name: row.name,
        aliases: row.aliases,
        spotifyId: row.spotifyId,
        genres: [],
        hasGroup: false,
        hours: Number(row.ms ?? 0) / MS_PER_HOUR,
      };
      byArtist.set(row.id, entry);
    }
    if (row.genreName) entry.genres.push(row.genreName);
    if (row.genreGroupId !== null) entry.hasGroup = true;
  }
  // Rows came back name-ordered and Map keeps insertion order, so a stable
  // sort on hours alone leaves ties alphabetical.
  return [...byArtist.values()].sort((a, b) => b.hours - a.hours);
}

// Unlike listArtists (genre names only, for search/browse display), the
// detail page needs genre ids too so it can offer a remove button per tag
// (#248).
export type ArtistGenreItem = { id: number; name: string };

export async function getArtist(id: number): Promise<(ArtistItem & { genres: ArtistGenreItem[] }) | null> {
  const db = getDb();
  const rows = await db
    .select({
      id: artists.id,
      name: artists.name,
      aliases: artists.aliases,
      spotifyId: artists.spotifyId,
      genreId: genres.id,
      genreName: genres.name,
    })
    .from(artists)
    .leftJoin(artistGenres, eq(artistGenres.artistId, artists.id))
    .leftJoin(genres, eq(genres.id, artistGenres.genreId))
    .where(eq(artists.id, id));
  if (rows.length === 0) return null;

  const [first] = rows;
  return {
    id: first.id,
    name: first.name,
    aliases: first.aliases,
    spotifyId: first.spotifyId,
    genres: rows
      .filter((r): r is typeof r & { genreId: number; genreName: string } => r.genreId !== null && r.genreName !== null)
      .map((r) => ({ id: r.genreId, name: r.genreName })),
  };
}

export async function updateArtistAliases(id: number, aliases: string[]): Promise<ArtistItem> {
  const db = getDb();
  const [updated] = await db
    .update(artists)
    .set({ aliases })
    .where(eq(artists.id, id))
    .returning({ id: artists.id, name: artists.name, aliases: artists.aliases, spotifyId: artists.spotifyId });
  return updated;
}

// Manual genre add/remove per artist (#248) — restricted to genre rows that
// already exist in the catalog (picked via a <Select> on the artist detail
// page, never hand-typed) so this can't fragment the curated Spotify tag
// set the same way a free-text add would. Covers two distinct problems with
// one UI: a genre Spotify never resolved (add it), and a wrong one Spotify
// did resolve — e.g. an artist picking up a one-off tag from a single
// outlier track — since remove is just as available as add.
export function validateArtistGenreInput(body: unknown): Result<{ genreId: number }> {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.genreId !== "number" || !Number.isInteger(b.genreId)) {
    return { ok: false, error: "Invalid genreId" };
  }
  return { ok: true, value: { genreId: b.genreId } };
}

export async function addArtistGenre(artistId: number, genreId: number): Promise<void> {
  const db = getDb();
  await db.insert(artistGenres).values({ artistId, genreId }).onConflictDoNothing();
}

export async function removeArtistGenre(artistId: number, genreId: number): Promise<void> {
  const db = getDb();
  await db.delete(artistGenres).where(and(eq(artistGenres.artistId, artistId), eq(artistGenres.genreId, genreId)));
}

// --- Music: podcast categories (catalog) -------------------------------------
// "A simple category catalog" per issue #76 — same shallow shape as place
// categories. No color: podcasts aren't charted by category the way music
// genres are, at least not yet.

export type PodcastCategoryItem = { id: number; name: string };

export async function listPodcastCategories(): Promise<(PodcastCategoryItem & { showCount: number })[]> {
  const db = getDb();
  return db
    .select({ id: podcastCategories.id, name: podcastCategories.name, showCount: count(podcastShows.id) })
    .from(podcastCategories)
    .leftJoin(podcastShows, eq(podcastShows.categoryId, podcastCategories.id))
    .groupBy(podcastCategories.id, podcastCategories.name)
    .orderBy(asc(podcastCategories.name));
}

export async function createPodcastCategory(name: string): Promise<PodcastCategoryItem> {
  const db = getDb();
  const trimmed = name.trim();
  const [inserted] = await db
    .insert(podcastCategories)
    .values({ name: trimmed })
    .onConflictDoNothing({ target: podcastCategories.name })
    .returning();
  if (inserted) return inserted;
  const [existing] = await db.select().from(podcastCategories).where(eq(podcastCategories.name, trimmed));
  return existing;
}

export async function getPodcastCategory(id: number): Promise<PodcastCategoryItem | null> {
  const db = getDb();
  const [row] = await db.select().from(podcastCategories).where(eq(podcastCategories.id, id));
  return row ?? null;
}

export async function updatePodcastCategory(id: number, name: string): Promise<PodcastCategoryItem> {
  const db = getDb();
  const [updated] = await db
    .update(podcastCategories)
    .set({ name: name.trim() })
    .where(eq(podcastCategories.id, id))
    .returning();
  return updated;
}

export type PodcastCategoryUsage = { shows: { id: number; name: string }[] };

export async function getPodcastCategoryUsage(id: number): Promise<PodcastCategoryUsage> {
  const db = getDb();
  const rows = await db
    .select({ id: podcastShows.id, name: podcastShows.name })
    .from(podcastShows)
    .where(eq(podcastShows.categoryId, id))
    .orderBy(asc(podcastShows.name));
  return { shows: rows };
}

export async function deletePodcastCategory(id: number): Promise<void> {
  const db = getDb();
  await db.delete(podcastCategories).where(eq(podcastCategories.id, id));
}

// --- Music: podcast shows (read + assign category) ---------------------------
// No create/delete here either — same reasoning as artists: rows come from
// the import pipeline, the admin action is assigning a category.

export type PodcastShowItem = { id: number; name: string; categoryId: number | null };

export async function listPodcastShows(): Promise<PodcastShowItem[]> {
  const db = getDb();
  return db
    .select({ id: podcastShows.id, name: podcastShows.name, categoryId: podcastShows.categoryId })
    .from(podcastShows)
    .orderBy(asc(podcastShows.name));
}

export async function getPodcastShow(id: number): Promise<PodcastShowItem | null> {
  const db = getDb();
  const [row] = await db
    .select({ id: podcastShows.id, name: podcastShows.name, categoryId: podcastShows.categoryId })
    .from(podcastShows)
    .where(eq(podcastShows.id, id));
  return row ?? null;
}

export async function updatePodcastShowCategory(id: number, categoryId: number | null): Promise<PodcastShowItem> {
  const db = getDb();
  const [updated] = await db
    .update(podcastShows)
    .set({ categoryId })
    .where(eq(podcastShows.id, id))
    .returning({ id: podcastShows.id, name: podcastShows.name, categoryId: podcastShows.categoryId });
  return updated;
}
