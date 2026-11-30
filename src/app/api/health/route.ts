import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getCleanDatabaseUrl, getDb, hasDatabaseUrl } from "@/db";
import { getLastPgError, queryGames } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  if (!db) {
    return NextResponse.json({
      ok: true,
      storage: hasDatabaseUrl() ? "postgres" : "local-json",
      dbOk: true,
      timestamp: new Date().toISOString(),
    });
  }

  let urlValid = false;
  let hostKind = "unknown";
  let dbPort: string | null = null;
  try {
    const u = new URL(getCleanDatabaseUrl());
    urlValid = true;
    dbPort = u.port || "5432";
    hostKind = u.hostname.includes("supabase")
      ? "supabase"
      : u.hostname.includes("neon")
        ? "neon"
        : u.hostname.includes("localhost") || u.hostname === "127.0.0.1"
          ? "localhost"
          : "other";
  } catch {
    urlValid = false;
  }

  try {
    await db.execute(sql`SELECT 1`);
    const catalog = await queryGames({ limit: 1 });
    const pgErr = getLastPgError();
    return NextResponse.json({
      ok: !pgErr,
      storage: "postgres",
      dbOk: true,
      hostKind,
      dbPort,
      catalogTotal: catalog.total,
      lastPgError: pgErr,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const cause =
      err && typeof err === "object" && "cause" in err ? (err.cause as Record<string, unknown>) : null;
    const rawCode =
      (cause && typeof cause.code === "string" && cause.code) ||
      (err && typeof err === "object" && "code" in err && typeof err.code === "string" && err.code) ||
      (err instanceof Error ? err.name : "DB_ERROR");
    const rawMsg =
      (cause && typeof cause.message === "string" && cause.message) ||
      (err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      {
        ok: false,
        storage: "postgres",
        dbOk: false,
        urlValid,
        hostKind,
        dbPort,
        dbCode: rawCode,
        dbReason: rawMsg.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]").replace(/\S+@\S+/g, "[redacted]").slice(0, 140),
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
