# Handoff: where we stopped

Give this file to Claude at the start of the next session, together with the
project zip, and say "continue from HANDOFF.md".

## Product (agreed)

A platform that reads a website from its URL and APPLIES SEO and security
fixes itself (not just a report like Semrush/Ahrefs).

- Part 1: paste URL -> scan -> report of what's missing -> fixes applied
  automatically after a one-time connection (DNS to our edge layer, or a
  WordPress/Shopify plugin). Full activity history per site.
- Part 2 (separate module): statistics - rankings, clicks, impressions via
  Google Search Console, up/down trends, health score per scan.
- Fix logic: add what's missing, improve what's clearly broken, never touch
  what's good. Visual pixel-diff check before any fix goes live; automatic
  rollback; owner edits are locked; content/library updates go to "Needs you".
- Real limits stated to the user: can't change a site without a connection
  step; rankings need Search Console; security probing stays passive until
  domain ownership is verified.

## UI design (approved direction)

Design canvas (6 screens: Home, Scanning, Report, Connect, Site page,
Statistics): https://claude.ai/artifact/5i89EMLaGu5gqpRRSsDJYP
Palette: bg #F2F4F3, ink #16202A, blue #1F4FD1 (we fix), orange #B54708
(needs you), red #9F1C1C (critical). Fonts: Schibsted Grotesk + JetBrains Mono.
Brand name: Curaseo.

## Milestones

1. DONE (this zip): foundation, security layer, scanner (45 checks), fix
   engine, report UI, site page with activity/fixes/needs/scans, DB schema.
   - Verified: 53 tests pass; production build passes; live API rejects
     cross-site POSTs (403) and bad input (400); private targets refused in
     production.
   - Live end-to-end scan through the running app: verified.
2. DONE: accounts (own implementation: scrypt, hashed session tokens,
   rate-limited login), ownership checks on every page and API (404 for
   other people's sites), domain verification (DNS TXT / meta / file),
   business profile confirmation that rebuilds fixes from the stored crawl,
   setup checklist on the site page. 70 tests pass; production build passes;
   full account flow verified live (two users, cross-account access blocked,
   file verification, profile rebuild of 45 fixes, brute force -> 429).
   Not built yet: password reset email, Google login, optional AI
   copywriter behind the validators in src/lib/fixes/copy.ts.
3. NEXT: Edge layer (only for sites with verifiedAt set): Cloudflare for SaaS custom hostnames + Worker using
   HTMLRewriter to apply `fixes` rows; fail-open; preview link; visual
   pixel-diff gate; HSTS/CSP staging; per-fix toggles and rollback.
4. Statistics module: Search Console OAuth, ranking snapshots, charts.
Later: BullMQ worker for scans, Redis rate limiting, scheduled re-scans,
email alerts, PDF export.
