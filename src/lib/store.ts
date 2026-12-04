import fs from "node:fs";
import path from "node:path";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  adminUsers,
  appMigrations,
  games,
  scores,
  subscribers,
  type AdminUser,
  type Game,
  type Score,
  type Subscriber,
} from "@/db/schema";
import { seedGames } from "@/lib/seed-games";
import {
  normalizePlayableUrl,
  validateAndNormalizeGame,
  type NormalizedGameInput,
} from "@/lib/game-validation";

export function getSuperadminEmail(): string {
  return (process.env.SUPERADMIN_EMAIL?.trim() || "ranaharshit633@gmail.com").toLowerCase();
}

function getLocalDataFile(): string {
  const custom = process.env.KLYQO_DATA_FILE?.trim();
  if (custom) return path.resolve(process.cwd(), custom);
  return path.join(process.cwd(), ".klyqo-data.json");
}

interface LocalStoreData {
  nextGameId: number;
  nextScoreId: number;
  nextSubId: number;
  nextAdminId: number;
  games: Game[];
  scores: Score[];
  subscribers: Subscriber[];
  adminUsers: AdminUser[];
}

function makeDefaultSuperadmin(id = 1): AdminUser {
  return {
    id,
    email: getSuperadminEmail(),
    role: "superadmin",
    active: true,
    invitePasskeyHash: null,
    totpSecretEnc: null,
    totpEnabled: false,
    lastTotpStep: null,
    failedAttempts: 0,
    lockedUntil: null,
    tokenVersion: 1,
    invitedBy: null,
    lastLoginAt: null,
    createdAt: new Date(),
  };
}

function buildSeededLocalData(): LocalStoreData {
  const now = new Date();
  return {
    nextGameId: seedGames.length + 1,
    nextScoreId: 6,
    nextSubId: 1,
    nextAdminId: 2,
    games: seedGames.map((g, idx) => ({
      id: idx + 1,
      slug: g.slug,
      title: g.title,
      tagline: g.tagline ?? "",
      description: g.description ?? "",
      category: g.category ?? "Arcade",
      tags: g.tags ?? "",
      accent: g.accent ?? "#d4fb54",
      accent2: g.accent2 ?? "#769333",
      glyph: g.glyph ?? "K",
      coverUrl: g.coverUrl ?? null,
      source: g.source ?? "local",
      url: g.url ?? null,
      orientation: g.orientation ?? "landscape",
      controls: g.controls ?? "Keyboard + Mouse",
      weight: g.weight ?? "light",
      status: g.status ?? "live",
      featured: Boolean(g.featured),
      sortOrder: g.sortOrder ?? idx + 1,
      plays: g.plays ?? 0,
      hypes: g.hypes ?? 0,
      createdAt: now,
    })),
    scores: [
      { id: 1, gameSlug: "snake", player: "KAI", score: 420, createdAt: now },
      { id: 2, gameSlug: "snake", player: "NOVA", score: 310, createdAt: now },
      { id: 3, gameSlug: "tetris", player: "MIRA", score: 6800, createdAt: now },
      { id: 4, gameSlug: "midnight-drift", player: "APEX", score: 12450, createdAt: now },
      { id: 5, gameSlug: "orbit-zero", player: "SOL", score: 4800, createdAt: now },
    ],
    subscribers: [],
    adminUsers: [makeDefaultSuperadmin(1)],
  };
}

