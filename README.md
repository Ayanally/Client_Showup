# One4All — Digital Cookbook, Table Order Sheet & Cafe Admin

**One4All** (*"Stop paying the wait tax."*) is a mobile-first, multi-tenant interactive restaurant cookbook, price-free **Show to Staff** table order sheet, item-level review engine, and cafe owner portal built to run at `$0/month` on **Cloudflare Pages + Hono + Cloudflare D1 + Upstash Blob**.

---

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19 + Vite (`src/`) | Interactive 5-chapter digital cookbook, tray/order sheet, reviews & admin portal |
| Backend API | Hono on Cloudflare Pages Functions (`functions/api/[[route]].js`) | REST API for menus, table sessions, ratings, feedback, analytics, monitoring & media |
| Database | Cloudflare D1 (`migrations/`, SQLite) | Multi-tenant cafes, categories, dishes, sessions, ratings, feedback, errors & `media_assets` |
| Media Storage | Upstash Blob (`@upstash/blob`, `functions/api/_lib/blob.js`) | Dish photos (`<= 8 MB`) & category videos (`<= 45 MB`) with HTTP `206` Range seeking & free-tier quota caps |

---

## Prerequisites for Collaborators

- **Node.js `>= 20`** and **`npm`**
- A free **Cloudflare** account *(only required for remote D1 / production deployment; local D1 works offline without an account)*
- A free **Upstash** account with a Blob bucket token *(no credit card required; only needed when testing file uploads)*

---

## 1. Initial Local Setup

### Step 1: Clone & Install Dependencies
```bash
git clone <YOUR_GITHUB_REPO_URL>
cd 14All_Client
npm install
```

### Step 2: Configure Environment Files (`.dev.vars` and optional `.env`)
Copy `.env.example` into `.dev.vars` (used locally by `wrangler pages dev` for backend secrets):

```powershell
# Windows PowerShell
Copy-Item .env.example .dev.vars
```
```bash
# macOS / Linux
cp .env.example .dev.vars
```

Edit `.dev.vars` and set at least the two backend secrets:
```env
ADMIN_TOKEN_SECRET=replace-with-any-random-32-plus-character-string
UPSTASH_BLOB_TOKEN=your-upstash-blob-token-from-repo-owner-or-upstash-console
```
> **Security Note:** `.dev.vars`, `.env`, `backup-*.sql`, and `backups/` are gitignored in `.gitignore`. Never commit real secrets or database backups.

If you need frontend build-time variables locally (for example `VITE_TURNSTILE_SITE_KEY` or `VITE_API_BASE_URL`), copy `.env.example` to `.env` as well. For standard local full-stack runs, `.dev.vars` alone is enough.

### Step 3: Initialize & Seed Local Cloudflare D1 Database
Apply all SQL migrations (`0001_init.sql` through `0004_blob_provider.sql`) to your local persistent SQLite state under `.wrangler/state`:

```bash
npm run db:migrate:local
```

This creates all 9 tables and seeds the pilot cafe **`the-third-spot`** (*The Third Spot*) with 5 categories (`Noodles`, `Pizza`, `Pasta`, `Burgers`, `Desserts`) and 22 dishes.

---

## 2. Running the Project Locally

### Option A: Full-Stack Local Server (Recommended — Frontend + API + D1 + Blob)
Build the frontend bundle and start Cloudflare Pages Functions locally on port `8788`:

```bash
npm run build
npm run dev:api
```

Open in your browser:
- **Customer QR Menu (Table 04):** `http://127.0.0.1:8788/?table=04` *(or `/menu/the-third-spot?table=04`)*
- **Cafe Admin Dashboard:** `http://127.0.0.1:8788/admin/the-third-spot`
  - Default pilot password (seeded in `migrations/0002_seed_pilot.sql`): **`one4all-pilot-2027`**
- **API Health Check:** `http://127.0.0.1:8788/api/health`

> **Important:** Whenever you edit `.dev.vars`, stop (`Ctrl+C`) and restart `npm run dev:api` so Wrangler reloads the updated secrets.

### Option B: Frontend Hot-Reload Workflow (While Editing React/CSS)
Run the API backend in Terminal 1 and Vite's hot-reload dev server in Terminal 2 (`vite.config.js` automatically proxies `/api/*` requests to `http://127.0.0.1:8788`):

- **Terminal 1:** `npm run dev:api`
- **Terminal 2:** `npm run dev` *(opens `http://localhost:5173`)*

### Option C: Frontend-Only Static Mode (No Backend)
```bash
npm run dev
```
If the backend is not running, `src/App.jsx` automatically falls back to static demo data in `src/data/menuData.js`. (`/admin/:slug` and media uploads require Option A or B.)

---

## 3. Available `npm` Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts Vite dev server on `:5173` (proxies `/api` to `:8788`) |
| `npm run build` | Builds `./dist` for Cloudflare Pages (`base: "/"`) |
| `npm run build:gh` | Builds `./dist` for GitHub Pages subpath (`/Client_Showup/`) |
| `npm run dev:api` | Runs local Cloudflare Pages Functions + static `./dist` + D1 on `http://127.0.0.1:8788` |
| `npm run db:migrate:local` | Applies pending SQL files in `migrations/` to local `.wrangler/state` |
| `npm run db:migrate:remote` | Applies pending SQL files in `migrations/` to production remote D1 (`one4all-db`) |
| `npm run db:backup` | Exports production remote D1 to `backups/backup-YYYY-MM-DD.sql` |
| `npm run db:backup:local` | Exports local D1 to `backups/backup-local-YYYY-MM-DD.sql` |
| `npm run deploy` | Builds `./dist` and deploys directly to Cloudflare Pages via Wrangler |

---

## 4. Key Routes & Features

