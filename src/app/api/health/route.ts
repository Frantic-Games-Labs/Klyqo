import { NextResponse } from "next/server";
import { hasDatabaseUrl } from "@/db";

export async function GET() {
  return NextResponse.json({
    ok: true,
    storage: hasDatabaseUrl() ? "postgres" : "local-json",
    timestamp: new Date().toISOString(),
  });
}
