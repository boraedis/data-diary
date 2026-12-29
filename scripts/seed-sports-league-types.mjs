/**
 * One-time seed of the sports_league_types catalog (#706) from the types
 * already typed on leagues. The league forms used to take type as free text;
 * they now pick from this catalog, and a schema push only creates the table
 * empty. Until this runs, existing leagues still show their type (the select
 * keeps an unlisted value), it just isn't offered for other leagues.
 *
 * Copies values exactly as stored, since leagues match the catalog by name.
 * Near-duplicates ("pro"/"Pro") both come across: fix those on the leagues,
 * then delete the leftover from Manage League Types.
 *
 * Safe to re-run: names already in the catalog are skipped.
 *
 *   DATABASE_URL=postgres://... npm run seed:sports-league-types
 */
import pg from "pg";
import { guardAgainstProd } from "./lib/prod-guard.mjs";

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL to the Postgres connection string to seed.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function main() {
  // Writes unconditionally, so the prod check runs before anything else —
  // see scripts/lib/prod-guard.mjs.
  await guardAgainstProd({ scriptName: "seed-sports-league-types.mjs" });

  const { rows } = await pool.query(
    `insert into sports_league_types (name)
     select distinct type from sports_leagues where type is not null and trim(type) <> ''
     on conflict (name) do nothing
     returning name`
  );
  console.log(rows.length > 0 ? `Added: ${rows.map((r) => r.name).join(", ")}` : "Nothing to add.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
