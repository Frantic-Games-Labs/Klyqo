import { NextRequest, NextResponse } from "next/server";
import { queryGames } from "@/lib/store";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") ?? undefined;
  const category = sp.get("category") ?? undefined;
  const status = sp.get("status") ?? undefined;
  const rawSort = sp.get("sort");
  const sort =
    rawSort === "plays" || rawSort === "hypes" || rawSort === "newest" ? rawSort : "featured";
  const limit = Number(sp.get("limit") ?? 24);
  const offset = Number(sp.get("offset") ?? 0);

  const result = await queryGames({
    q,
    category,
    status,
    sort,
    limit: Number.isFinite(limit) ? limit : 24,
    offset: Number.isFinite(offset) ? offset : 0,
  });

  return NextResponse.json(result);
}
