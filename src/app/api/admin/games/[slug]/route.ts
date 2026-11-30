import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getGameBySlug, upsertGame } from "@/lib/store";

/** PATCH /api/admin/games/[slug] — update individual game metadata */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = await context.params;
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json({ error: "Invalid game slug." }, { status: 400 });
  }

  const game = await getGameBySlug(slug);
  if (!game) {
    return NextResponse.json({ error: "Game not found." }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Merge patch — only update fields that were sent
  const str = (v: unknown, fallback: string) =>
    typeof v === "string" ? v.trim() : fallback;
  const bool = (v: unknown, fallback: boolean) =>
    typeof v === "boolean" ? v : fallback;
  const num = (v: unknown, fallback: number) =>
    typeof v === "number" ? v : fallback;

  const updated = await upsertGame({
    slug: game.slug,
    title: str(body.title, game.title),
    tagline: str(body.tagline, game.tagline ?? ""),
    description: str(body.description, game.description ?? ""),
    category: str(body.category, game.category ?? "Arcade"),
    tags: str(body.tags, game.tags ?? ""),
    accent: str(body.accent, game.accent ?? "#e11d48"),
    accent2: str(body.accent2, game.accent2 ?? ""),
    glyph: str(body.glyph, game.glyph ?? ""),
    coverUrl: str(body.coverUrl, game.coverUrl ?? ""),
    source: (["local", "external"].includes(body.source as string)
      ? body.source
      : game.source) as "local" | "external",
    url: str(body.url, game.url ?? ""),
    orientation: (["landscape", "portrait", "square"].includes(
      body.orientation as string
    )
      ? body.orientation
      : game.orientation ?? "landscape") as "landscape" | "portrait" | "square",
    controls: str(body.controls, game.controls ?? ""),
    weight: (["light", "medium", "heavy"].includes(body.weight as string)
      ? body.weight
      : game.weight ?? "light") as "light" | "medium" | "heavy",
    status: (["live", "soon"].includes(body.status as string)
      ? body.status
      : game.status) as "live" | "soon",
    featured: bool(body.featured, game.featured ?? false),
    sortOrder: num(body.sortOrder, game.sortOrder ?? 0),
  });

  return NextResponse.json({ ok: true, game: updated.game });
}