### Customer Experience
- **`/` or `/menu/:slug?table=04`**: Interactive physical-style digital cookbook with touch/drag/keyboard page-turn animations, page-turn audio toggle, dynamic dish nutrition panel, rotating Chef's Special badge, and HTML5 category video preview.
- **Tray → Show to Staff (`OrderSheetModal.jsx`)**: Generates a 4-digit `#shortCode` order sheet with `Table` badge, price-free `qty × item` list for cashier handoff, and an on-sheet **`Rate the items`** button.
- **Item-Level Review (`ReviewModal.jsx`)**: 1–5 star per-dish rating saved to D1, plus equal **Share Private Feedback** (D1 + optional WhatsApp/Telegram alert) and **Leave a Google Review** options. Includes a one-time wake-up reminder (`visibilitychange` within `15 min – 3 hr`) if a guest keeps the tab open after eating.

### Cafe Admin Portal (`/admin/:slug`)
- **Ratings & Analytics**: Pilot KPIs (`QR Scans`, `Menu Views`, `Order Sheets`, `Google Clicks`), per-dish rating averages, private guest feedback, and client runtime error logs.
- **Menu & Photos**: Add dishes, edit dish names/prices/descriptions inline, toggle `In Stock / Sold Out`, `Bestseller`, `Chef's Special`, and upload/replace/remove dish photos and category videos/posters to Upstash Blob (or paste external/Google Drive URLs).
- **Media Library**: View all uploaded Blob files, copy `/api/media/...` URLs, replace/delete assets, and monitor the **Upstash Blob Free-Tier Usage Meter** (capped by default at `950 MB` storage and `1,800` monthly writes via `wrangler.toml` `[vars]`).
- **Cafe Settings**: Update Cafe Name, Tagline, Google Business Place ID, WhatsApp number, and instant toggles for **Nutrition Panel** and **Table Booking**. *(All changes sync automatically to the Public Menu without restarting.)*

---

## 5. Folder Structure

```text
14All_Client/
├── functions/
│   └── api/
│       ├── [[route]].js        # Hono REST API (menu, sessions, ratings, media, admin)
│       └── _lib/
│           ├── auth.js         # SHA-256 password verification & HMAC admin cookies
│           ├── blob.js         # Upstash Blob SDK client, quota guards & key ownership
│           └── security.js     # Rate limiter, Turnstile verification & Telegram alerts
├── migrations/
│   ├── 0001_init.sql           # Core multi-tenant tables
│   ├── 0002_seed_pilot.sql     # Pilot seed for 'the-third-spot'
│   ├── 0003_media_assets.sql   # media_assets table
│   └── 0004_blob_provider.sql  # cafe_slug & storage_provider columns
├── public/assets/              # Local fallback food photography & page-turn audio
├── scripts/
│   ├── backup-db.mjs           # Weekly D1 export helper
│   └── hash-password.mjs       # Generate salted SHA-256 admin password hashes
├── src/
│   ├── components/             # React UI (DigitalBook, OrderSheetModal, ReviewModal, AdminDashboard, etc.)
│   ├── data/menuData.js        # Fallback menu data + Google Drive / media URL resolver
│   ├── services/api.js         # Frontend fetch clients
│   ├── styles/                 # global.css, book.css, components.css
│   └── utils/                  # routing.js, monitoring.js, chefSpecial.js, pageTurnSound.js
├── wrangler.toml               # Cloudflare Pages + D1 binding + Blob quota vars
├── .env.example                # Template for .env / .dev.vars
└── package.json
```

---

## 6. Production Deployment (Cloudflare Pages)

1. **Authenticate Wrangler** *(first time only)*:
   ```bash
   npx wrangler login
   ```
2. **Apply database migrations to remote D1** *(safe and non-destructive)*:
   ```bash
   npm run db:migrate:remote
   ```
3. **Ensure Production Secrets exist** in Cloudflare Dashboard → **Workers & Pages** → `one4all-client` → **Settings** → **Variables and Secrets**:
   - `ADMIN_TOKEN_SECRET` *(Secret, 32+ random chars)*
   - `UPSTASH_BLOB_TOKEN` *(Secret, from Upstash Console)*
4. **Deploy:**
   - Either push to `main` (`git push origin main`) if connected to Cloudflare Pages Git Integration, **or** deploy directly via CLI:
     ```bash
     npm run deploy
     ```
5. **Rotate Default Admin Password Before Client Handover:**
   ```bash
   node scripts/hash-password.mjs "StrongClientPassword"
   npx wrangler d1 execute one4all-db --remote --command="UPDATE cafes SET admin_password_hash = '<GENERATED_HASH>' WHERE slug = 'the-third-spot';"
   ```

---

## 7. Weekly Database Backup & Restore

Run a weekly export and keep the `.sql` file outside the repo (laptop / Google Drive):

```bash
# Backup remote production D1
npm run db:backup
# Or manually:
npx wrangler d1 export one4all-db --remote --output backup-YYYY-MM-DD.sql

# Restore if needed:
npx wrangler d1 execute one4all-db --remote --file=backups/backup-YYYY-MM-DD.sql
```

---

## 8. Common Troubleshooting

- **Admin shows `"Blob Token Needed"` locally:** Ensure `UPSTASH_BLOB_TOKEN` is set in `.dev.vars`, then fully stop any running Wrangler/Node process on port `8788` and run `npm run build && npm run dev:api`.
- **`"no such table"` errors locally:** Run `npm run db:migrate:local`.
- **Collaborator wants to inspect static frontend only:** Run `npm run dev` on `:5173`; menu data loads from `src/data/menuData.js`.
- **Check backend + storage status anytime:** Visit `/api/health` — healthy full-stack output returns `{"ok":true,"db":"connected","storage":"connected","provider":"upstash_blob"}`.
