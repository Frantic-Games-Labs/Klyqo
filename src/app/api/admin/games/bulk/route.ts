import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { parseGamesCsv } from "@/lib/game-validation";
import { bulkImportGames } from "@/lib/store";

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const mode = body.mode === "skip_duplicates" ? "skip_duplicates" : "upsert";
  let items: Array<Record<string, unknown>> = [];

  if (Array.isArray(body.games)) {
    items = body.games.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === "object")
    );
  } else if (typeof body.csv === "string") {
    items = parseGamesCsv(body.csv);
  } else {
    return NextResponse.json(
      { error: "Provide either a `games` array or a `csv` string." },
      { status: 400 }
    );
  }

  if (items.length === 0) {
    return NextResponse.json({ error: "No valid game rows found to import." }, { status: 400 });
  }
  if (items.length > 200) {
    return NextResponse.json({ error: "Maximum 200 games per bulk import batch." }, { status: 400 });
  }

  const summary = await bulkImportGames(items, mode);
  return NextResponse.json(summary);
}