function readLocalStore(): LocalStoreData {
  const dataFile = getLocalDataFile();
  try {
    if (fs.existsSync(dataFile)) {
      const raw = fs.readFileSync(dataFile, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
      if (Array.isArray(parsed.games)) {
        const admins = Array.isArray(parsed.adminUsers) ? parsed.adminUsers : [];
        const hasSuperadmin = admins.some(
          (a) => a.email.toLowerCase() === getSuperadminEmail()
        );
        const normalizedAdmins: AdminUser[] = admins.map((a) => ({
          ...a,
          email: a.email.toLowerCase(),
          lockedUntil: a.lockedUntil ? new Date(a.lockedUntil) : null,
          lastLoginAt: a.lastLoginAt ? new Date(a.lastLoginAt) : null,
          createdAt: new Date(a.createdAt),
        }));
        if (!hasSuperadmin) {
          normalizedAdmins.unshift(makeDefaultSuperadmin((parsed.nextAdminId ?? 1)));
        }
        return {
          nextGameId: parsed.nextGameId ?? parsed.games.length + 1,
          nextScoreId: parsed.nextScoreId ?? (parsed.scores?.length ?? 0) + 1,
          nextSubId: parsed.nextSubId ?? (parsed.subscribers?.length ?? 0) + 1,
          nextAdminId: Math.max(parsed.nextAdminId ?? 2, normalizedAdmins.length + 1),
          games: parsed.games.map((g) => ({ ...g, createdAt: new Date(g.createdAt) })),
          scores: (parsed.scores ?? []).map((s) => ({ ...s, createdAt: new Date(s.createdAt) })),
          subscribers: (parsed.subscribers ?? []).map((s) => ({ ...s, createdAt: new Date(s.createdAt) })),
          adminUsers: normalizedAdmins,
        };
      }
    }
  } catch {
    // Fall back to fresh seeded store
  }
  const initial = buildSeededLocalData();
  writeLocalStore(initial);
  return initial;
}

function writeLocalStore(data: LocalStoreData): void {
  try {
    fs.writeFileSync(getLocalDataFile(), JSON.stringify(data, null, 2), "utf8");
  } catch {
    // Read-only filesystem safe fallback
  }
}

let pgSeeded = false;
let pgSeedPromise: Promise<void> | null = null;
let lastPgError: { op: string; code: string; reason: string; at: string } | null = null;

function sanitizePgMessage(msg: string): string {
  return msg
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-url]")
    .replace(/\S+@\S+/g, "[redacted]")
    .slice(0, 140);
}

function recordPgError(op: string, err: unknown): void {
  const errObj = err && typeof err === "object" ? (err as Record<string, unknown>) : null;
  const cause =
    errObj && errObj.cause && typeof errObj.cause === "object"
      ? (errObj.cause as Record<string, unknown>)
      : null;
  const code =
    (cause && typeof cause.code === "string" && cause.code) ||
    (errObj && typeof errObj.code === "string" && errObj.code) ||
    (err instanceof Error ? err.name : "DB_ERROR");
  const rawMsg =
    (cause && typeof cause.message === "string" && cause.message) ||
    (err instanceof Error ? err.message : String(err));
  lastPgError = {
    op,
    code,
    reason: sanitizePgMessage(rawMsg),
    at: new Date().toISOString(),
  };
}

export function getLastPgError() {
  return lastPgError;
}

