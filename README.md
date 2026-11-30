# Curaseo

**SEO and security, fixed for you.** Paste a website address. Curaseo scans the site, finds every SEO and security gap, explains each one in plain language, and prepares the fixes itself, so site owners don't need to touch their code.

**Live app:** _coming soon — add the Netlify link here once deployed (for example `https://curaseo.netlify.app`)_

---

## What it does

1. **Scan**: enter a URL. Curaseo crawls up to 15 pages (configurable) and runs 49 checks: 29 for SEO and 20 for security.
2. **Report**: every issue is listed with its severity, the pages it affects, and what it means in plain words. Issues are split into *We fix this* and *Needs you*.
3. **Fixes prepared**: for each fixable issue Curaseo writes the exact change, such as page titles, meta descriptions, share-preview (Open Graph) tags, structured data, `robots.txt` and the sitemap. Each fix can be copied with one click.
4. **Site page**: one place per website with SEO and security scores, a setup checklist, prepared fixes, items waiting on the owner, the full activity log and the scan history.

Scores are colour coded: **80–100 good** (green), **50–79 fair** (orange), **0–49 poor** (red).

### Accounts and ownership

- Sign up and log in with email and password.
- Every site and scan belongs to one account. Someone else's site or scan returns "not found", so IDs can't be guessed.
- Owners prove they own a domain with a **DNS TXT record**, a **meta tag**, or a **file** under `/.well-known/`.
- Owners confirm their business details (name, type, location, phone). Fixes are then rewritten using those details.

### Status and roadmap

| Milestone | State |
|---|---|
| 1. Scanner, fix engine, report, site page | Done |
| 2. Accounts, ownership checks, domain verification, business profile | Done |
| 3. Edge layer: fixes go live automatically after a one-time DNS connection, with preview, visual check and rollback | Next |
| 4. Statistics: Google Search Console rankings, clicks and trends | Planned |

Until milestone 3 ships, fixes are **prepared and shown**, not yet applied to live websites. The owner's website itself is never changed.

---

## Tech stack

- **Next.js 16** (App Router) with **React 19** and **TypeScript**
- **PostgreSQL** with **Drizzle ORM** (migrations in [`drizzle/`](drizzle/))
- **Cheerio** for HTML parsing, **undici** for SSRF-safe fetching, **Zod** for validation
- **Vitest** for tests

---

## Run it locally

### Requirements

- Node.js **20.9 or newer**
- PostgreSQL **14 or newer**

### 1. Install

```bash
git clone <your-repo-url> curaseo
cd curaseo
npm install
```

### 2. Create the database

Use a dedicated, least-privilege database user:

```sql
CREATE USER seo_app WITH PASSWORD 'choose-a-strong-password';
CREATE DATABASE seo_platform OWNER seo_app;
```

### 3. Configure environment variables

```bash
cp .env.example .env.local
```

Then fill in `.env.local`:

| Variable | Required | What it is |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string, e.g. `postgres://seo_app:password@localhost:5432/seo_platform` |
| `IP_HASH_SECRET` | Yes | Random secret of at least 32 characters, used to hash visitor IPs. Generate with `openssl rand -hex 32` |
| `APP_ORIGIN` | Yes | Public URL of the app, e.g. `http://localhost:3000`. Used to reject cross-site form posts |
| `PAGESPEED_API_KEY` | No | Google PageSpeed Insights API key, adds mobile speed data to scans |
| `SCAN_MAX_PAGES` | No | Pages crawled per scan (default `15`, max `500`) |
| `SCANS_PER_MINUTE_PER_IP` | No | Scan rate limit per visitor (default `5`) |
| `ALLOW_PRIVATE_TARGETS` | No | `true` lets you scan `localhost` and private IPs while developing. Always off in production |

The app checks these at startup and refuses to start with a clear message if any are missing or invalid.

### 4. Create the tables and start

```bash
npm run db:migrate
npm run dev
```

Open <http://localhost:3000>.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Automated tests (security, accounts, crawler, checks, fixes) |
| `npm run typecheck` | TypeScript check |
| `npm run db:generate` | Create a migration after editing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:studio` | Browse the database in Drizzle Studio |

---

## Deploy to Netlify

Netlify detects Next.js and sets up the build on its own.

1. **Get a hosted PostgreSQL database.** Netlify doesn't host a database for this app. Use a managed Postgres provider such as Neon or Supabase and copy its connection string.
2. **Create the tables** in that database from your machine:
   ```bash
   DATABASE_URL="<hosted connection string>" npm run db:migrate
   ```
3. **Push this repository to GitHub**, then in Netlify choose **Add new site → Import an existing project** and pick the repo.
4. **Build settings** (usually filled in automatically):
   - Build command: `npm run build`
   - Publish directory: `.next`
5. **Environment variables** (Site configuration → Environment variables):
   - `DATABASE_URL`: the hosted connection string
   - `IP_HASH_SECRET`: a new value from `openssl rand -hex 32` (don't reuse your local one)
   - `APP_ORIGIN`: your Netlify URL, e.g. `https://curaseo.netlify.app`, with no trailing slash. If this doesn't match the real address, every form submit is rejected.
   - Leave `ALLOW_PRIVATE_TARGETS` unset.
6. **Deploy**, then put the live link at the top of this README.

### Known limits on Netlify

- **Long scans may be cut off.** A scan takes about a minute and runs in the background after the request returns. Netlify functions are stopped after a short time limit (about 10 seconds by default), so a scan can stop partway. For reliable scans, run them on a host with long-running servers (such as Render, Railway or Fly.io), or move scanning to a background worker. A queue-based worker is on the roadmap.
- **Rate limits are per instance.** Login and scan rate limits are held in memory, so each serverless instance counts separately. Use a shared store such as Redis for strict limits.

---

## Project structure

```
src/
  proxy.ts               Content-Security-Policy with a fresh nonce per request
  env.ts                 Validated configuration
  db/schema.ts           Tables: users, sessions, sites, scans, fixes, activities
  lib/security/          SSRF-safe fetch, IP rules, rate limiting, origin check
  lib/scanner/           Crawl, extract, business profile, checks, scoring
  lib/fixes/             Fix types, copywriting rules, fix generator
  lib/auth/              Passwords, sessions, ownership, safe redirects
  lib/verify.ts          Domain ownership verification
  lib/scan-runner.ts     Runs a scan and records the results
  app/                   Pages and API routes
  components/            UI: scan form, report, site tabs, code blocks, score badges
tests/                   Vitest suites and a deliberately weak test website
drizzle/                 Database migrations
```

---

## Security

- **Safe scanning of user-supplied URLs:** DNS is checked at connect time, only ports 80 and 443 are allowed, every redirect is re-checked, and responses have size and time limits. Private and local addresses are always refused in production.
- **Passwords** are hashed with scrypt. **Session tokens** are stored only as SHA-256 hashes, in `__Host-` httpOnly cookies in production.
- **Login protection:** rate limits per network and per account, and the same answer for a wrong email or a wrong password.
- **Headers:** strict CSP with per-request nonces, HSTS, `X-Frame-Options: DENY`, `nosniff`, and a locked-down Permissions-Policy.
- **Ownership checks** on every page and API route.
