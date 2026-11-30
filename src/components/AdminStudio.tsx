"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FolderSync,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import type { Game } from "@/db/schema";
import Navbar from "@/components/Navbar";
import { CATEGORIES, parseGamesCsv } from "@/lib/game-validation";

const SAMPLE_JSON = JSON.stringify(
  [
    {
      title: "Neon Pong",
      tagline: "Fast two-paddle reflex rally.",
      category: "Arcade",
      source: "external",
      url: "https://frantic-games-labs.github.io/neon-pong/",
      controls: "W/S or Arrow Keys",
      status: "live",
    },
    {
      title: "Hexa Match",
      tagline: "Chain hexagonal tiles before the board locks.",
      category: "Puzzle",
      source: "external",
      url: "https://frantic-games-labs.github.io/hexa-match/",
      controls: "Mouse / Touch",
      status: "live",
    },
  ],
  null,
  2
);

const SAMPLE_CSV = `title,tagline,category,url,controls,status
Neon Pong,Fast two-paddle reflex rally.,Arcade,https://frantic-games-labs.github.io/neon-pong/,W/S or Arrow Keys,live
Hexa Match,Chain hexagonal tiles before the board locks.,Puzzle,https://frantic-games-labs.github.io/hexa-match/,Mouse / Touch,live`;

interface BulkResultItem {
  index: number;
  title: string;
  slug?: string;
  outcome: "created" | "updated" | "skipped" | "error";
  reason?: string;
}

interface AdminMember {
  id: number;
  email: string;
  role: string;
  active: boolean;
  totpEnabled: boolean;
  invitedBy: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export default function AdminStudio({ gate }: { gate: string }) {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ email: string; role: string } | null>(null);

  // Multi-step Authenticator Auth State
  const [authStep, setAuthStep] = useState<"email" | "totp" | "passkey" | "enroll">("email");
  const [authEmail, setAuthEmail] = useState("");
  const [authPasskey, setAuthPasskey] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [isBootstrap, setIsBootstrap] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [manualSecret, setManualSecret] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  // Studio Tabs & Data
  const [tab, setTab] = useState<"catalog" | "single" | "bulk" | "team">("catalog");
  const [games, setGames] = useState<Game[]>([]);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [toast, setToast] = useState<string>("");