async function ensurePgSeeded(): Promise<void> {
  const db = getDb();
  if (!db || pgSeeded) return;
  if (pgSeedPromise) return pgSeedPromise;

  pgSeedPromise = (async () => {
    const regResult = await db.execute(sql`
      SELECT
        to_regclass('public.games')::text AS games_tbl,
        to_regclass('public.scores')::text AS scores_tbl,
        to_regclass('public.subscribers')::text AS subs_tbl,
        to_regclass('public.admin_users')::text AS admins_tbl,
        to_regclass('public.app_migrations')::text AS mig_tbl
    `);
    const regRow = (regResult.rows?.[0] ?? {}) as Record<string, string | null>;

    if (!regRow.games_tbl) {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "games" (
          "id" serial PRIMARY KEY NOT NULL,
          "slug" varchar(120) NOT NULL UNIQUE,
          "title" varchar(160) NOT NULL,
          "tagline" varchar(240) DEFAULT '' NOT NULL,
          "description" text DEFAULT '' NOT NULL,
          "category" varchar(60) DEFAULT 'Arcade' NOT NULL,
          "tags" text DEFAULT '' NOT NULL,
          "accent" varchar(30) DEFAULT '#d4fb54' NOT NULL,
          "accent2" varchar(30) DEFAULT '#769333' NOT NULL,
          "glyph" varchar(12) DEFAULT 'K' NOT NULL,
          "cover_url" text,
          "source" varchar(20) DEFAULT 'local' NOT NULL,
          "url" text,
          "orientation" varchar(20) DEFAULT 'landscape' NOT NULL,
          "controls" text DEFAULT 'Keyboard + Mouse' NOT NULL,
          "weight" varchar(20) DEFAULT 'light' NOT NULL,
          "status" varchar(20) DEFAULT 'live' NOT NULL,
          "featured" boolean DEFAULT false NOT NULL,
          "sort_order" integer DEFAULT 0 NOT NULL,
          "plays" integer DEFAULT 0 NOT NULL,
          "hypes" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
    }
    if (!regRow.scores_tbl) {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "scores" (
          "id" serial PRIMARY KEY NOT NULL,
          "game_slug" varchar(120) NOT NULL,
          "player" varchar(40) DEFAULT 'Player' NOT NULL,
          "score" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
    }
    if (!regRow.subs_tbl) {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "subscribers" (
          "id" serial PRIMARY KEY NOT NULL,
          "email" varchar(254) NOT NULL,
          "game_slug" varchar(120) DEFAULT 'all' NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS "subscriber_email_game_idx" ON "subscribers" ("email", "game_slug");
      `);
    }
    if (!regRow.admins_tbl) {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "admin_users" (
          "id" serial PRIMARY KEY NOT NULL,
          "email" varchar(254) NOT NULL UNIQUE,
          "role" varchar(20) DEFAULT 'admin' NOT NULL,
          "active" boolean DEFAULT true NOT NULL,
          "invite_passkey_hash" text,
          "totp_secret_enc" text,
          "totp_enabled" boolean DEFAULT false NOT NULL,
          "last_totp_step" integer,
          "failed_attempts" integer DEFAULT 0 NOT NULL,
          "locked_until" timestamp with time zone,
          "token_version" integer DEFAULT 1 NOT NULL,
          "invited_by" varchar(254),
          "last_login_at" timestamp with time zone,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
    }
    if (!regRow.mig_tbl) {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "app_migrations" (
          "name" varchar(100) PRIMARY KEY NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
    }

    const v3Migration = await db
      .select({ name: appMigrations.name })
      .from(appMigrations)
      .where(eq(appMigrations.name, "klyqo_v3_restore_covers_and_fix_urls"))
      .limit(1);

    if (v3Migration.length === 0) {
      for (const sg of seedGames) {
        await db
          .insert(games)
          .values(sg)
          .onConflictDoUpdate({
            target: games.slug,
            set: {
              title: sg.title,
              tagline: sg.tagline ?? "",
              description: sg.description ?? "",
              category: sg.category ?? "Arcade",
              coverUrl: sg.coverUrl ?? null,
              source: sg.source ?? "local",
              controls: sg.controls ?? "Keyboard + Mouse",
              status: sg.status ?? "live",
              featured: Boolean(sg.featured),
              sortOrder: sg.sortOrder ?? 0,
            },
          });
      }

      // Normalize any legacy "embed" source or github.com repo URLs in existing rows
      const existingRows = await db.select().from(games);
      for (const row of existingRows) {
        if (row.url && /^https?:\/\//i.test(row.url)) {
          const normalized = normalizePlayableUrl(row.url);
          if (normalized !== row.url || row.source === "embed") {
            await db
              .update(games)
              .set({ source: "external", url: normalized })
              .where(eq(games.id, row.id));
          }
        }
      }

      await db
        .insert(appMigrations)
        .values({ name: "klyqo_v3_restore_covers_and_fix_urls" })
        .onConflictDoNothing();
    }

    const v4Migration = await db
      .select({ name: appMigrations.name })
      .from(appMigrations)
      .where(eq(appMigrations.name, "klyqo_v4_restore_custom_games"))
      .limit(1);

    if (v4Migration.length === 0) {
      const currentRows = await db.select().from(games);
      for (const row of currentRows) {
        const pointsToCoopTroll =
          row.slug === "co-op-troll" ||
          row.slug === "coop" ||
          Boolean(row.url && /co-op-troll/i.test(row.url));
        if (pointsToCoopTroll) {
          await db
            .update(games)
            .set({
              source: "local",
              url: row.slug === "co-op-troll" ? null : "/games/co-op-troll/index.html",
              coverUrl: row.coverUrl || "/images/co-op-troll-cover.svg",
              tagline: row.tagline || "One team. Zero trust.",
              description:
                row.description ||
                "Co-op platforming with mischievous traps built to test teamwork and friendships.",
              glyph: row.glyph === "K" ? "C" : row.glyph,
            })
            .where(eq(games.id, row.id));
        } else if (row.slug === "rage-maze") {
          await db
            .update(games)
            .set({
              source: "local",
              url: null,
              coverUrl: row.coverUrl || "/images/rage-maze-cover.svg",
              tagline: row.tagline || "Trust nothing. Find the exit.",
              description:
                row.description ||
                "A 3D rage-bait maze built to test your patience and instincts.",
              glyph: row.glyph === "K" ? "R" : row.glyph,
            })
            .where(eq(games.id, row.id));
        }
      }

      await db
        .insert(appMigrations)
        .values({ name: "klyqo_v4_restore_custom_games" })
        .onConflictDoNothing();
    }

    const v5Done = await db
      .select()
      .from(appMigrations)
      .where(eq(appMigrations.name, "klyqo_v5_clean_broken_param_slugs"))
      .limit(1);

    if (v5Done.length === 0) {
      await db
        .delete(games)
        .where(ilike(games.slug, "param-m-m-value-toupper-%"));
      await db
        .insert(appMigrations)
        .values({ name: "klyqo_v5_clean_broken_param_slugs" })
        .onConflictDoNothing();
    }

    const saEmail = getSuperadminEmail();
    const existingSa = await db
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(eq(adminUsers.email, saEmail))
      .limit(1);
    if (existingSa.length === 0) {
      await db
        .insert(adminUsers)
        .values({
          email: saEmail,
          role: "superadmin",
          active: true,
          totpEnabled: false,
        })
        .onConflictDoNothing();
    }
    pgSeeded = true;
  })().catch((err) => {
    pgSeedPromise = null;
    throw err;
  });

  return pgSeedPromise;
}

export interface GameQueryOptions {
  q?: string;
  category?: string;
  status?: string;
  sort?: "featured" | "plays" | "hypes" | "newest";
  limit?: number;
  offset?: number;
}

export async function queryGames(opts: GameQueryOptions = {}): Promise<{
  games: Game[];
  total: number;
  categories: string[];
}> {
  const limit = Math.min(Math.max(opts.limit ?? 24, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const q = opts.q?.trim().toLowerCase() ?? "";
  const category = opts.category?.trim() ?? "";
  const status = opts.status?.trim() ?? "";
  const sort = opts.sort ?? "featured";

  const db = getDb();
  if (db) {
    try {
      await ensurePgSeeded();
      const conditions = [];
      if (category && category.toLowerCase() !== "all") {
        conditions.push(eq(games.category, category));
      }
      if (status && status !== "all") {
        conditions.push(eq(games.status, status));
      }
      if (q) {
        const pattern = `%${q}%`;
        conditions.push(
          or(
            ilike(games.title, pattern),
            ilike(games.tagline, pattern),
            ilike(games.tags, pattern),
            ilike(games.category, pattern)
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const orderBy =
        sort === "plays"
          ? [desc(games.plays), asc(games.sortOrder)]
          : sort === "hypes"
            ? [desc(games.hypes), asc(games.sortOrder)]
            : sort === "newest"
              ? [desc(games.createdAt), desc(games.id)]
              : [desc(games.featured), asc(games.sortOrder), asc(games.id)];

      const rows = await db
        .select()
        .from(games)
        .where(whereClause)
        .orderBy(...orderBy)
        .limit(limit)
        .offset(offset);
      const countRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(games)
        .where(whereClause);
      const catRows = await db.selectDistinct({ category: games.category }).from(games);

      return {
        games: rows,
        total: countRows[0]?.count ?? rows.length,
        categories: catRows.map((c) => c.category).sort(),
      };
    } catch (err) {
      recordPgError("queryGames", err);
      console.error("[KLYQO] Postgres queryGames failed, serving fallback catalog:", err);
    }
  }

  const store = readLocalStore();
  let filtered = store.games.slice();
  if (category && category.toLowerCase() !== "all") {
    filtered = filtered.filter((g) => g.category.toLowerCase() === category.toLowerCase());
  }
  if (status && status !== "all") {
    filtered = filtered.filter((g) => g.status === status);
  }
  if (q) {
    filtered = filtered.filter((g) =>
      `${g.title} ${g.tagline} ${g.tags} ${g.category} ${g.description}`.toLowerCase().includes(q)
    );
  }

  filtered.sort((a, b) => {
    if (sort === "plays") return b.plays - a.plays || a.sortOrder - b.sortOrder;
    if (sort === "hypes") return b.hypes - a.hypes || a.sortOrder - b.sortOrder;
    if (sort === "newest") return b.id - a.id;
    return Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder || a.id - b.id;
  });

  const categories = Array.from(new Set(store.games.map((g) => g.category))).sort();
  return {
    games: filtered.slice(offset, offset + limit),
    total: filtered.length,
    categories,
  };
}

export async function getGameBySlug(slug: string): Promise<Game | null> {
  const db = getDb();
  if (db) {
    try {
      await ensurePgSeeded();
      const rows = await db.select().from(games).where(eq(games.slug, slug)).limit(1);
      return rows[0] ?? null;
    } catch (err) {
      recordPgError("getGameBySlug", err);
      console.error("[KLYQO] Postgres getGameBySlug failed, using fallback:", err);
    }
  }
  const store = readLocalStore();
  return store.games.find((g) => g.slug === slug) ?? null;
}

export async function upsertGame(input: NormalizedGameInput): Promise<{ game: Game; created: boolean }> {
  const db = getDb();
  if (db) {
    await ensurePgSeeded();
    const existing = await db.select().from(games).where(eq(games.slug, input.slug)).limit(1);
    if (existing[0]) {
      const [updated] = await db
        .update(games)
        .set({
          title: input.title,
          tagline: input.tagline,
          description: input.description,
          category: input.category,
          tags: input.tags,
          accent: input.accent,
          accent2: input.accent2,
          glyph: input.glyph,
          coverUrl: input.coverUrl,
          source: input.source,
          url: input.url,
          orientation: input.orientation,
          controls: input.controls,
          weight: input.weight,
          status: input.status,
          featured: input.featured,
          sortOrder: input.sortOrder,
        })
        .where(eq(games.slug, input.slug))
        .returning();
      return { game: updated, created: false };
    }
    const [inserted] = await db.insert(games).values(input).returning();
    return { game: inserted, created: true };
  }

  const store = readLocalStore();
  const idx = store.games.findIndex((g) => g.slug === input.slug);
  if (idx >= 0) {
    const updated: Game = { ...store.games[idx], ...input };
    store.games[idx] = updated;
    writeLocalStore(store);
    return { game: updated, created: false };
  }
  const createdGame: Game = {
    id: store.nextGameId++,
    ...input,
    plays: 0,
    hypes: 0,
    createdAt: new Date(),
  };
  store.games.push(createdGame);
  writeLocalStore(store);
  return { game: createdGame, created: true };
}

export interface BulkImportItemResult {
  index: number;
  title: string;
  slug?: string;
  outcome: "created" | "updated" | "skipped" | "error";
  reason?: string;
}

export async function bulkImportGames(
  rawItems: Array<Record<string, unknown>>,
  mode: "upsert" | "skip_duplicates" = "upsert"
): Promise<{
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  results: BulkImportItemResult[];
}> {
  const results: BulkImportItemResult[] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    const validated = validateAndNormalizeGame(raw, i);
    const label = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : `Row ${i + 1}`;
    if (!validated.ok) {
      errors++;
      results.push({ index: i, title: label, outcome: "error", reason: validated.error });
      continue;
    }

    const existing = await getGameBySlug(validated.data.slug);
    if (existing && mode === "skip_duplicates") {
      skipped++;
      results.push({
        index: i,
        title: validated.data.title,
        slug: validated.data.slug,
        outcome: "skipped",
        reason: "Slug already exists",
      });
      continue;
    }

    const res = await upsertGame(validated.data);
    if (res.created) {
      created++;
      results.push({ index: i, title: res.game.title, slug: res.game.slug, outcome: "created" });
    } else {
      updated++;
      results.push({ index: i, title: res.game.title, slug: res.game.slug, outcome: "updated" });
    }
  }

  return { created, updated, skipped, errors, results };
}

export async function bulkUpdateGames(
  slugs: string[],
  action: "live" | "soon" | "delete" | "feature" | "unfeature"
): Promise<number> {
  if (slugs.length === 0) return 0;
  const db = getDb();
  if (db) {
    if (action === "delete") {
      const deleted = await db.delete(games).where(inArray(games.slug, slugs)).returning({ id: games.id });
      return deleted.length;
    }
    const patch =
      action === "live"
        ? { status: "live" }
        : action === "soon"
          ? { status: "soon" }
          : action === "feature"
            ? { featured: true }
            : { featured: false };
    const updated = await db.update(games).set(patch).where(inArray(games.slug, slugs)).returning({ id: games.id });
    return updated.length;
  }

  const store = readLocalStore();
  const slugSet = new Set(slugs);
  let count = 0;
  if (action === "delete") {
    const before = store.games.length;
    store.games = store.games.filter((g) => !slugSet.has(g.slug));
    count = before - store.games.length;
  } else {
    store.games = store.games.map((g) => {
      if (!slugSet.has(g.slug)) return g;
      count++;
      if (action === "live") return { ...g, status: "live" };
      if (action === "soon") return { ...g, status: "soon" };
      if (action === "feature") return { ...g, featured: true };
      return { ...g, featured: false };
    });
  }
  writeLocalStore(store);
  return count;
}

export async function syncDropInGames(): Promise<{
  discovered: number;
  created: number;
  updated: number;
}> {
  const gamesDir = path.join(process.cwd(), "public", "games");
  if (!fs.existsSync(gamesDir)) {
    return { discovered: 0, created: 0, updated: 0 };
  }
  const entries = fs.readdirSync(gamesDir, { withFileTypes: true });
  const withManifest: Array<Record<string, unknown>> = [];
  const withoutManifest: Array<Record<string, unknown>> = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const folder = path.join(gamesDir, entry.name);
    const indexPath = path.join(folder, "index.html");
    const manifestPath = path.join(folder, "klyqo.json");
    if (!fs.existsSync(indexPath) && !fs.existsSync(manifestPath)) continue;

    if (fs.existsSync(manifestPath)) {
      let manifest: Record<string, unknown> = {};
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
      } catch {
        manifest = {};
      }
      withManifest.push({
        slug: entry.name,
        title: manifest.title ?? entry.name.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        source: "local",
        status: "live",
        ...manifest,
      });
    } else {
      withoutManifest.push({
        slug: entry.name,
        title: entry.name.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        source: "local",
        status: "live",
      });
    }
  }

  const resA = await bulkImportGames(withManifest, "upsert");
  const resB = await bulkImportGames(withoutManifest, "skip_duplicates");
  return {
    discovered: withManifest.length + withoutManifest.length,
    created: resA.created + resB.created,
    updated: resA.updated + resB.updated,
  };
}

export async function incrementPlays(slug: string): Promise<number | null> {
  const db = getDb();
  if (db) {
    const [updated] = await db
      .update(games)
      .set({ plays: sql`${games.plays} + 1` })
      .where(eq(games.slug, slug))
      .returning({ plays: games.plays });
    return updated?.plays ?? null;
  }
  const store = readLocalStore();
  const game = store.games.find((g) => g.slug === slug);
  if (!game) return null;
  game.plays += 1;
  writeLocalStore(store);
  return game.plays;
}

export async function incrementHypes(slug: string): Promise<number | null> {
  const db = getDb();
  if (db) {
    const [updated] = await db
      .update(games)
      .set({ hypes: sql`${games.hypes} + 1` })
      .where(eq(games.slug, slug))
      .returning({ hypes: games.hypes });
    return updated?.hypes ?? null;
  }
  const store = readLocalStore();
  const game = store.games.find((g) => g.slug === slug);
  if (!game) return null;
  game.hypes += 1;
  writeLocalStore(store);
  return game.hypes;
}

export async function getTopScores(slug: string, limit = 10): Promise<Score[]> {
  const db = getDb();
  if (db) {
    try {
      return await db
        .select()
        .from(scores)
        .where(eq(scores.gameSlug, slug))
        .orderBy(desc(scores.score), asc(scores.createdAt))
        .limit(limit);
    } catch (err) {
      recordPgError("getTopScores", err);
      console.error("[KLYQO] Postgres getTopScores failed, using fallback:", err);
    }
  }
  const store = readLocalStore();
  return store.scores
    .filter((s) => s.gameSlug === slug)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export async function submitScore(slug: string, player: string, score: number): Promise<Score> {
  const cleanPlayer = player.trim().slice(0, 40) || "Player";
  const cleanScore = Math.max(0, Math.min(Math.floor(score), 999_999_999));

  const db = getDb();
  if (db) {
    const [inserted] = await db
      .insert(scores)
      .values({ gameSlug: slug, player: cleanPlayer, score: cleanScore })
      .returning();
    return inserted;
  }
  const store = readLocalStore();
  const item: Score = {
    id: store.nextScoreId++,
    gameSlug: slug,
    player: cleanPlayer,
    score: cleanScore,
    createdAt: new Date(),
  };
  store.scores.push(item);
  writeLocalStore(store);
  return item;
}

export async function addSubscriber(email: string, gameSlug = "all"): Promise<void> {
  const cleanEmail = email.trim().toLowerCase().slice(0, 254);
  const db = getDb();
  if (db) {
    await db
      .insert(subscribers)
      .values({ email: cleanEmail, gameSlug })
      .onConflictDoNothing();
    return;
  }
  const store = readLocalStore();
  const exists = store.subscribers.some(
    (s) => s.email === cleanEmail && s.gameSlug === gameSlug
  );
  if (!exists) {
    store.subscribers.push({
      id: store.nextSubId++,
      email: cleanEmail,
      gameSlug,
      createdAt: new Date(),
    });
    writeLocalStore(store);
  }
}

export async function removeSubscriber(email: string): Promise<number> {
  const cleanEmail = email.trim().toLowerCase();
  const db = getDb();
  if (db) {
    const deleted = await db
      .delete(subscribers)
      .where(eq(subscribers.email, cleanEmail))
      .returning({ id: subscribers.id });
    return deleted.length;
  }
  const store = readLocalStore();
  const before = store.subscribers.length;
  store.subscribers = store.subscribers.filter((s) => s.email !== cleanEmail);
  writeLocalStore(store);
  return before - store.subscribers.length;
}

export async function listSubscribers(): Promise<Subscriber[]> {
  const db = getDb();
  if (db) {
    return db.select().from(subscribers).orderBy(desc(subscribers.createdAt));
  }
  const store = readLocalStore();
  return store.subscribers.slice().sort((a, b) => b.id - a.id);
}

// ============================================================================
// Admin Users & Authenticator (TOTP) Store
// ============================================================================

export async function getAdminUserByEmail(email: string): Promise<AdminUser | null> {
  const clean = email.trim().toLowerCase();
  const db = getDb();
  if (db) {
    await ensurePgSeeded();
    const rows = await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.email, clean))
      .limit(1);
    return rows[0] ?? null;
  }
  const store = readLocalStore();
  return store.adminUsers.find((u) => u.email === clean) ?? null;
}

export async function listAdminUsers(): Promise<
  Array<{
    id: number;
    email: string;
    role: string;
    active: boolean;
    totpEnabled: boolean;
    invitedBy: string | null;
    lastLoginAt: Date | null;
    createdAt: Date;
  }>
> {
  const db = getDb();
  if (db) {
    await ensurePgSeeded();
    return db
      .select({
        id: adminUsers.id,
        email: adminUsers.email,
        role: adminUsers.role,
        active: adminUsers.active,
        totpEnabled: adminUsers.totpEnabled,
        invitedBy: adminUsers.invitedBy,
        lastLoginAt: adminUsers.lastLoginAt,
        createdAt: adminUsers.createdAt,
      })
      .from(adminUsers)
      .orderBy(asc(adminUsers.id));
  }
  const store = readLocalStore();
  return store.adminUsers.map((u) => ({
    id: u.id,
    email: u.email,
    role: u.role,
    active: u.active,
    totpEnabled: u.totpEnabled,
    invitedBy: u.invitedBy,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  }));
}

export async function upsertInvitedAdmin(params: {
  email: string;
  invitePasskeyHash: string;
  invitedBy: string;
  role?: "admin" | "superadmin";
}): Promise<AdminUser> {
  const cleanEmail = params.email.trim().toLowerCase();
  const role = params.role ?? "admin";
  const db = getDb();
  if (db) {
    await ensurePgSeeded();
    const existing = await getAdminUserByEmail(cleanEmail);
    if (existing) {
      const [updated] = await db
        .update(adminUsers)
        .set({
          active: true,
          invitePasskeyHash: params.invitePasskeyHash,
          totpSecretEnc: null,
          totpEnabled: false,
          lastTotpStep: null,
          failedAttempts: 0,
          lockedUntil: null,
          tokenVersion: existing.tokenVersion + 1,
          invitedBy: params.invitedBy,
        })
        .where(eq(adminUsers.email, cleanEmail))
        .returning();
      return updated;
    }
    const [inserted] = await db
      .insert(adminUsers)
      .values({
        email: cleanEmail,
        role,
        active: true,
        invitePasskeyHash: params.invitePasskeyHash,
        totpEnabled: false,
        invitedBy: params.invitedBy,
      })
      .returning();
    return inserted;
  }

  const store = readLocalStore();
  const idx = store.adminUsers.findIndex((u) => u.email === cleanEmail);
  if (idx >= 0) {
    const existing = store.adminUsers[idx];
    const updated: AdminUser = {
      ...existing,
      active: true,
      invitePasskeyHash: params.invitePasskeyHash,
      totpSecretEnc: null,
      totpEnabled: false,
      lastTotpStep: null,
      failedAttempts: 0,
      lockedUntil: null,
      tokenVersion: existing.tokenVersion + 1,
      invitedBy: params.invitedBy,
    };
    store.adminUsers[idx] = updated;
    writeLocalStore(store);
    return updated;
  }

  const created: AdminUser = {
    id: store.nextAdminId++,
    email: cleanEmail,
    role,
    active: true,
    invitePasskeyHash: params.invitePasskeyHash,
    totpSecretEnc: null,
    totpEnabled: false,
    lastTotpStep: null,
    failedAttempts: 0,
    lockedUntil: null,
    tokenVersion: 1,
    invitedBy: params.invitedBy,
    lastLoginAt: null,
    createdAt: new Date(),
  };
  store.adminUsers.push(created);
  writeLocalStore(store);
  return created;
}

export async function setPendingTotpSecret(email: string, totpSecretEnc: string): Promise<void> {
  const clean = email.trim().toLowerCase();
  const db = getDb();
  if (db) {
    await db
      .update(adminUsers)
      .set({ totpSecretEnc })
      .where(eq(adminUsers.email, clean));
    return;
  }
  const store = readLocalStore();
  const u = store.adminUsers.find((a) => a.email === clean);
  if (u) {
    u.totpSecretEnc = totpSecretEnc;
    writeLocalStore(store);
  }
}

export async function activateAdminTotp(email: string, step: number): Promise<AdminUser | null> {
  const clean = email.trim().toLowerCase();
  const now = new Date();
  const db = getDb();
  if (db) {
    const [updated] = await db
      .update(adminUsers)
      .set({
        totpEnabled: true,
        invitePasskeyHash: null, // Burn one-time invite passkey permanently
        lastTotpStep: step,
        failedAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      })
      .where(eq(adminUsers.email, clean))
      .returning();
    return updated ?? null;
  }
  const store = readLocalStore();
  const u = store.adminUsers.find((a) => a.email === clean);
  if (!u) return null;
  u.totpEnabled = true;
  u.invitePasskeyHash = null;
  u.lastTotpStep = step;
  u.failedAttempts = 0;
  u.lockedUntil = null;
  u.lastLoginAt = now;
  writeLocalStore(store);
  return u;
}

export async function recordTotpLoginSuccess(email: string, step: number): Promise<AdminUser | null> {
  const clean = email.trim().toLowerCase();
  const now = new Date();
  const db = getDb();
  if (db) {
    const [updated] = await db
      .update(adminUsers)
      .set({
        lastTotpStep: step,
        failedAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      })
      .where(eq(adminUsers.email, clean))
      .returning();
    return updated ?? null;
  }
  const store = readLocalStore();
  const u = store.adminUsers.find((a) => a.email === clean);
  if (!u) return null;
  u.lastTotpStep = step;
  u.failedAttempts = 0;
  u.lockedUntil = null;
  u.lastLoginAt = now;
  writeLocalStore(store);
  return u;
}

export async function recordAdminAuthFailure(email: string): Promise<{ lockedUntil: Date | null }> {
  const clean = email.trim().toLowerCase();
  const user = await getAdminUserByEmail(clean);
  if (!user) return { lockedUntil: null };
  const nextAttempts = user.failedAttempts + 1;
  const lockedUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;

  const db = getDb();
  if (db) {
    await db
      .update(adminUsers)
      .set({ failedAttempts: nextAttempts, lockedUntil })
      .where(eq(adminUsers.email, clean));
    return { lockedUntil };
  }
  const store = readLocalStore();
  const u = store.adminUsers.find((a) => a.email === clean);
  if (u) {
    u.failedAttempts = nextAttempts;
    u.lockedUntil = lockedUntil;
    writeLocalStore(store);
  }
  return { lockedUntil };
}

export async function updateAdminAccess(
  email: string,
  action: "revoke" | "activate" | "reset_totp" | "delete",
  newInvitePasskeyHash?: string
): Promise<boolean> {
  const clean = email.trim().toLowerCase();
  if (clean === getSuperadminEmail() && (action === "revoke" || action === "delete")) {
    return false;
  }
  const db = getDb();
  if (db) {
    const existing = await getAdminUserByEmail(clean);
    if (!existing) return false;
    if (action === "delete") {
      await db.delete(adminUsers).where(eq(adminUsers.email, clean));
      return true;
    }
    if (action === "revoke") {
      await db
        .update(adminUsers)
        .set({ active: false, tokenVersion: existing.tokenVersion + 1 })
        .where(eq(adminUsers.email, clean));
      return true;
    }
    if (action === "activate") {
      await db.update(adminUsers).set({ active: true }).where(eq(adminUsers.email, clean));
      return true;
    }
    await db
      .update(adminUsers)
      .set({
        active: true,
        totpEnabled: false,
        totpSecretEnc: null,
        lastTotpStep: null,
        invitePasskeyHash: newInvitePasskeyHash ?? null,
        tokenVersion: existing.tokenVersion + 1,
      })
      .where(eq(adminUsers.email, clean));
    return true;
  }

  const store = readLocalStore();
  const idx = store.adminUsers.findIndex((a) => a.email === clean);
  if (idx === -1) return false;
  const u = store.adminUsers[idx];
  if (action === "delete") {
    store.adminUsers.splice(idx, 1);
  } else if (action === "revoke") {
    u.active = false;
    u.tokenVersion += 1;
  } else if (action === "activate") {
    u.active = true;
  } else {
    u.active = true;
    u.totpEnabled = false;
    u.totpSecretEnc = null;
    u.lastTotpStep = null;
    u.invitePasskeyHash = newInvitePasskeyHash ?? null;
    u.tokenVersion += 1;
  }
  writeLocalStore(store);
  return true;
}
