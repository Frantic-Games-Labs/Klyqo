import { NextRequest, NextResponse } from "next/server";
import { incrementHypes } from "@/lib/store";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!checkRateLimit(`hype:${ip}:${slug}`, 15, 60_000)) {
    return NextResponse.json({ error: "Too many hype clicks" }, { status: 429 });
  }
  const hypes = await incrementHypes(slug);
  if (hypes === null) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }
  return NextResponse.json({ hypes });
}
