import fs from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";

const MAX_COMPRESSED_BYTES = 30 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 150 * 1024 * 1024;
const MAX_FILES = 2000;

export function getGameStorageRoot(): string {
  const custom = process.env.GAME_STORAGE_DIR?.trim();
  if (custom) return path.resolve(process.cwd(), custom);
  return path.join(process.cwd(), "storage", "games");
}

function isSafeRelativePath(rel: string): boolean {
  if (!rel || rel.startsWith("/") || rel.startsWith("\\")) return false;
  if (rel.includes("..") || rel.includes("\0")) return false;
  const segments = rel.split(/[/\\]/).filter(Boolean);
  if (segments.some((s) => s.startsWith(".") || s === "__MACOSX")) return false;
  return true;
}

export function extractGameZip(slug: string, zipBuffer: Uint8Array): {
  ok: true;
  fileCount: number;
  entryUrl: string;
} | {
  ok: false;
  error: string;
} {
  if (zipBuffer.byteLength > MAX_COMPRESSED_BYTES) {
    return { ok: false, error: "ZIP archive exceeds 30 MB limit." };
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBuffer);
  } catch {
    return { ok: false, error: "Invalid or corrupted ZIP archive." };
  }

  const allPaths = Object.keys(entries).filter((p) => !p.endsWith("/"));
  if (allPaths.length === 0) {
    return { ok: false, error: "ZIP archive contains no files." };
  }
  if (allPaths.length > MAX_FILES) {
    return { ok: false, error: `ZIP archive exceeds ${MAX_FILES} files limit.` };
  }

  // Strip a single common enclosing folder if present
  const firstSegments = new Set(allPaths.map((p) => p.split("/")[0]));
  const stripPrefix =
    firstSegments.size === 1 && allPaths.every((p) => p.includes("/"))
      ? `${Array.from(firstSegments)[0]}/`
      : "";

  let expandedBytes = 0;
  let hasIndexHtml = false;
  const normalizedFiles: Array<{ relPath: string; data: Uint8Array }> = [];

  for (const rawPath of allPaths) {
    const relPath = stripPrefix && rawPath.startsWith(stripPrefix)
      ? rawPath.slice(stripPrefix.length)
      : rawPath;
    if (!isSafeRelativePath(relPath)) continue;
    const data = entries[rawPath];
    expandedBytes += data.byteLength;
    if (expandedBytes > MAX_EXPANDED_BYTES) {
      return { ok: false, error: "Expanded archive exceeds 150 MB limit." };
    }
    if (relPath.toLowerCase() === "index.html") {
      hasIndexHtml = true;
    }
    normalizedFiles.push({ relPath, data });
  }

  if (!hasIndexHtml) {
    return { ok: false, error: "Archive must contain an index.html entry point at root (or inside one enclosing folder)." };
  }

  const root = getGameStorageRoot();
  const targetDir = path.join(root, slug);
  const stagingDir = path.join(root, `.staging-${slug}-${Date.now()}`);

  try {
    const resolvedStaging = path.resolve(stagingDir);
    fs.mkdirSync(resolvedStaging, { recursive: true });
    for (const file of normalizedFiles) {
      const dest = path.resolve(resolvedStaging, file.relPath);
      if (!dest.startsWith(resolvedStaging + path.sep)) {
        return { ok: false, error: "Unsafe archive path detected." };
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, file.data);
    }
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    fs.renameSync(stagingDir, targetDir);
  } catch (err) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to write extracted game files.",
    };
  }

  return {
    ok: true,
    fileCount: normalizedFiles.length,
    entryUrl: `/api/games/${slug}/bundle/index.html`,
  };
}
