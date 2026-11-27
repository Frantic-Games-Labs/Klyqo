import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getGameBySlug, upsertGame } from "@/lib/store";
import { extractGameZip } from "@/lib/zip-upload";

export async function POST(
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
    return NextResponse.json({ error: "Game not found. Create the game entry first." }, { status: 404 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing ZIP file field." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const extracted = extractGameZip(slug, bytes);
  if (!extracted.ok) {
    return NextResponse.json({ error: extracted.error }, { status: 400 });
  }

  await upsertGame({
    slug: game.slug,
    title: game.title,
    tagline: game.tagline,
    description: game.description,
    category: game.category,
    tags: game.tags,
    accent: game.accent,
    accent2: game.accent2,
    glyph: game.glyph,
    coverUrl: game.coverUrl,
    source: "local",
    url: extracted.entryUrl,
    orientation: (game.orientation as "landscape" | "portrait" | "square") ?? "landscape",
    controls: game.controls,
    weight: (game.weight as "light" | "medium" | "heavy") ?? "light",
    status: "live",
    featured: game.featured,
    sortOrder: game.sortOrder,
  });

  return NextResponse.json({
    ok: true,
    fileCount: extracted.fileCount,
    entryUrl: extracted.entryUrl,
  });
}
