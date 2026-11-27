import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, hasDatabaseUrl } from "@/db";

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

  try {
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({
      ok: true,
      storage: "postgres",
      dbOk: true,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err && typeof err.code === "string"
        ? err.code
        : err instanceof Error
          ? err.name
          : "DB_ERROR";
    return NextResponse.json(
      {
        ok: false,
        storage: "postgres",
        dbOk: false,
        dbCode: code,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
