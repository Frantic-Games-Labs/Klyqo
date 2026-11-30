import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as typeof globalThis & {
  __klyqoPgPool?: Pool;
  __klyqoPgUrl?: string;
};

export function getCleanDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() ?? "";
  // Strip accidental surrounding quotes or "psql '...'" wrapper pasted from Neon/Supabase UI
  const noPsql = raw.replace(/^psql\s+/i, "").trim();
  return noPsql.replace(/^['"]|['"]$/g, "").trim();
}

export function hasDatabaseUrl(): boolean {
  return getCleanDatabaseUrl().length > 0;
}

function shouldUseSsl(connStr: string): false | { rejectUnauthorized: boolean } {
  if (/sslmode=disable/i.test(connStr)) return false;
  if (/localhost|127\.0\.0\.1/i.test(connStr) && !/sslmode=require/i.test(connStr)) {
    return false;
  }
  return { rejectUnauthorized: false };
}

export function getDb() {
  const connStr = getCleanDatabaseUrl();
  if (!connStr) {
    return null;
  }
  if (!globalForDb.__klyqoPgPool || globalForDb.__klyqoPgUrl !== connStr) {
    globalForDb.__klyqoPgPool = new Pool({
      connectionString: connStr,
      max: 1,
      idleTimeoutMillis: 3_000,
      connectionTimeoutMillis: 8_000,
      allowExitOnIdle: true,
      ssl: shouldUseSsl(connStr),
    });
    globalForDb.__klyqoPgUrl = connStr;
  }
  return drizzle(globalForDb.__klyqoPgPool, { schema });
}
