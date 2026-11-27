# KLYQO — Independent Browser Arcade

A fast, distraction-free browser gaming platform built with **Next.js 16**, **Tailwind CSS v4**, **Drizzle ORM**, and **PostgreSQL** (with automatic local JSON fallback when `DATABASE_URL` is unset).

## Quick Start (Local)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.  
`/admin` intentionally returns **404**. The hidden admin portal lives at `/portal/<ADMIN_PORTAL_SLUG>` (`klyqo-dev-portal` in dev; set a long random `ADMIN_PORTAL_SLUG` in production):
- **Superadmin (`ranaharshit633@gmail.com`):** On very first login, enter your email + `ADMIN_SECRET` to scan the Authenticator QR code. After enrollment, you only need your email + 6-digit Authenticator code.
- **Invited Admins:** Inside the **Team & Security** tab, the Superadmin can grant access to an email with a one-time setup passkey. Once the invited admin pairs their Authenticator app, the passkey is permanently burned and they also sign in with email + 6-digit TOTP code only.
- **Optional IP Restriction:** Set `ADMIN_ALLOWED_IPS` (comma-separated) in production to restrict portal & admin API access to specific IPs.

## Free Production Deployment (Vercel + Neon / Supabase)

1. **Database:** Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com).
2. **Push schema:**
   ```bash
   DATABASE_URL="your-postgres-url" npx drizzle-kit push
   ```
3. **Deploy to Vercel:**
   - Import this repository in Vercel.
   - Set environment variables:
     - `DATABASE_URL` = your PostgreSQL connection string
     - `ADMIN_SECRET` = a strong private key (16+ characters)
     - `NEXT_PUBLIC_SITE_URL` = your domain (e.g. `https://klyqo.swiftsane.com`)
     - `PUBLISHER_CONTACT_EMAIL` = your contact email

## Adding & Removing Games

- **Single Game (`/admin` → + Add Single Game):** Paste any GitHub Pages / Cloudflare Pages URL or upload a `.zip` HTML5 build (persistent storage required for runtime ZIP uploads).
- **Bulk Import (`/admin` → Bulk Import):** Paste JSON, CSV, or `Title | https://...` lines to add up to 200 games at once.
- **Drop-In Folder Sync:** Place builds in `public/games/<slug>/index.html` and click **Sync public/games** in `/admin`.
- **Bulk Remove / Status:** Select rows in `/admin` → **Catalog** and click **Delete**, **Set Live**, **Set Soon**, or **Feature**.

## Verification

```bash
npm run typecheck
npm run lint
npm run build
npm run test:e2e
```
