# Architecture — AuditLens AI

## Overview

AuditLens AI is a PCAOB-grade automated audit trail and transaction-intelligence platform. Auditors work through engagements with five AI-assisted capabilities:

1. **Anomaly scoring** of every journal entry (GPT-4.1 narrative per flag)
2. **Benford's-Law chi-square** fraud detection with duplicate / split-payment analysis
3. **AICPA statistical sampling** (MUS / random / stratified) at 95% confidence
4. **AI-drafted workpapers** under PCAOB AS 1215 / 2101 / 2315 — SHA-256 stamped and RSA-signable
5. **Voice management interviews** via Whisper v3 transcription + GPT-4.1 summary + AS 2401 inquiry audit

Every state-changing action is written to an immutable SHA-256 hash-chained audit trail with a `/verify` endpoint that proves chain integrity.

## System Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                          Browser (port 5005)                    │
│  React 18 + TypeScript + Vite + Tailwind                        │
│  • Lazy-loaded routes + ErrorBoundary + Suspense                │
│  • AI showcase: AIBadge · AIProgressSteps · AIReasoningDrawer   │
│                  · AIInsightCard · animated AI Systems panel    │
└────────────────────────────┬────────────────────────────────────┘
                             │ HTTP /api/v1/* (JWT HS256)
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    FastAPI backend (port 8005)                  │
│  • 7 security headers (HSTS · CSP · X-Frame-Options · …)        │
│  • slowapi rate limiting · request-id middleware · structured   │
│    logging · global exception handler                           │
│  ┌────────────────────────┐  ┌──────────────────────────────┐   │
│  │ Auth router            │  │ 8 domain routers             │   │
│  │ • JWT issuance         │  │ engagements · journal_entries│   │
│  │ • RBAC ladder          │  │ sampling · workpapers ·      │   │
│  │   (auditor → admin)    │  │ interviews · reconciliation ·│   │
│  └────────────────────────┘  │ fraud · audit_trail          │   │
│                              └──────────────────────────────┘   │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │ Service layer (pure-ish business logic)                    │ │
│  │ • audit_trail.log_event() · verify_hash_chain()            │ │
│  │ • workpaper.generate_workpaper_content() [GPT-4.1]         │ │
│  │ • fraud_detection.benford_analysis() [scipy.chisquare]     │ │
│  │ • ingestion.parse_csv_or_excel() · build_journal_entries() │ │
│  │ • anomaly_detection.analyze_journal_entry() [14 rules]     │ │
│  └────────────────────────────────────────────────────────────┘ │
└────┬─────────────────┬───────────────────┬──────────────────────┘
     │                 │                   │
┌────▼─────────┐  ┌────▼──────────┐  ┌─────▼──────────────────┐
│ SQLAlchemy   │  │ Redis +       │  │ External AI            │
│ async engine │  │ Celery worker │  │ • OpenAI GPT-4.1-nano  │
│ • SQLite dev │  │ (bulk JE      │  │ • DeepInfra Whisper v3 │
│ • Postgres   │  │  ingestion    │  │                        │
│   prod-ready │  │  via task     │  └────────────────────────┘
│              │  │  ingest_je_   │
│ 11 models    │  │  file)        │
└──────────────┘  └───────────────┘
```

## Backend Modules (`backend/app/`)

| Module | Responsibility |
|--------|---------------|
| `main.py` | FastAPI app, lifespan, CORS, slowapi rate limiting, 7 security headers, request-id, global exception handler |
| `config.py` | Pydantic Settings — SECRET_KEY validator (32+ chars, rejects known weak defaults), all env-driven |
| `database.py` | Async SQLAlchemy engine, pool config, session factory, `init_db()` lifespan hook |
| `dependencies.py` | OAuth2PasswordBearer + JWT decode + RBAC (`require_auditor` / `_senior_auditor` / `_partner` / `_admin`) |
| `models/` | 11 SQLAlchemy 2.0 mapped models — see [Data Model](#data-model) |
| `routers/auth.py` | `/auth/token` · `/auth/register` · `/auth/me` |
| `routers/engagements.py` | Engagement CRUD + audit-trail emission on create/update |
| `routers/journal_entries.py` | JE upload (CSV/Excel) · list · anomaly flags · resolve |
| `routers/sampling.py` | AICPA samples — MUS / random / stratified / haphazard |
| `routers/workpapers.py` | AI workpaper generation · SHA-256 stamp · status workflow · sign |
| `routers/interviews.py` | Whisper upload + transcribe · GPT summary · management-inquiry audit · letter PDF |
| `routers/reconciliation.py` | GL / subledger / bank variance tracking · AI narrative |
| `routers/fraud.py` | Benford chi-square · duplicate-payment · split-payment · risk indicators · vendor screening |
| `routers/audit_trail.py` | List · `/verify` (hash chain integrity) · `/export` (SEC text format) |
| `services/audit_trail.py` | Hash chain write + verify using a single canonical-timestamp + payload helper |
| `services/workpaper.py` | GPT-4.1 prompting · PCAOB-standards-context · template fallback · SHA-256 |
| `services/fraud_detection.py` | Benford, duplicate, split, fictitious-vendor detection |
| `services/ingestion.py` | CSV/Excel parsing · DataFrame validation · JE row building |
| `services/anomaly_detection.py` | 14 anomaly rules · GPT narrative on detect |
| `workers/celery_app.py` + `workers/ingestion_tasks.py` | Bulk JE ingestion task (retryable) |

## Frontend Structure (`frontend/src/`)

| Path | Responsibility |
|------|---------------|
| `App.tsx` | `BrowserRouter` + lazy-loaded protected routes + root `ErrorBoundary` + `NotFoundPage` |
| `components/Layout.tsx` | Sidebar (gradient logo · AI-dot indicators · AI Systems status panel · user + logout) |
| `components/ui/AIBadge.tsx` | Gradient pill for 5 AI model variants |
| `components/ui/AIProgressSteps.tsx` | Step-by-step AI activity widget |
| `components/ui/AIReasoningDrawer.tsx` | Slide-out with model / tokens / latency / prompt / citations |
| `components/ui/AIInsightCard.tsx` | Severity-coded AI insights with CTAs |
| `components/ui/ErrorBoundary.tsx` | Catches Recharts / render crashes per route |
| `pages/LoginPage.tsx` | Cinematic two-column login |
| `pages/DashboardPage.tsx` | Hero banner + KPIs + AI Insights + charts + engagement table |
| `pages/JournalEntriesPage.tsx` | 3 tabs (All / Anomaly Flags / Risk Analytics) |
| `pages/SamplingPage.tsx` | MUS / Random / Stratified sample cards |
| `pages/WorkpapersPage.tsx` | Master-detail with markdown-rendered workpaper view |
| `pages/FraudPage.tsx` | Benford chart · entity & money-flow graph · duplicate / split panels |
| `pages/InterviewsPage.tsx` | Transcript · AI summary · follow-ups · mgmt-inquiry audit · letter PDF |
| `pages/ReconciliationPage.tsx` | Chart + table with variance + status badges |
| `pages/AuditTrailPage.tsx` | Hash-chain banner · events table · export · filters |
| `services/api.ts` | Axios client + JWT interceptor + 401 redirect |
| `hooks/useAuth.ts` | Login / logout / me state |
| `types/index.ts` | Shared TS interfaces — aligned with backend OpenAPI |

## Data Model

11 SQLAlchemy models, all UUID-primary-keyed. Tenancy is via `engagement_id` FK on every domain table.

| Table | Key columns / notes |
|-------|---------------------|
| `users` | email · hashed_password (bcrypt) · role enum (auditor / senior_auditor / partner / admin) · firm_name |
| `engagements` | client_name · industry · fiscal_year_end · status enum (planning / fieldwork / review / completed / archived) · materiality / performance materiality · pcaob_compliant · lead_auditor_id FK |
| `journal_entries` | engagement_id FK CASCADE · je_number · posting_date · period · account_code · amounts · prepared_by · approved_by · anomaly_score · 5 boolean rule flags (weekend / late / after-hours / reversing / es_indexed) |
| `anomaly_flags` | journal_entry_id FK CASCADE · engagement_id FK · anomaly_type enum (13 types) · risk_level (high/medium/low) · score 0-100 · gpt_narrative · resolved flag |
| `audit_samples` | engagement_id FK · method enum (mus/random/stratified/haphazard) · confidence · population_size + value · sample_size · sampled_je_ids (JSON list) · workpaper_ref |
| `workpapers` | engagement_id FK · reference (WP-A-001 …) · type enum (10 values) · pcaob_standard · content · gpt_narrative · status enum (draft/prepared/reviewed/approved/signed) · sha256_hash · digital_signature · signed_at |
| `interviews` | engagement_id FK · interviewee_name + title · transcript · gpt_summary · follow_up_items (JSON) · status enum |
| `reconciliation_items` | engagement_id FK · account_code · period · gl_balance · subledger_balance · bank_balance · variance · status enum · is_material · gpt_narrative |
| `audit_trail_events` | engagement_id + user_id FKs · action · resource_type + id · sha256_hash · previous_hash · detail (JSON) · timestamp |
| `control_tests` | engagement_id FK · deficiency_type enum (relevant to internal-controls workpapers) |
| `related_parties` | engagement_id FK · name · relationship · risk |

## Hash Chain — How Integrity Verifies

`services/audit_trail.py` is the load-bearing compliance module. Every audit event is built from a **canonical payload** (action · resource · user · engagement · detail · canonical-UTC-timestamp), hashed together with the previous event's hash:

```python
sha256 = SHA256( previous_hash + ":" + json.dumps(payload, sort_keys=True) )
```

The `_canonical_ts(dt)` helper forces a single string format regardless of DB backend (SQLite drops tz info; Postgres preserves it), so the chain verifies identically across both. `verify_hash_chain(events)` walks the events in `created_at` order, rebuilds each expected hash from the same payload + previous-hash, and reports the first mismatch index.

Verified live across all 10 seeded engagements: every chain returns `{"valid": true, "broken_at": null, "total_events": 6}`.

## Authentication Flow

1. `POST /api/v1/auth/token` (form-encoded `username` + `password`) → bcrypt verify → JWT HS256 (30-min TTL).
2. All subsequent requests carry `Authorization: Bearer <token>`.
3. Frontend stores the token in `localStorage` (roadmap: move to httpOnly cookie).
4. On 401, frontend redirects to `/login` (full reload, no silent refresh yet).

## Fraud-Detection Pipeline (UC-11)

1. Auditor uploads CSVs / Excels via `POST /api/v1/journal-entries/upload/{engagement_id}`.
2. `services/ingestion.parse_csv_or_excel` → DataFrame validation → `build_journal_entries`.
3. `services/anomaly_detection.analyze_journal_entry` flags each row across 14 rules.
4. `services/fraud_detection.benford_analysis` computes χ² against expected first-digit distribution (significance threshold 0.05).
5. `detect_duplicate_payments` and `detect_split_payments` surface vendor-anomaly groups.
6. Results render in the frontend `/fraud` page with the Benford chart, money-flow graph, and risk panels.
7. Auditor triggers `services/workpaper.generate_workpaper_content` for a fraud-risk workpaper draft (AS 2315), SHA-256-stamped on write.

## AI Workpaper Generation (UC-08)

1. Auditor opens `/workpapers` and clicks **New Workpaper**.
2. Frontend `POST /api/v1/workpapers` with `engagement_id`, `workpaper_type`, `pcaob_standard`, `context_data`, `use_gpt: true`.
3. `services/workpaper.generate_workpaper_content` builds a PCAOB-standards-aware prompt and calls OpenAI GPT-4.1-nano (60s timeout). On any failure, falls back to a structured static template.
4. Content is SHA-256-stamped (`compute_sha256`). Workpaper persisted with `gpt_narrative` (AI metadata) and `metadata_` JSON containing `tokens_used`, `model`, `latency_ms`.
5. Reviewer changes `status` to `reviewed` / `approved`; partner sets `signed_at` + `digital_signature` (currently RSA-mock — real RSA signing is on the roadmap).

## Roadmap Items (Honest Implementation Status)

These are mentioned elsewhere in this doc as "the AuditLens stack" but **are not yet wired**:

- **Real Alembic migrations** — currently `Base.metadata.create_all` on lifespan startup. Works for SQLite + Postgres on greenfield, but fails on schema-altering deploys.
- **Real RSA workpaper signing** — `digital_signature` column stores an `RSA-MOCK::<hex>` placeholder. Real PKCS#7 detached signatures with a Vault-held key are on the roadmap.
- **Elasticsearch ingestion** — `JournalEntry.es_indexed` column and ES env vars exist but no router writes to ES today. Postgres `tsvector` may ship instead.
- **Azure Document Intelligence** — config keys exist but no service imports the `azure` SDK. Either ship or remove.
- **DB triggers** to reject UPDATE/DELETE on `audit_trail_events` table.
- **Mobile sidebar drawer** — the Layout sidebar is `w-64 flex-shrink-0` at all breakpoints.
- **httpOnly-cookie auth** — currently JWT in `localStorage`.
