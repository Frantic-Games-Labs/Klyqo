import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { validateAndNormalizeGame } from "@/lib/game-validation";
import { bulkUpdateGames, queryGames, syncDropInGames, upsertGame } from "@/lib/store";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await queryGames({ status: "all", limit: 100 });
  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const validated = validateAndNormalizeGame(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const res = await upsertGame(validated.data);
  return NextResponse.json(res, { status: res.created ? 201 : 200 });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const slugs = Array.isArray(body.slugs)
    ? body.slugs.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  const action = body.action;
  if (
    slugs.length === 0 ||
    (action !== "live" &&
      action !== "soon" &&
      action !== "delete" &&
      action !== "feature" &&
      action !== "unfeature")
  ) {
    return NextResponse.json({ error: "Invalid slugs or action." }, { status: 400 });
  }

  const affected = await bulkUpdateGames(slugs, action);
  return NextResponse.json({ affected });
}

export async function PUT() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await syncDropInGames();
  return NextResponse.json(summary);
}
