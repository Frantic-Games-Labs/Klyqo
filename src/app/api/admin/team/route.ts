import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdmin, getAuthenticatedSuperadmin } from "@/lib/admin-auth";
import {
  listAdminUsers,
  updateAdminAccess,
  upsertInvitedAdmin,
} from "@/lib/store";
import { hashPasskey } from "@/lib/totp";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET() {
  const current = await getAuthenticatedAdmin();
  if (!current) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (current.role !== "superadmin") {
    return NextResponse.json({ error: "Superadmin access required." }, { status: 403 });
  }
  const admins = await listAdminUsers();
  return NextResponse.json({ admins });
}

export async function POST(req: NextRequest) {
  const superadmin = await getAuthenticatedSuperadmin();
  if (!superadmin) {
    return NextResponse.json({ error: "Superadmin access required." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const passkey = typeof body.passkey === "string" ? body.passkey.trim() : "";

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Enter a valid admin email address." }, { status: 400 });
  }
  if (email === superadmin.email) {
    return NextResponse.json({ error: "Cannot overwrite superadmin via invite." }, { status: 400 });
  }
  if (passkey.length < 8 || passkey.length > 128) {
    return NextResponse.json(
      { error: "Setup passkey must be between 8 and 128 characters." },
      { status: 400 }
    );
  }

  const admin = await upsertInvitedAdmin({
    email,
    invitePasskeyHash: hashPasskey(passkey),
    invitedBy: superadmin.email,
    role: "admin",
  });

  return NextResponse.json(
    {
      admin: {
        id: admin.id,
        email: admin.email,
        role: admin.role,
        active: admin.active,
        totpEnabled: admin.totpEnabled,
        invitedBy: admin.invitedBy,
        createdAt: admin.createdAt,
      },
    },
    { status: 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const superadmin = await getAuthenticatedSuperadmin();
  if (!superadmin) {
    return NextResponse.json({ error: "Superadmin access required." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const action = body.action;
  const passkey = typeof body.passkey === "string" ? body.passkey.trim() : "";

  if (
    !EMAIL_RE.test(email) ||
    (action !== "revoke" &&
      action !== "activate" &&
      action !== "reset_totp" &&
      action !== "delete")
  ) {
    return NextResponse.json({ error: "Invalid email or action." }, { status: 400 });
  }

  if (action === "reset_totp" && (passkey.length < 8 || passkey.length > 128)) {
    return NextResponse.json(
      { error: "Resetting TOTP requires a new 8+ character setup passkey." },
      { status: 400 }
    );
  }

  const ok = await updateAdminAccess(
    email,
    action,
    action === "reset_totp" ? hashPasskey(passkey) : undefined
  );
  if (!ok) {
    return NextResponse.json(
      { error: "Action rejected or admin not found." },
      { status: 400 }
    );
  }

  const admins = await listAdminUsers();
  return NextResponse.json({ admins });
}
