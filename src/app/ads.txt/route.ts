import { NextResponse } from "next/server";

export function GET() {
  const enabled = process.env.NEXT_PUBLIC_ADS_ENABLED === "true";
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim() ?? "";

  if (!enabled || !client.startsWith("ca-pub-")) {
    return new NextResponse("# AdSense not enabled yet\n", {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const pubId = client.replace(/^ca-/, "");
  return new NextResponse(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
