import { NextRequest, NextResponse } from "next/server";
import { getGameBySlug, getTopScores, submitScore } from "@/lib/store";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const scores = await getTopScores(slug, 10);
  return NextResponse.json({ scores });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!checkRateLimit(`score:${ip}:${slug}`, 20, 60_000)) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const game = await getGameBySlug(slug);
  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const score = Number(body.score);
  if (!Number.isFinite(score) || score < 0 || score > 999_999_999) {
    return NextResponse.json({ error: "Invalid score" }, { status: 400 });
  }

  const player = typeof body.player === "string" ? body.player : "Player";
  const created = await submitScore(slug, player, score);
  const top = await getTopScores(slug, 10);
  return NextResponse.json({ score: created, scores: top }, { status: 201 });
}
