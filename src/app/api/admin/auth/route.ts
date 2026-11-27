import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import {
  ADMIN_COOKIE_NAME,
  SETUP_COOKIE_NAME,
  createSessionCookieData,
  createSetupCookieData,
  getAdminSecret,
  getAuthenticatedAdmin,
  getSetupCookieEmail,
  isClientIpAllowed,
  verifyPortalGate,
} from "@/lib/admin-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  activateAdminTotp,
  getAdminUserByEmail,
  recordAdminAuthFailure,
  recordTotpLoginSuccess,
  setPendingTotpSecret,
} from "@/lib/store";
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  verifyPasskey,
  verifyTotpCode,
} from "@/lib/totp";

function isHttpsRequest(req: NextRequest): boolean {
  return (
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https"
  );
}

export async function GET(req: NextRequest) {
  if (!(await isClientIpAllowed(req.headers))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const secretConfigured = Boolean(getAdminSecret());
  const user = await getAuthenticatedAdmin();
  return NextResponse.json({
    authenticated: Boolean(user),
    secretConfigured,
    user: user ? { email: user.email, role: user.role } : null,
  });
}

export async function POST(req: NextRequest) {
  if (!(await isClientIpAllowed(req.headers))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!checkRateLimit(`admin-auth:${ip}`, 25, 60_000)) {
    return NextResponse.json(
      { error: "Too many authentication attempts. Wait a minute." },
      { status: 429 }
    );
  }

  const serverSecret = getAdminSecret();
  if (!serverSecret) {
    return NextResponse.json(
      { error: "ADMIN_SECRET is not configured on the server." },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const gate = typeof body.gate === "string" ? body.gate : "";
  if (!verifyPortalGate(gate)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const isHttps = isHttpsRequest(req);

  // 1. Identify step: determines if account needs passkey setup or TOTP code
  if (action === "identify") {
    if (!rawEmail || !rawEmail.includes("@")) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    const user = await getAdminUserByEmail(rawEmail);
    if (user && user.active && !user.totpEnabled) {
      return NextResponse.json({
        step: "passkey",
        isSuperadminBootstrap: user.role === "superadmin" && !user.invitePasskeyHash,
      });
    }
    // Return "totp" for both enrolled users and unknown emails to avoid enumeration
    return NextResponse.json({ step: "totp" });
  }

  // 2. Verify one-time invite passkey (or superadmin bootstrap key) & issue QR setup
  if (action === "verify-passkey") {
    const passkey = typeof body.passkey === "string" ? body.passkey.trim() : "";
    if (!rawEmail || !passkey) {
      return NextResponse.json({ error: "Email and setup passkey are required." }, { status: 400 });
    }

    const user = await getAdminUserByEmail(rawEmail);
    if (!user || !user.active || user.totpEnabled) {
      return NextResponse.json({ error: "Invalid email or setup passkey." }, { status: 401 });
    }
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      return NextResponse.json(
        { error: "Account temporarily locked due to failed attempts. Try again later." },
        { status: 429 }
      );
    }

    let passkeyValid = false;
    if (user.role === "superadmin" && !user.invitePasskeyHash) {
      const a = crypto.createHash("sha256").update(passkey).digest();
      const b = crypto.createHash("sha256").update(serverSecret).digest();
      passkeyValid = crypto.timingSafeEqual(a, b);
    } else if (user.invitePasskeyHash) {
      passkeyValid = verifyPasskey(passkey, user.invitePasskeyHash);
    }

    if (!passkeyValid) {
      const { lockedUntil } = await recordAdminAuthFailure(rawEmail);
      if (lockedUntil) {
        return NextResponse.json(
          { error: "Too many failed attempts. Locked for 15 minutes." },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: "Invalid email or setup passkey." }, { status: 401 });
    }

    const totpSecret = generateTotpSecret();
    const encSecret = encryptSecret(totpSecret, serverSecret);
    await setPendingTotpSecret(user.email, encSecret);

    const otpAuthUri = buildOtpAuthUri(user.email, totpSecret, "KLYQO");
    const qrDataUrl = await QRCode.toDataURL(otpAuthUri, {
      width: 220,
      margin: 2,
      color: { dark: "#09090b", light: "#ffffff" },
    });

    const setupCookie = createSetupCookieData(user.email);
    const res = NextResponse.json({
      step: "enroll",
      qrDataUrl,
      manualSecret: totpSecret,
    });
    res.cookies.set(setupCookie.name, setupCookie.value, {
      httpOnly: true,
      sameSite: "strict",
      secure: isHttps,
      path: "/",
      maxAge: setupCookie.maxAge,
    });
    return res;
  }

  // 3. Confirm Authenticator App enrollment with first 6-digit TOTP code
  if (action === "confirm-enroll") {
    const setupEmail = await getSetupCookieEmail();
    if (!setupEmail) {
      return NextResponse.json(
        { error: "Setup session expired. Re-enter your setup passkey." },
        { status: 401 }
      );
    }

    const code = typeof body.code === "string" ? body.code.trim() : "";
    const user = await getAdminUserByEmail(setupEmail);
    if (!user || !user.active || user.totpEnabled || !user.totpSecretEnc) {
      return NextResponse.json({ error: "Authenticator setup is not pending." }, { status: 400 });
    }
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      return NextResponse.json(
        { error: "Too many failed attempts. Try again later." },
        { status: 429 }
      );
    }

    const plainSecret = decryptSecret(user.totpSecretEnc, serverSecret);
    const check = verifyTotpCode(plainSecret, code, user.lastTotpStep);
    if (!check.valid) {
      await recordAdminAuthFailure(user.email);
      return NextResponse.json(
        { error: "Invalid 6-digit code. Check your device clock and try again." },
        { status: 401 }
      );
    }

    const activated = await activateAdminTotp(user.email, check.step);
    if (!activated) {
      return NextResponse.json({ error: "Failed to activate authenticator." }, { status: 500 });
    }

    const sessionCookie = createSessionCookieData(activated);
    const res = NextResponse.json({
      authenticated: true,
      user: { email: activated.email, role: activated.role },
    });
    res.cookies.set(SETUP_COOKIE_NAME, "", { httpOnly: true, path: "/", maxAge: 0 });
    res.cookies.set(sessionCookie.name, sessionCookie.value, {
      httpOnly: true,
      sameSite: "strict",
      secure: isHttps,
      path: "/",
      maxAge: sessionCookie.maxAge,
    });
    return res;
  }

  // 4. Standard Authenticator App login (Email + 6-digit TOTP only)
  if (action === "login-totp") {
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!rawEmail || !code) {
      return NextResponse.json(
        { error: "Email and 6-digit authenticator code are required." },
        { status: 400 }
      );
    }

    const user = await getAdminUserByEmail(rawEmail);
    if (!user || !user.active || !user.totpEnabled || !user.totpSecretEnc) {
      return NextResponse.json(
        { error: "Invalid email or authenticator code." },
        { status: 401 }
      );
    }
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      return NextResponse.json(
        { error: "Account temporarily locked due to failed attempts. Wait 15 minutes." },
        { status: 429 }
      );
    }

    const plainSecret = decryptSecret(user.totpSecretEnc, serverSecret);
    const check = verifyTotpCode(plainSecret, code, user.lastTotpStep);
    if (!check.valid) {
      const { lockedUntil } = await recordAdminAuthFailure(user.email);
      if (lockedUntil) {
        return NextResponse.json(
          { error: "Too many failed codes. Account locked for 15 minutes." },
          { status: 429 }
        );
      }
      return NextResponse.json(
        {
          error: check.replayed
            ? "This code was already used. Wait for your app’s next 30-second code."
            : "Invalid email or authenticator code.",
        },
        { status: 401 }
      );
    }

    const updated = await recordTotpLoginSuccess(user.email, check.step);
    const sessionUser = updated ?? user;
    const sessionCookie = createSessionCookieData(sessionUser);
    const res = NextResponse.json({
      authenticated: true,
      user: { email: sessionUser.email, role: sessionUser.role },
    });
    res.cookies.set(sessionCookie.name, sessionCookie.value, {
      httpOnly: true,
      sameSite: "strict",
      secure: isHttps,
      path: "/",
      maxAge: sessionCookie.maxAge,
    });
    return res;
  }

  return NextResponse.json({ error: "Unsupported auth action." }, { status: 400 });
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(SETUP_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  return res;
}
