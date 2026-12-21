import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { drizzle as drizzleNode } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "./schema.ts";

export type Db = PgDatabase<any, typeof schema>;
export type DbHandle = {
  db: Db;
  mode: "postgres" | "pglite";
  close: () => Promise<void>;
  exec: (sql: string) => Promise<void>;
};

let cached: Promise<DbHandle> | null = null;

function pgliteDir(): string {
  if (process.env.PGLITE_DIR) return process.env.PGLITE_DIR;
  // DATA_DIR lets a deployment put PGlite on a persistent disk without
  // spelling out PGLITE_DIR itself.
  if (process.env.DATA_DIR) return resolve(process.env.DATA_DIR, "pglite");
  // Anchor to the repo root (packages/database/src -> ../../..), NOT cwd:
  // workspace scripts run with cwd=apps/api or packages/database, which would
  // otherwise open three different empty databases (migrate/dev/test split-brain).
  return resolve(import.meta.dirname, "..", "..", "..", "data", "pglite");
}

async function createHandle(): Promise<DbHandle> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new Pool({ connectionString: url, max: 10 });
    const db = drizzleNode(pool, { schema }) as unknown as Db;
    return {
      db,
      mode: "postgres",
      close: () => pool.end(),
      exec: async (sql) => {
        await pool.query(sql);
      },
    };
  }
  const dir = pgliteDir();
  if (dir !== ":memory:") await mkdir(dirname(dir), { recursive: true });
  const client = await PGlite.create(dir === ":memory:" ? { dataDir: "memory://" } : { dataDir: dir });
  const db = drizzlePglite(client, { schema }) as unknown as Db;
  return {
    db,
    mode: "pglite",
    close: () => client.close(),
    exec: async (sql) => {
      await client.exec(sql);
    },
  };
}

export function getDbHandle(): Promise<DbHandle> {
  cached ??= createHandle();
  return cached;
}

export async function getDb(): Promise<Db> {
  return (await getDbHandle()).db;
}

export async function closeDb(): Promise<void> {
  if (cached) {
    await (await cached).close();
    cached = null;
  }
}

export function migrationsDir(): string {
  const candidates = [
    resolve(process.cwd(), "packages", "database", "migrations"),
    resolve(process.cwd(), "migrations"),
    resolve(import.meta.dirname, "..", "migrations"),
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  return candidates[0]!;
}

export { schema };
