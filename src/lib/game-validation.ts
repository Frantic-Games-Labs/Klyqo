export const CATEGORIES = [
  "Arcade",
  "Puzzle",
  "Racing",
  "Action",
  "Adventure",
  "Strategy",
  "Sports",
] as const;

export const ACCENT_PALETTE: Array<[string, string]> = [
  ["#d4fb54", "#769333"],
  ["#38bdf8", "#0369a1"],
  ["#ff6b4a", "#9a3412"],
  ["#fbbf24", "#92400e"],
  ["#34d399", "#065f46"],
  ["#fb7185", "#9f1239"],
];

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export function isValidHexColor(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color.trim());
}

export function isSafeRelativeAssetPath(value: string): boolean {
  const v = value.trim();
  return v.startsWith("/") && !v.startsWith("//") && !v.includes("..") && !v.includes("\\");
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Converts https://github.com/<owner>/<repo> into https://<owner>.github.io/<repo>/ for iframe play */
export function normalizePlayableUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const u = new URL(trimmed);
    if (u.hostname.toLowerCase() === "github.com") {
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts.length >= 2) {
        const owner = parts[0].toLowerCase();
        const repo = parts[1].replace(/\.git$/i, "");
        return `https://${owner}.github.io/${repo}/`;
      }
    }
  } catch {
    // Keep original if unparseable
  }
  return trimmed;
}

export interface NormalizedGameInput {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: string;
  tags: string;
  accent: string;
  accent2: string;
  glyph: string;
  coverUrl: string | null;
  source: "local" | "external";
  url: string | null;
  orientation: "landscape" | "portrait" | "square";
  controls: string;
  weight: "light" | "medium" | "heavy";
  status: "live" | "soon";
  featured: boolean;
  sortOrder: number;
}

export function validateAndNormalizeGame(
  raw: Record<string, unknown>,
  index = 0
): { ok: true; data: NormalizedGameInput } | { ok: false; error: string } {
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title || title.length < 2 || title.length > 160) {
    return { ok: false, error: "Title must be between 2 and 160 characters." };
  }

  const rawSlug = typeof raw.slug === "string" && raw.slug.trim() ? raw.slug : title;
  const slug = slugify(rawSlug);
  if (!slug || slug.length < 2) {
    return { ok: false, error: "Could not derive a valid URL slug." };
  }

  const source =
    raw.source === "external" ||
    raw.source === "embed" ||
    (typeof raw.url === "string" && /^https?:\/\//i.test(raw.url.trim()))
      ? "external"
      : "local";

  const rawUrl = typeof raw.url === "string" && raw.url.trim() ? raw.url.trim() : null;
  const url = source === "external" && rawUrl ? normalizePlayableUrl(rawUrl) : rawUrl;
  if (source === "external" && (!url || !isValidHttpUrl(url))) {
    return { ok: false, error: `External game "${title}" requires a valid http(s) URL.` };
  }
  if (source === "local" && url && !isSafeRelativeAssetPath(url)) {
    return { ok: false, error: `Local game "${title}" has an invalid relative path.` };
  }

  const palette = ACCENT_PALETTE[index % ACCENT_PALETTE.length];
  const accent = typeof raw.accent === "string" && isValidHexColor(raw.accent) ? raw.accent.trim() : palette[0];
  const accent2 = typeof raw.accent2 === "string" && isValidHexColor(raw.accent2) ? raw.accent2.trim() : palette[1];

  const category =
    typeof raw.category === "string" && raw.category.trim()
      ? raw.category.trim().slice(0, 60)
      : "Arcade";

  const orientation =
    raw.orientation === "portrait" || raw.orientation === "square" ? raw.orientation : "landscape";

  const weight = raw.weight === "medium" || raw.weight === "heavy" ? raw.weight : "light";
  const status = raw.status === "soon" ? "soon" : "live";

  const rawCoverUrl =
    typeof raw.coverUrl === "string" && raw.coverUrl.trim()
      ? raw.coverUrl.trim()
      : typeof raw.cover_url === "string" && raw.cover_url.trim()
        ? raw.cover_url.trim()
        : null;
  const coverUrl =
    rawCoverUrl && (isValidHttpUrl(rawCoverUrl) || isSafeRelativeAssetPath(rawCoverUrl))
      ? rawCoverUrl
      : null;

  return {
    ok: true,
    data: {
      slug,
      title,
      tagline:
        typeof raw.tagline === "string" && raw.tagline.trim()
          ? raw.tagline.trim().slice(0, 240)
          : "Instant browser play.",
      description:
        typeof raw.description === "string" && raw.description.trim()
          ? raw.description.trim().slice(0, 2000)
          : `${title} — playable directly in your browser on KLYQO.`,
      category,
      tags: typeof raw.tags === "string" ? raw.tags.trim().slice(0, 300) : category.toLowerCase(),
      accent,
      accent2,
      glyph:
        typeof raw.glyph === "string" && raw.glyph.trim()
          ? raw.glyph.trim().slice(0, 2).toUpperCase()
          : title.slice(0, 1).toUpperCase(),
      coverUrl,
      source,
      url,
      orientation,
      controls:
        typeof raw.controls === "string" && raw.controls.trim()
          ? raw.controls.trim().slice(0, 300)
          : "Keyboard + Mouse",
      weight,
      status,
      featured: Boolean(raw.featured),
      sortOrder: typeof raw.sortOrder === "number" && Number.isFinite(raw.sortOrder) ? raw.sortOrder : 100 + index,
    },
  };
}

/** Parse CSV text (header row + data rows, supports quoted fields) into plain objects */
export function parseGamesCsv(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);
  if (lines.length < 2) return [];

  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = parseLine(lines[0]).map((h) => h.trim());
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) row[header] = values[idx] ?? "";
    });
    rows.push(row);
  }
  return rows;
}
