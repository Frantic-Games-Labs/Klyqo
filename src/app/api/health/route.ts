import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getCleanDatabaseUrl, getDb, hasDatabaseUrl } from "@/db";

export const dynamic = "force-dynamic";

function sanitizeErrText(text: string): string {
  return text
    .replace(/postgres(ql)?:\/\/[^\s'"]+/gi, "[redacted-url]")
    .slice(0, 140);
}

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
  try {
    const u = new URL(getCleanDatabaseUrl());
    urlValid = true;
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
    return NextResponse.json({
      ok: true,
      storage: "postgres",
      dbOk: true,
      hostKind,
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
      (err instanceof Error ? err.message : "");

    return NextResponse.json(
      {
        ok: false,
        storage: "postgres",
        dbOk: false,
        urlValid,
        hostKind,
        dbCode: rawCode,
        dbHint: sanitizeErrText(rawMsg),
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
