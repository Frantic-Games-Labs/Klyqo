import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { generateTotpCode, getCurrentTotpStep } from "../src/lib/totp";
import { normalizePlayableUrl } from "../src/lib/game-validation";

const TEST_DATA_FILE = path.join(process.cwd(), ".klyqo-test-data.json");

test.beforeAll(() => {
  if (fs.existsSync(TEST_DATA_FILE)) fs.unlinkSync(TEST_DATA_FILE);
});

test.afterAll(() => {
  if (fs.existsSync(TEST_DATA_FILE)) fs.unlinkSync(TEST_DATA_FILE);
});

test("home page renders games, toggles dark/light mode, filters, and opens theater", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Pick a cartridge/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Snake ’97" }).first()).toBeVisible();

  // Verify no public Studio link is exposed
  await expect(page.getByRole("link", { name: /Studio/i })).toHaveCount(0);

  // Theme toggle (Dark <-> Light)
  const html = page.locator("html");
  const initialTheme = await html.getAttribute("data-theme");
  await page.getByRole("button", { name: /Switch to (light|dark) mode/i }).click();
  const nextTheme = await html.getAttribute("data-theme");
  expect(nextTheme).not.toBe(initialTheme);

  // Search filter
  const search = page.getByLabel("Search games");
  await search.fill("Drift");
  await expect(page.getByRole("heading", { name: "Midnight Drift" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Blockfall" })).toBeHidden();

  // Clear search
  await page.getByLabel("Clear search").click();
  await expect(page.getByRole("heading", { name: "Blockfall" })).toBeVisible();

  // Verify ad placements and /ads.txt exist
  await expect(page.locator('[data-ad-variant="horizontal"]').first()).toBeVisible();
  const adsTxt = await page.request.get("/ads.txt");
  expect(adsTxt.status()).toBe(200);

  // Launch Snake ’97 theater
  await page.getByRole("button", { name: /Play Snake ’97/i }).click();
  const iframe = page.locator('iframe[title="Snake ’97"]');
  await expect(iframe).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(iframe).toBeHidden();
});

test("game detail, standalone player, and 404 routes work", async ({ page }) => {
  await page.goto("/games/orbit-zero");
  await expect(page.getByRole("heading", { name: "Orbit Zero" })).toBeVisible();
  await expect(page.getByText("Leaderboard")).toBeVisible();

  await page.goto("/play/dead-pixel");
  await expect(page.locator('iframe[title="Dead Pixel"]')).toBeVisible();

  // Verify fullscreen auto-hiding taskbar header behavior
  await page.getByRole("button", { name: "Toggle fullscreen" }).click();
  const header = page.getByTestId("theater-header");
  await expect(header).toHaveClass(/opacity-0/);
  await page.mouse.move(600, 4);
  await expect(header).toHaveClass(/opacity-100/);
  await page.getByRole("button", { name: "Toggle fullscreen" }).click();

  // Verify standalone & new-tab viewport fit for RAGE Maze and Co-op Troll on compact laptop dimensions
  await page.setViewportSize({ width: 1366, height: 660 });
  await page.goto("/games/rage-maze/index.html");
  await expect(page.getByRole("button", { name: /ENTER THE MAZE/i })).toBeVisible();
  const rageOverflow = await page.evaluate(() => {
    const enterBtn = document.querySelector("button");
    const rect = enterBtn ? enterBtn.getBoundingClientRect() : null;
    const scrollables = [...document.querySelectorAll("*")].filter((el) => {
      const cs = getComputedStyle(el);
      return (cs.overflowY === "auto" || cs.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 2;
    }).length;
    return { scrollables, btnTop: rect?.top ?? -1, btnBottom: rect?.bottom ?? 9999, vh: window.innerHeight };
  });
  expect(rageOverflow.scrollables).toBe(0);
  expect(rageOverflow.btnTop).toBeGreaterThanOrEqual(0);
  expect(rageOverflow.btnBottom).toBeLessThanOrEqual(rageOverflow.vh);

  await page.goto("/games/co-op-troll/index.html");
  const coopHasCanvasOrRoot = await page.evaluate(() => Boolean(document.getElementById("root")?.children.length));
  expect(coopHasCanvasOrRoot).toBe(true);

  const res404 = await page.goto("/games/non-existent-slug-xyz");
  expect(res404?.status()).toBe(404);
  await expect(page.getByText("Cartridge not found")).toBeVisible();
});

test("superadmin TOTP setup, team invite, role isolation, replay protection, and bulk import work", async ({ page }) => {
  const stepNow = getCurrentTotpStep();

  // 0. Verify /admin and wrong portal slugs return 404, and /api/admin/auth rejects missing gate with 404
  const adminRes = await page.goto("/admin");
  expect(adminRes?.status()).toBe(404);
  const wrongGateRes = await page.goto("/portal/wrong-portal-slug-123");
  expect(wrongGateRes?.status()).toBe(404);
  const apiNoGateStatus = await page.evaluate(async () => {
    const r = await fetch("/api/admin/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "identify", email: "ranaharshit633@gmail.com" }),
    });
    return r.status;
  });
  expect(apiNoGateStatus).toBe(404);

  // 1. First-time Superadmin setup for ranaharshit633@gmail.com via secret portal
  await page.goto("/portal/klyqo-dev-portal");
  await page.getByPlaceholder("you@domain.com").fill("ranaharshit633@gmail.com");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByPlaceholder("Enter setup passkey...").fill("klyqo-dev-studio-key");
  await page.getByRole("button", { name: /Continue to Authenticator Setup/i }).click();

  await expect(page.locator('img[alt="Authenticator QR Code"]')).toBeVisible();
  const superSecret = (await page.getByTestId("manual-totp-secret").textContent())!.trim();

  // Enroll using stepNow - 1 (valid in ±1 window, leaving stepNow & stepNow + 1 for subsequent logins)
  await page.getByPlaceholder("000000").fill(generateTotpCode(superSecret, stepNow - 1));
  await page.getByRole("button", { name: /Verify & Activate Authenticator/i }).click();
  await expect(page.getByRole("heading", { name: "Creator Studio" })).toBeVisible();
  await expect(page.getByText("ranaharshit633@gmail.com · superadmin")).toBeVisible();

  // 2. Bulk import + bulk delete
  await page.getByRole("button", { name: /Bulk Import/i }).click();
  await page.getByRole("button", { name: "Run Bulk Import" }).click();
  await expect(page.getByText(/Created: 2/i)).toBeVisible();
  await page.getByRole("button", { name: /Catalog/i }).click();
  await page.getByLabel("Select Neon Pong").check();
  await page.getByLabel("Select Hexa Match").check();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Updated 2 games.")).toBeVisible();

  // 3. Superadmin grants access to an invited admin with a one-time setup passkey
  await page.getByRole("button", { name: /Team & Security/i }).click();
  await page.getByPlaceholder("teammate@domain.com").fill("editor@klyqo.test");
  await page.getByPlaceholder("Initial setup passkey").fill("InvitePasskey123!");
  await page.getByRole("button", { name: "Grant" }).click();
  await expect(page.getByRole("cell", { name: "editor@klyqo.test" })).toBeVisible();

  // 4. Sign out and verify Superadmin logs in via TOTP ONLY (no passkey needed) + replay rejection
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByPlaceholder("you@domain.com").fill("ranaharshit633@gmail.com");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("6-Digit Authenticator Code")).toBeVisible();

  // Replaying stepNow - 1 must be rejected!
  await page.getByPlaceholder("000000").fill(generateTotpCode(superSecret, stepNow - 1));
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByText(/already used/i)).toBeVisible();

  // Using stepNow succeeds
  await page.getByPlaceholder("000000").fill(generateTotpCode(superSecret, stepNow));
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByRole("heading", { name: "Creator Studio" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();

  // 5. Invited admin signs in with one-time passkey, sets up Authenticator, and cannot access Superadmin APIs
  await page.getByPlaceholder("you@domain.com").fill("editor@klyqo.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByPlaceholder("Enter setup passkey...").fill("InvitePasskey123!");
  await page.getByRole("button", { name: /Continue to Authenticator Setup/i }).click();

  const editorSecret = (await page.getByTestId("manual-totp-secret").textContent())!.trim();
  await page.getByPlaceholder("000000").fill(generateTotpCode(editorSecret, stepNow - 1));
  await page.getByRole("button", { name: /Verify & Activate Authenticator/i }).click();
  await expect(page.getByText("editor@klyqo.test · admin")).toBeVisible();
  await expect(page.getByRole("button", { name: /Team & Security/i })).toHaveCount(0);

  // Regular admin receives 403 on /api/admin/team
  const teamStatus = await page.evaluate(async () => {
    const r = await fetch("/api/admin/team");
    return r.status;
  });
  expect(teamStatus).toBe(403);

  // 6. Sign out and log back in as editor using TOTP only (no passkey)
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByPlaceholder("you@domain.com").fill("editor@klyqo.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByPlaceholder("000000").fill(generateTotpCode(editorSecret, stepNow));
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByText("editor@klyqo.test · admin")).toBeVisible();

  // 7. Superadmin logs back in (stepNow + 1) and revokes editor@klyqo.test
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByPlaceholder("you@domain.com").fill("ranaharshit633@gmail.com");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByPlaceholder("000000").fill(generateTotpCode(superSecret, stepNow + 1));
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.getByRole("button", { name: /Team & Security/i }).click();
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("REVOKED")).toBeVisible();

  // Verify URL normalization converts github.com repo links to github.io Pages URLs
  expect(normalizePlayableUrl("https://github.com/Frantic-Games-Labs/Co-op-Troll")).toBe(
    "https://frantic-games-labs.github.io/Co-op-Troll/"
  );

  // Verify all 6 built-in games load cleanly inside /play/[slug] with full height and clickable start
  for (const slug of ["snake", "tetris", "midnight-drift", "orbit-zero", "dusk-valley", "dead-pixel"]) {
    await page.goto(`/play/${slug}`);
    const iframe = page.locator("iframe");
    await expect(iframe).toBeVisible();
    const box = await iframe.boundingBox();
    expect(box && box.height).toBeGreaterThan(300);
    const frame = page.frameLocator("iframe");
    await frame.locator("#startBtn").click();
    await expect(frame.locator("#overlay")).toBeHidden();
  }
});
