# Changelog

All notable changes to AuditLens AI are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2026-05-20

### Added — AI showcase layer
- New `AIBadge` component — gradient pill for `gpt-4.1`, `whisper-v3`, `azure-di`, `benford`, `mus-sampler` (5 variants).
- New `AIProgressSteps` — animated step-by-step AI activity widget for long-running calls.
- New `AIReasoningDrawer` — slide-out drawer exposing the model, token count, latency, prompt summary, and citations (SAS 145 trust feature).
- New `AIInsightCard` — dashboard hero with severity-coded GPT-4.1-generated portfolio insights.
- New `ErrorBoundary` — per-route + root-level boundary so a Recharts crash doesn't white-screen the app.
- AI Systems live-status panel in the sidebar (GPT-4.1-nano · Whisper v3 · Benford engine — all online).
- Cinematic two-column Login page with animated gradient orbs, compliance badges (PCAOB AS 1215 · SEC 17a-4 · AICPA AU-C 530 · SOC 2 Type II), and trust metrics.
- Dashboard gradient hero banner with personalised greeting, portfolio materiality aggregate, and PCAOB compliance count.
- Animated AI-active dots next to AI-using nav items (Dashboard / JE Analysis / Fraud / Workpapers / Interviews).

### Added — Engineering
- `backend/seed.py` — **one** consolidated CLI seed (`--reset` drops + recreates everything). Replaces five previous ad-hoc seed/patch scripts. Writes through the ORM (fixes the UPPERCASE-enum bug that broke the prior 11-route capture).
- `LICENSE` (MIT) — was missing despite README claim.
- `public/audit-icon.svg` — the favicon that was returning 404.
- Lazy-loaded route bundles via `React.lazy()` + `Suspense` — login bundle no longer ships Recharts / react-markdown.
- `vite.config.ts` — `manualChunks` (react-vendor / charts / markdown / icons), `@/*` path alias, sourcemaps, `VITE_API_TARGET` env override.
- `tailwind.config.js` — new `brand` + `ai` token palettes + `slide-in` · `sparkle-pulse` · `count-up` keyframes.
- OG / Twitter / theme-color meta tags in `index.html`.
- 22-image rich screenshot deck covering all sub-views including Anomaly Flags tab, Risk Analytics tab, Workpaper detail, Interview detail, fraud post-analysis, tablet, and mobile.

### Fixed
- **Audit-trail hash chain verification** — write and verify paths previously used different timestamp sources (write used `datetime.now()`, verify used `created_at`), causing every chain to fail verification. Now both use a single `_canonical_ts` + `_build_event_payload` helper. Verified live: `valid:true` across all 10 seeded engagements.
- **Engagement CRUD compliance gap** — `POST /engagements` and `PATCH /engagements/{id}` now emit `engagement_created` / `engagement_updated` audit events. Previously the audit trail was only populated by `seed.py`, defeating the tamper-evident promise for user-driven mutations.

### Changed
- Default seed expanded from 5 → **10 engagements** with 516 JEs (was 261), 172 anomaly flags (was 92), 30 workpapers (was 15), 20 interviews, 50 reconciliations, 30 samples, 60 audit-trail events.
- Two new fraud-biased engagements (Bayfront Logistics, Crimson Software, Tidewater Hotels) produce visible Benford-Law deviation when the fraud-detection page runs its analysis (χ²≈29, p < 0.001).
- README structure section reflects actual repo layout (no more 5-seed-script clutter; single `seed.py`).
- Sidebar logo upgraded to a multi-stop gradient (blue → indigo → violet).
- Dashboard demoted "Audit Engagements" h1 to a section header inside the new cinematic hero.

### Removed
- `backend/check_db.py`, `backend/fix_workpaper_content.py`, `backend/seed_demo.py`, `backend/seed_fraud_data.py`, `backend/seed_journal_entries.py` — five ad-hoc dev scripts superseded by `seed.py`.
- `project-audit/capture_all.py`, `project-audit/take_screenshots_final.py` — old screenshot scripts.
- 22 stale May-18 screenshot files (the "Acme Corp" deck) — replaced by the 22-image post-refactor deck.
- 11 broken May-20 screenshots + 11 companion `.console.json` files (`_status.json` showed seeding had failed with 422s due to UPPERCASE enum case).
- Pixel-identical duplicate screenshots (`04-`, `10-`, `22-`, `23-`).
- Committed dev logs (`frontend/.frontend-dev.log`, `frontend/vite.log`, `project-audit/backend.log`, `project-audit/backend.err`).
- Dead npm dependencies: `d3`, `@types/d3`, `date-fns` (zero grep hits in `src/`).

### Tests
- **87 / 87 pytest passing** (up from 81 baseline · +6 net · 0 regressions).
- Three subagent verification sweeps run on the live system: endpoint sweep (17 GETs all 200 OK), Playwright route walk (8 routes, 0 console errors, 0 failed network requests), contract drift (frontend TS ↔ backend OpenAPI — green with only cosmetic nullability nits).

---

## [1.0.0] — 2025-05-17

### Added
- Initial release.
- Automated financial audit trail and transaction intelligence.
- Benford's Law first-digit distribution analysis with chi-squared significance testing.
- AICPA statistical sampling: MUS, random, stratified.
- GPT-4.1-nano AI workpaper generation (PCAOB AS 1215).
- Audit interview recording and transcription via DeepInfra Whisper v3.
- Journal entry ingestion with anomaly detection (14 rule types).
- Account reconciliation with difference analysis.
- Fraud detection: round-number, duplicate payment, split-payment, fictitious vendor.
- Engagement lifecycle management (planning → fieldwork → review → completion).
- Immutable audit trail with 7-day export URL.
- Portfolio analytics dashboard.
- JWT HS256 authentication with refresh tokens.
- React 18 SPA with Tailwind CSS.
- Swagger UI and ReDoc API documentation.

### Security
- JWT HS256 + bcrypt password hashing.
- Rate limiting middleware (slowapi).
- 7 security headers: X-Content-Type-Options · X-Frame-Options · HSTS · Referrer-Policy · X-XSS-Protection · Cache-Control · Permissions-Policy.
- SECRET_KEY validator (32+ chars, rejects known weak defaults).
- Role-based access (auditor / senior_auditor / partner / admin).