  // Team & Security State (Superadmin only)
  const [teamAdmins, setTeamAdmins] = useState<AdminMember[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePasskey, setInvitePasskey] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);

  // Single game form
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [category, setCategory] = useState<string>("Arcade");
  const [source, setSource] = useState<"external" | "local">("external");
  const [url, setUrl] = useState("");
  const [controls, setControls] = useState("WASD / Arrow keys");
  const [accent, setAccent] = useState("#e11d48");
  const [status, setStatus] = useState<"live" | "soon">("live");
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [savingSingle, setSavingSingle] = useState(false);

  // Edit game modal state
  const [editGame, setEditGame] = useState<Game | null>(null);
  const [editForm, setEditForm] = useState<{
    title: string;
    tagline: string;
    description: string;
    category: string;
    coverUrl: string;
    controls: string;
    accent: string;
    glyph: string;
    url: string;
    status: "live" | "soon";
    featured: boolean;
    sortOrder: number;
  } | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  // Bulk import state
  const [bulkRaw, setBulkRaw] = useState(SAMPLE_JSON);
  const [bulkMode, setBulkMode] = useState<"upsert" | "skip_duplicates">("upsert");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkReport, setBulkReport] = useState<{
    created: number;
    updated: number;
    skipped: number;
    errors: number;
    results: BulkResultItem[];
  } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4500);
  };

  const openEdit = (g: Game) => {
    setEditGame(g);
    setEditForm({
      title: g.title,
      tagline: g.tagline ?? "",
      description: g.description ?? "",
      category: g.category ?? "Arcade",
      coverUrl: g.coverUrl ?? "",
      controls: g.controls ?? "",
      accent: g.accent ?? "#e11d48",
      glyph: g.glyph ?? "",
      url: g.url ?? "",
      status: (g.status as "live" | "soon") ?? "live",
      featured: g.featured ?? false,
      sortOrder: g.sortOrder ?? 0,
    });
  };

  const closeEdit = () => {
    setEditGame(null);
    setEditForm(null);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editGame || !editForm) return;
    setEditSaving(true);
    try {
      const res = await fetch(`/api/admin/games/${editGame.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Failed to save changes.");
        return;
      }
      notify(`"${editForm.title}" updated!`);
      closeEdit();
      await loadGames();
    } finally {
      setEditSaving(false);
    }
  };

  const loadGames = useCallback(async () => {
    const res = await fetch("/api/admin/games");
    if (res.ok) {
      const data = await res.json();
      setGames(data.games ?? []);
    }
  }, []);

  const loadTeam = useCallback(async () => {
    const res = await fetch("/api/admin/team");
    if (res.ok) {
      const data = await res.json();
      setTeamAdmins(data.admins ?? []);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/auth")
      .then((r) => r.json())
      .then((data) => {
        setAuthenticated(Boolean(data.authenticated));
        setCurrentUser(data.user ?? null);
        setAuthChecked(true);
        if (data.authenticated) {
          loadGames();
          if (data.user?.role === "superadmin") loadTeam();
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadGames, loadTeam]);

  const handleIdentify = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gate, action: "identify", email: authEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Could not check email.");
        return;
      }
      setAuthCode("");
      setAuthPasskey("");
      setIsBootstrap(Boolean(data.isSuperadminBootstrap));
      setAuthStep(data.step === "passkey" ? "passkey" : "totp");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gate,
          action: "verify-passkey",
          email: authEmail,
          passkey: authPasskey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Invalid setup passkey.");
        return;
      }
      setQrDataUrl(data.qrDataUrl ?? "");
      setManualSecret(data.manualSecret ?? "");
      setAuthCode("");
      setAuthStep("enroll");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gate, action: "confirm-enroll", code: authCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Invalid 6-digit code.");
        return;
      }
      setAuthenticated(true);
      setCurrentUser(data.user ?? null);
      setAuthCode("");
      setAuthPasskey("");
      setManualSecret("");
      setQrDataUrl("");
      loadGames();
      if (data.user?.role === "superadmin") loadTeam();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleTotpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gate,
          action: "login-totp",
          email: authEmail,
          code: authCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Invalid authenticator code.");
        return;
      }
      setAuthenticated(true);
      setCurrentUser(data.user ?? null);
      setAuthCode("");
      loadGames();
      if (data.user?.role === "superadmin") loadTeam();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setCurrentUser(null);
    setAuthStep("email");
    setAuthCode("");
    setAuthPasskey("");
    setTeamAdmins([]);
  };

  const generateRandomPasskey = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    const key = Array.from(arr, (b) => chars[b % chars.length]).join("");
    setInvitePasskey(key);
  };

  const handleInviteAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteBusy(true);
    try {
      const res = await fetch("/api/admin/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, passkey: invitePasskey }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Failed to invite admin.");
        return;
      }
      notify(`Access granted to ${data.admin.email}. Share their one-time setup passkey securely.`);
      setInviteEmail("");
      setInvitePasskey("");
      await loadTeam();
    } finally {
      setInviteBusy(false);
    }
  };

  const handleTeamAction = async (
    email: string,
    action: "revoke" | "activate" | "reset_totp" | "delete"
  ) => {
    let passkey: string | undefined;
    if (action === "reset_totp") {
      const entered = window.prompt(
        `Enter a new 8+ character setup passkey for ${email} so they can re-enroll their Authenticator:`
      );
      if (!entered || entered.trim().length < 8) {
        notify("Reset cancelled (passkey must be at least 8 characters).");
        return;
      }
      passkey = entered.trim();
    }
    const res = await fetch("/api/admin/team", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, action, passkey }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error ?? "Action failed.");
      return;
    }
    setTeamAdmins(data.admins ?? []);
    notify(`Updated access for ${email}.`);
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSingle(true);
    try {
      const res = await fetch("/api/admin/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          tagline,
          category,
          source,
          url: source === "external" ? url : null,
          controls,
          accent,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Failed to save game.");
        return;
      }

      if (source === "local" && zipFile && data.game?.slug) {
        const fd = new FormData();
        fd.append("file", zipFile);
        const upRes = await fetch(`/api/admin/games/${data.game.slug}/upload`, {
          method: "POST",
          body: fd,
        });
        const upData = await upRes.json();
        if (!upRes.ok) {
          notify(`Game saved, but ZIP upload failed: ${upData.error}`);
          await loadGames();
          return;
        }
      }

      notify(`Saved "${data.game.title}"!`);
      setTitle("");
      setTagline("");
      setUrl("");
      setZipFile(null);
      await loadGames();
      setTab("catalog");
    } finally {
      setSavingSingle(false);
    }
  };

  const parseBulkInput = (): Array<Record<string, unknown>> | null => {
    const text = bulkRaw.trim();
    if (!text) return null;
    if (text.startsWith("[") || text.startsWith("{")) {
      try {
        const parsed = JSON.parse(text);
        return Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        return null;
      }
    }
    const firstLine = text.split(/\r?\n/)[0] ?? "";
    if (firstLine.includes(",") && firstLine.toLowerCase().includes("title")) {
      return parseGamesCsv(text);
    }
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        if (line.includes("|")) {
          const [t, u, cat] = line.split("|").map((s) => s.trim());
          return { title: t, url: u, category: cat || "Arcade", source: "external", status: "live" };
        }
        try {
          const u = new URL(line);
          const derived = u.pathname.split("/").filter(Boolean).pop() ?? u.hostname;
          return {
            title: derived.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
            url: line,
            source: "external",
            status: "live",
          };
        } catch {
          return { title: line };
        }
      });
  };

  const handleBulkImport = async () => {
    const items = parseBulkInput();
    if (!items || items.length === 0) {
      notify("Could not parse any games. Use JSON, CSV, or one URL per line.");
      return;
    }
    setBulkBusy(true);
    setBulkReport(null);
    try {
      const res = await fetch("/api/admin/games/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ games: items, mode: bulkMode }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Bulk import failed.");
        return;
      }
      setBulkReport(data);
      await loadGames();
      notify(`Bulk import complete: ${data.created} created, ${data.updated} updated.`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkAction = async (action: "live" | "soon" | "delete" | "feature") => {
    if (selectedSlugs.length === 0) return;
    const res = await fetch("/api/admin/games", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slugs: selectedSlugs, action }),
    });
    if (res.ok) {
      setSelectedSlugs([]);
      await loadGames();
      notify(`Updated ${selectedSlugs.length} games.`);
    }
  };

  const handleSyncFolder = async () => {
    const res = await fetch("/api/admin/games", { method: "PUT" });
    const data = await res.json();
    if (res.ok) {
      await loadGames();
      notify(`Synced public/games: ${data.discovered} found (${data.created} new, ${data.updated} updated).`);
    }
  };

  const downloadTemplate = (kind: "json" | "csv") => {
    const blob = new Blob([kind === "json" ? SAMPLE_JSON : SAMPLE_CSV], {
      type: kind === "json" ? "application/json" : "text/csv",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `klyqo-bulk-template.${kind}`;
    a.click();
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <Navbar />
        <div className="flex h-[60vh] items-center justify-center font-mono text-sm text-[var(--muted)]">
          Checking session...
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <Navbar />
        <main className="mx-auto max-w-md px-4 py-16">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand)] text-white">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-lg font-bold">KLYQO Admin Access</h1>
                <p className="text-xs text-[var(--muted)]">Authenticator-protected workspace</p>
              </div>
            </div>

            {authStep === "email" && (
              <form onSubmit={handleIdentify} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--muted)]">
                    Authorized Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
                {authError && <p className="text-xs text-[#fb7185]">{authError}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="tactile-btn w-full rounded-xl bg-[var(--brand)] py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
                >
                  {authBusy ? "Checking..." : "Continue"}
                </button>
              </form>
            )}

            {authStep === "totp" && (
              <form onSubmit={handleTotpLogin} className="mt-6 space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs">
                  <span className="truncate font-mono">{authEmail}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthStep("email");
                      setAuthError("");
                    }}
                    className="text-[var(--brand)] hover:underline"
                  >
                    Change
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--muted)]">
                    6-Digit Authenticator Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    autoFocus
                    maxLength={6}
                    value={authCode}
                    onChange={(e) => setAuthCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-center font-mono text-xl tracking-[0.35em] text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
                {authError && <p className="text-xs text-[#fb7185]">{authError}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="tactile-btn w-full rounded-xl bg-[var(--brand)] py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
                >
                  {authBusy ? "Verifying..." : "Sign In"}
                </button>
              </form>
            )}

            {authStep === "passkey" && (
              <form onSubmit={handleVerifyPasskey} className="mt-6 space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs">
                  <span className="truncate font-mono">{authEmail}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthStep("email");
                      setAuthError("");
                    }}
                    className="text-[var(--brand)] hover:underline"
                  >
                    Change
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  {isBootstrap
                    ? "First-time Superadmin setup: enter your server ADMIN_SECRET to pair your Authenticator app. After pairing, you will only need your 6-digit code."
                    : "First-time setup: enter the one-time setup passkey provided by the Superadmin to pair your Authenticator app."}
                </p>

                <div>
                  <label className="block text-xs font-semibold text-[var(--muted)]">
                    {isBootstrap ? "Bootstrap Key (ADMIN_SECRET)" : "One-Time Setup Passkey"}
                  </label>
                  <input
                    type="password"
                    required
                    autoFocus
                    value={authPasskey}
                    onChange={(e) => setAuthPasskey(e.target.value)}
                    placeholder="Enter setup passkey..."
                    className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
                {authError && <p className="text-xs text-[#fb7185]">{authError}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="tactile-btn w-full rounded-xl bg-[var(--brand)] py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
                >
                  {authBusy ? "Verifying..." : "Continue to Authenticator Setup"}
                </button>
              </form>
            )}

            {authStep === "enroll" && (
              <form onSubmit={handleConfirmEnroll} className="mt-6 space-y-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-center">
                  <p className="text-xs font-semibold text-[var(--text)]">
                    Scan with Google Authenticator, Authy, or 1Password
                  </p>
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="Authenticator QR Code"
                      className="mx-auto mt-3 h-44 w-44 rounded-lg bg-white p-2"
                    />
                  )}
                  <div className="mt-3 text-[11px] text-[var(--muted)]">Manual setup key:</div>
                  <div className="mt-1 flex items-center justify-center gap-1.5">
                    <code
                      data-testid="manual-totp-secret"
                      className="rounded bg-[var(--bg)] px-2 py-1 font-mono text-[11px] text-[var(--text)] select-all"
                    >
                      {manualSecret}
                    </code>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(manualSecret)}
                      className="rounded p-1 text-[var(--muted)] hover:text-[var(--text)]"
                      title="Copy secret"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--muted)]">
                    Enter 6-Digit Code to Activate
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    autoFocus
                    maxLength={6}
                    value={authCode}
                    onChange={(e) => setAuthCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-center font-mono text-xl tracking-[0.35em] text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
                {authError && <p className="text-xs text-[#fb7185]">{authError}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="tactile-btn w-full rounded-xl bg-[var(--brand)] py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
                >
                  {authBusy ? "Activating..." : "Verify & Activate Authenticator"}
                </button>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold">Creator Studio</h1>
              {currentUser && (
                <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]">
                  {currentUser.email} · {currentUser.role}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Add single games, upload ZIP builds, sync local folders, or bulk import via JSON/CSV.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncFolder}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium hover:border-[var(--brand)]"
            >
              <FolderSync className="h-3.5 w-3.5 text-[var(--brand)]" />
              Sync public/games
            </button>
            <a
              href="/api/admin/subscribers?format=csv"
              className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium hover:border-[var(--brand)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export Subscribers
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)] hover:text-[#fb7185]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>

        {toast && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--mint)]/40 bg-[var(--mint)]/10 px-4 py-2.5 text-xs font-medium text-[var(--mint)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast}
          </div>
        )}

        {/* Tabs */}
        <div className="mt-6 flex flex-wrap gap-2">
          {[
            { id: "catalog", label: `Catalog (${games.length})` },
            { id: "single", label: "+ Add Single Game" },
            { id: "bulk", label: "Bulk Import (JSON / CSV / URLs)" },
            ...(currentUser?.role === "superadmin"
              ? [{ id: "team", label: `Team & Security (${teamAdmins.length})` }]
              : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`tactile-btn rounded-xl px-4 py-2 text-xs font-bold ${
                tab === t.id
                  ? "bg-[var(--brand)] text-white"
                  : "border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Catalog + Bulk Actions */}
        {tab === "catalog" && (
          <div className="mt-6">
            {selectedSlugs.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                <span className="font-mono text-xs text-[var(--brand)]">
                  {selectedSlugs.length} selected
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleBulkAction("live")}
                    className="rounded-lg bg-[var(--brand)] px-3 py-1 text-xs font-bold text-white"
                  >
                    Set Live
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAction("soon")}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1 text-xs"
                  >
                    Set Soon
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAction("feature")}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1 text-xs"
                  >
                    Feature
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAction("delete")}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#fb7185]/15 px-3 py-1 text-xs font-bold text-[#fb7185]"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[var(--muted)]">
                  <tr>
                    <th className="p-3">
                      <input
                        type="checkbox"
                        checked={games.length > 0 && selectedSlugs.length === games.length}
                        onChange={(e) =>
                          setSelectedSlugs(e.target.checked ? games.map((g) => g.slug) : [])
                        }
                        aria-label="Select all games"
                      />
                    </th>
                    <th className="p-3">Game</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Source</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Plays</th>
                    <th className="p-3 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {games.map((g) => (
                    <tr key={g.slug} className="hover:bg-[var(--surface-2)]/50">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedSlugs.includes(g.slug)}
                          onChange={(e) =>
                            setSelectedSlugs((prev) =>
                              e.target.checked
                                ? [...prev, g.slug]
                                : prev.filter((s) => s !== g.slug)
                            )
                          }
                          aria-label={`Select ${g.title}`}
                        />
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-[var(--text)]">{g.title}</div>
                        <div className="font-mono text-[11px] text-[var(--muted)]">/{g.slug}</div>
                      </td>
                      <td className="p-3 text-[var(--muted)]">{g.category}</td>
                      <td className="p-3 font-mono text-[var(--muted)]">{g.source}</td>
                      <td className="p-3">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            g.status === "live"
                              ? "bg-[var(--mint)]/15 text-[var(--mint)]"
                              : "bg-[var(--surface-2)] text-[var(--muted)]"
                          }`}
                        >
                          {g.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-3 font-mono">{g.plays.toLocaleString()}</td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => openEdit(g)}
                            className="inline-flex items-center gap-1 font-mono text-[var(--muted)] hover:text-[var(--brand)] transition-colors"
                            title="Edit game"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <Link
                            href={`/play/${g.slug}`}
                            className="font-mono text-[var(--brand)] hover:underline"
                          >
                            Play →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Single Game Add */}
        {tab === "single" && (
          <form
            onSubmit={handleSingleSubmit}
            className="mt-6 grid gap-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:grid-cols-2"
          >
            <div>
              <label className="block text-xs font-semibold text-[var(--muted)]">Game Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Neon Pong"
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--muted)]">Tagline</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="One-line hook"
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--muted)]">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--muted)]">Hosting Source</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as "external" | "local")}
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none"
              >
                <option value="external">External URL / GitHub Pages</option>
                <option value="local">Local ZIP Build Upload</option>
              </select>
            </div>

            {source === "external" ? (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--muted)]">
                  Game URL (GitHub Pages or any https:// embeddable URL) *
                </label>
                <input
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://frantic-games-labs.github.io/your-game/"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 font-mono text-sm focus:border-[var(--brand)] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  If you paste a github.com repo link, KLYQO automatically converts it to its GitHub Pages URL.
                </p>
              </div>
            ) : (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--muted)]">
                  HTML5 Build Archive (.zip containing index.html)
                </label>
                <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-6 text-xs text-[var(--muted)] hover:border-[var(--brand)]">
                  <Upload className="h-4 w-4 text-[var(--brand)]" />
                  <span>{zipFile ? zipFile.name : "Choose .zip file (max 30 MB)"}</span>
                  <input
                    type="file"
                    accept=".zip"
                    onChange={(e) => setZipFile(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[var(--muted)]">Controls</label>
              <input
                type="text"
                value={controls}
                onChange={(e) => setControls(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none"
              />
            </div>

            <div className="flex items-end gap-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)]">Accent</label>
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="mt-1.5 h-10 w-16 cursor-pointer rounded border border-[var(--border)] bg-[var(--bg)]"
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-semibold text-[var(--muted)]">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as "live" | "soon")}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                >
                  <option value="live">Live</option>
                  <option value="soon">Coming soon</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingSingle}
                className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-3 text-sm font-bold text-white disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {savingSingle ? "Publishing..." : "Publish Game"}
              </button>
            </div>
          </form>
        )}

        {/* Tab 3: Bulk Import */}
        {tab === "bulk" && (
          <div className="mt-6 space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Bulk Game Importer</h2>
                <p className="text-xs text-[var(--muted)]">
                  Paste a JSON array, a CSV table, or simple{" "}
                  <code className="text-[var(--brand)]">Title | https://url</code> lines (one per line).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => downloadTemplate("json")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs hover:border-[var(--brand)]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--brand)]" />
                  JSON Template
                </button>
                <button
                  type="button"
                  onClick={() => downloadTemplate("csv")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs hover:border-[var(--brand)]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  CSV Template
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs hover:border-[var(--brand)]">
                  <Upload className="h-3.5 w-3.5" />
                  Load File
                  <input
                    type="file"
                    accept=".json,.csv,.txt"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setBulkRaw(await f.text());
                    }}
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={10}
              value={bulkRaw}
              onChange={(e) => setBulkRaw(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-xs">
                <span className="text-[var(--muted)]">Duplicate slugs:</span>
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value as typeof bulkMode)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs"
                >
                  <option value="upsert">Update existing</option>
                  <option value="skip_duplicates">Skip duplicates</option>
                </select>
              </div>

              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleBulkImport}
                className="tactile-btn rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {bulkBusy ? "Importing..." : "Run Bulk Import"}
              </button>
            </div>

            {bulkReport && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
                <div className="flex flex-wrap gap-4 font-mono text-xs">
                  <span className="text-[var(--mint)]">Created: {bulkReport.created}</span>
                  <span>Updated: {bulkReport.updated}</span>
                  <span className="text-[var(--muted)]">Skipped: {bulkReport.skipped}</span>
                  <span className="text-[#fb7185]">Errors: {bulkReport.errors}</span>
                </div>
                <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto font-mono text-xs">
                  {bulkReport.results.map((r) => (
                    <li key={r.index} className="flex justify-between border-b border-[var(--border)] py-1">
                      <span>{r.title}</span>
                      <span
                        className={
                          r.outcome === "error"
                            ? "text-[#fb7185]"
                            : r.outcome === "skipped"
                              ? "text-[var(--muted)]"
                              : "text-[var(--mint)]"
                        }
                      >
                        {r.outcome}
                        {r.reason ? ` (${r.reason})` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Team & Security (Superadmin Only) */}
        {tab === "team" && currentUser?.role === "superadmin" && (
          <div className="mt-6 space-y-6">
            <form
              onSubmit={handleInviteAdmin}
              className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-[var(--muted)]">
                  Grant Access to Email
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@domain.com"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-[var(--muted)]">
                  One-Time Setup Passkey (8+ chars)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    required
                    minLength={8}
                    value={invitePasskey}
                    onChange={(e) => setInvitePasskey(e.target.value)}
                    placeholder="Initial setup passkey"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 font-mono text-sm focus:border-[var(--brand)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={generateRandomPasskey}
                    title="Generate random passkey"
                    className="tactile-btn rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs hover:border-[var(--brand)]"
                  >
                    <KeyRound className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={inviteBusy}
                  className="tactile-btn inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4" />
                  Grant
                </button>
              </div>
              <p className="text-xs text-[var(--muted)] sm:col-span-12">
                Once the invited admin signs in with this passkey and pairs their Authenticator app,
                the passkey is permanently burned and only 6-digit Authenticator codes work.
              </p>
            </form>

            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[var(--muted)]">
                  <tr>
                    <th className="p-3">Admin Email</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Authenticator</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {teamAdmins.map((a) => (
                    <tr key={a.email}>
                      <td className="p-3 font-mono text-[var(--text)]">{a.email}</td>
                      <td className="p-3 font-mono text-[var(--muted)]">{a.role}</td>
                      <td className="p-3">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            a.totpEnabled
                              ? "bg-[var(--mint)]/15 text-[var(--mint)]"
                              : "bg-[var(--surface-2)] text-[var(--muted)]"
                          }`}
                        >
                          {a.totpEnabled ? "ENROLLED" : "PENDING SETUP"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            a.active
                              ? "bg-[var(--mint)]/15 text-[var(--mint)]"
                              : "bg-[#fb7185]/15 text-[#fb7185]"
                          }`}
                        >
                          {a.active ? "ACTIVE" : "REVOKED"}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        {a.role !== "superadmin" ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleTeamAction(a.email, a.active ? "revoke" : "activate")
                              }
                              className="rounded border border-[var(--border)] px-2 py-1 text-[11px] hover:border-[var(--brand)]"
                            >
                              {a.active ? "Revoke" : "Restore"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTeamAction(a.email, "reset_totp")}
                              title="Reset Authenticator"
                              className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-1 text-[11px] hover:border-[var(--brand)]"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Reset 2FA
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTeamAction(a.email, "delete")}
                              className="rounded bg-[#fb7185]/15 px-2 py-1 text-[11px] text-[#fb7185]"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-[var(--muted)]">Owner</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* ── Edit Game Modal ───────────────────────────────────────────── */}
      {editGame && editForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEdit();
          }}
        >
          <div className="relative w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-y-auto max-h-[90vh]">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
              <div>
                <h2 className="text-base font-bold">Edit Game</h2>
                <p className="font-mono text-[11px] text-[var(--muted)] mt-0.5">/{editGame.slug}</p>
              </div>
              <button
                type="button"
                onClick={closeEdit}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleEditSave} className="grid gap-4 p-6 sm:grid-cols-2">
              {/* Title */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--muted)]">Title *</label>
                <input
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Tagline */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--muted)]">Tagline</label>
                <input
                  type="text"
                  value={editForm.tagline}
                  onChange={(e) => setEditForm({ ...editForm, tagline: e.target.value })}
                  placeholder="One-line hook shown on the card"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Cover URL */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--muted)]">Cover URL</label>
                <input
                  type="text"
                  value={editForm.coverUrl}
                  onChange={(e) => setEditForm({ ...editForm, coverUrl: e.target.value })}
                  placeholder="/images/my-game-cover.svg or https://…"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Game URL */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--muted)]">Game URL</label>
                <input
                  type="text"
                  value={editForm.url}
                  onChange={(e) => setEditForm({ ...editForm, url: e.target.value })}
                  placeholder="/games/my-game/index.html or https://…"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)]">Category</label>
                <select
                  value={editForm.category}
                  onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)]">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value as "live" | "soon" })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                >
                  <option value="live">Live</option>
                  <option value="soon">Coming Soon</option>
                </select>
              </div>

              {/* Controls */}
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)]">Controls</label>
                <input
                  type="text"
                  value={editForm.controls}
                  onChange={(e) => setEditForm({ ...editForm, controls: e.target.value })}
                  placeholder="WASD / Mouse"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Accent color */}
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)]">Accent Color</label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="color"
                    value={editForm.accent}
                    onChange={(e) => setEditForm({ ...editForm, accent: e.target.value })}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1"
                  />
                  <input
                    type="text"
                    value={editForm.accent}
                    onChange={(e) => setEditForm({ ...editForm, accent: e.target.value })}
                    placeholder="#e11d48"
                    className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Glyph */}
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)]">Glyph (1–2 chars fallback)</label>
                <input
                  type="text"
                  maxLength={2}
                  value={editForm.glyph}
                  onChange={(e) => setEditForm({ ...editForm, glyph: e.target.value })}
                  placeholder="K"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Sort Order */}
              <div>
                <label className="block text-xs font-semibold text-[var(--muted)]">Sort Order</label>
                <input
                  type="number"
                  value={editForm.sortOrder}
                  onChange={(e) => setEditForm({ ...editForm, sortOrder: parseInt(e.target.value, 10) || 0 })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Featured */}
              <div className="flex items-center gap-3 sm:col-span-2">
                <input
                  id="edit-featured"
                  type="checkbox"
                  checked={editForm.featured}
                  onChange={(e) => setEditForm({ ...editForm, featured: e.target.checked })}
                  className="h-4 w-4 cursor-pointer accent-[var(--brand)]"
                />
                <label htmlFor="edit-featured" className="text-xs font-semibold text-[var(--muted)] cursor-pointer">
                  Featured (shown at top of homepage)
                </label>
              </div>

              {/* Description */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--muted)]">Description</label>
                <textarea
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  placeholder="Longer description shown on the game page"
                  className="mt-1.5 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {/* Footer buttons */}
              <div className="flex items-center justify-end gap-3 sm:col-span-2 border-t border-[var(--border)] pt-4 mt-2">
                <button
                  type="button"
                  onClick={closeEdit}
                  className="tactile-btn rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-5 py-2.5 text-xs font-semibold hover:border-[var(--brand)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="tactile-btn rounded-xl bg-[var(--brand)] px-5 py-2.5 text-xs font-bold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
                >
                  {editSaving ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
