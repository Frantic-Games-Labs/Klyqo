import { NextRequest, NextResponse } from "next/server";
import { incrementPlays } from "@/lib/store";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!checkRateLimit(`play:${ip}:${slug}`, 30, 60_000)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const plays = await incrementPlays(slug);
  if (plays === null) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }
  return NextResponse.json({ plays });
}
