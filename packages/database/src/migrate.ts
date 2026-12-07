import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { getDbHandle, migrationsDir } from "./client.ts";
import { isMain } from "./is-main.ts";

/**
 * Applies every .sql migration in order, recording applied migrations in
 * __patchline_migrations so reruns are no-ops. Works on PGlite and Postgres.
 */
export async function migrate(): Promise<string[]> {
  const handle = await getDbHandle();
  const dir = migrationsDir();
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  await handle.db.execute(
    sql`CREATE TABLE IF NOT EXISTS __patchline_migrations (name text primary key, applied_at timestamptz not null default now())`,
  );
  const done = await handle.db.execute<{ name: string }>(sql`SELECT name FROM __patchline_migrations`);
  const applied = new Set((done.rows as { name: string }[]).map((r) => r.name));
  const newly: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = await readFile(join(dir, file), "utf8");
    await handle.exec(body);
    await handle.db.execute(
      sql`INSERT INTO __patchline_migrations (name) VALUES (${file}) ON CONFLICT DO NOTHING`,
    );
    newly.push(file);
  }
  return newly;
}

if (isMain(import.meta.url)) {
  const files = await migrate();
  console.log(files.length ? `Applied ${files.length} migration(s): ${files.join(", ")}` : "Database up to date.");
  if (!process.env.DATABASE_URL) await (await getDbHandle()).close();
}
