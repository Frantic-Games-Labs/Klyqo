import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import type { AdminUser } from "@/db/schema";
import { getAdminUserByEmail } from "@/lib/store";

export const ADMIN_COOKIE_NAME = "klyqo_studio_session";
export const SETUP_COOKIE_NAME = "klyqo_studio_setup";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SETUP_TTL_MS = 10 * 60 * 1000;

export function getAdminSecret(): string | null {
  const envSecret = process.env.ADMIN_SECRET?.trim();
  if (envSecret && envSecret.length >= 8) {
    return envSecret;
  }
  if (process.env.NODE_ENV !== "production") {
    return "klyqo-dev-studio-key";
  }
  return null;
}

export function getAdminPortalSlug(): string | null {
  const slug = process.env.ADMIN_PORTAL_SLUG?.trim();
  if (slug && slug.length >= 8 && /^[a-zA-Z0-9_-]+$/.test(slug)) {
    return slug;
  }
  if (process.env.NODE_ENV !== "production") {
    return "klyqo-dev-portal";
  }
  return null;
}

export function verifyPortalGate(candidate: string | undefined | null): boolean {
  const expected = getAdminPortalSlug();
  if (!expected || !candidate) return false;
  const a = crypto.createHash("sha256").update(candidate).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function isClientIpAllowed(reqHeaders?: Headers): Promise<boolean> {
  const rawList = process.env.ADMIN_ALLOWED_IPS?.trim();
  if (!rawList) return true;
  const allowed = rawList
    .split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  if (allowed.length === 0) return true;

  const h = reqHeaders ?? (await headers());
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = h.get("x-real-ip")?.trim();
  const clientIp = fwd || real || "";
  return allowed.includes(clientIp);
}

function signPayload(data: object, secret: string): string {
  const b64 = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(b64).digest("base64url");
  return `${b64}.${sig}`;
}

function verifySignedPayload<T>(token: string | undefined, secret: string): T | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = crypto.createHmac("sha256", secret).update(b64).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

interface SessionPayload {
  email: string;
  role: string;
  tv: number;
  exp: number;
}

interface SetupPayload {
  email: string;
  purpose: "totp-setup";
  exp: number;
}

export async function getAuthenticatedAdmin(): Promise<AdminUser | null> {
  if (!(await isClientIpAllowed())) return null;
  const secret = getAdminSecret();
  if (!secret) return null;
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const payload = verifySignedPayload<SessionPayload>(token, secret);
  if (!payload || Date.now() > payload.exp) return null;

  const user = await getAdminUserByEmail(payload.email);
  if (!user || !user.active || !user.totpEnabled) return null;
  if (user.tokenVersion !== payload.tv) return null;
  return user;
}

export async function isAdminAuthenticated(): Promise<boolean> {
  return Boolean(await getAuthenticatedAdmin());
}

export async function getAuthenticatedSuperadmin(): Promise<AdminUser | null> {
  const user = await getAuthenticatedAdmin();
  if (!user || user.role !== "superadmin") return null;
  return user;
}

export function createSessionCookieData(user: AdminUser): {
  name: string;
  value: string;
  maxAge: number;
} {
  const secret = getAdminSecret();
  if (!secret) throw new Error("ADMIN_SECRET is not configured.");
  const payload: SessionPayload = {
    email: user.email,
    role: user.role,
    tv: user.tokenVersion,
    exp: Date.now() + SESSION_TTL_MS,
  };
  return {
    name: ADMIN_COOKIE_NAME,
    value: signPayload(payload, secret),
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export function createSetupCookieData(email: string): {
  name: string;
  value: string;
  maxAge: number;
} {
  const secret = getAdminSecret();
  if (!secret) throw new Error("ADMIN_SECRET is not configured.");
  const payload: SetupPayload = {
    email: email.trim().toLowerCase(),
    purpose: "totp-setup",
    exp: Date.now() + SETUP_TTL_MS,
  };
  return {
    name: SETUP_COOKIE_NAME,
    value: signPayload(payload, secret),
    maxAge: Math.floor(SETUP_TTL_MS / 1000),
  };
}

export async function getSetupCookieEmail(): Promise<string | null> {
  const secret = getAdminSecret();
  if (!secret) return null;
  const cookieStore = await cookies();
  const token = cookieStore.get(SETUP_COOKIE_NAME)?.value;
  const payload = verifySignedPayload<SetupPayload>(token, secret);
  if (!payload || payload.purpose !== "totp-setup" || Date.now() > payload.exp) {
    return null;
  }
  return payload.email;
}
