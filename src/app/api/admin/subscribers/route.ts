import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { listSubscribers } from "@/lib/store";

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const subs = await listSubscribers();
  const format = req.nextUrl.searchParams.get("format");

  if (format === "csv") {
    const safeCell = (val: string) => {
      const escaped = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
      return `"${escaped.replace(/"/g, '""')}"`;
    };
    const header = "id,email,game_slug,created_at";
    const rows = subs.map(
      (s) => `${s.id},${safeCell(s.email)},${safeCell(s.gameSlug)},"${new Date(s.createdAt).toISOString()}"`
    );
    return new NextResponse([header, ...rows].join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="klyqo-subscribers.csv"',
      },
    });
  }

  return NextResponse.json({ subscribers: subs });
}
