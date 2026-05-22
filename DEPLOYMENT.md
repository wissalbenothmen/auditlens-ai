# Deployment Guide — AuditLens AI

## Local — Docker Compose (Recommended for evaluation)

### Prerequisites
- Docker 24+
- Docker Compose v2

### Steps

```bash
cp backend/.env.example backend/.env
# Generate a strong SECRET_KEY (32+ hex chars):
#   python -c "import secrets; print('SECRET_KEY=' + secrets.token_hex(32))"
# and paste into backend/.env

docker compose up --build -d
docker compose exec backend python seed.py --reset    # 10 engagements + 516 JEs
```

App: http://localhost:5005 · API: http://localhost:8005/docs

The shipped `docker-compose.yml` includes `backend`, `celery_worker`, `redis`, and `frontend`. **Postgres and Elasticsearch are not included** in the compose file — the default SQLite database is fine for local evaluation. For production, see below.

## Production — Native (Postgres + Nginx)

### Backend

```bash
cd backend
pip install -r requirements.txt
export ENVIRONMENT=production
export SECRET_KEY="<64-hex-char-secret>"
export DATABASE_URL="postgresql+asyncpg://user:pass@host:5432/auditlens_ai"
export ALLOWED_ORIGINS="https://audit.yourdomain.com"
export OPENAI_API_KEY="sk-..."
export REDIS_URL="redis://redis-host:6379/0"
gunicorn app.main:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8005
```

In production:
- `/docs` and `/redoc` are **disabled** automatically when `ENVIRONMENT=production` (see `app/main.py`).
- `Base.metadata.create_all` runs on startup. **This is fine on greenfield deploys but unsafe for schema-altering migrations** — real Alembic migrations are on the roadmap. For now, schema changes require manual `ALTER TABLE` + careful coordination.

### Frontend

```bash
cd frontend
npm install
npm run build         # outputs dist/
# Serve dist/ with nginx (or any static host) behind the same domain as the API
```

Reverse-proxy `/api/*` to the FastAPI backend; everything else hits `dist/`.

### Celery worker

```bash
celery -A app.workers.celery_app worker --loglevel=info -c 4
```

Only required if you use bulk JE ingestion via the async task path. The sync upload endpoint works without Celery.

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SECRET_KEY` | Yes | JWT signing key — **64+ random hex chars**. Backend refuses to start if shorter than 32 or matches a known weak default. |
| `DATABASE_URL` | Yes | `sqlite+aiosqlite:///./auditlens.db` (dev) or `postgresql+asyncpg://…` (prod). |
| `ALLOWED_ORIGINS` | Yes | CORS allow-list, comma-separated. Set to exactly your frontend's origin. |
| `OPENAI_API_KEY` | If AI features enabled | Workpaper generation + variance commentary. Service falls back to a static template when missing. |
| `DEEPINFRA_API_KEY` | If interview transcription enabled | Whisper v3 endpoint. |
| `AZURE_DI_ENDPOINT` + `AZURE_DI_KEY` | If OCR enabled | Reserved — no router currently imports the Azure SDK. |
| `REDIS_URL` | If using Celery | Broker / result backend. |
| `RATE_LIMIT_PER_MINUTE` | No | slowapi default-limit window (default 60). |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | JWT TTL (default 30). |
| `REFRESH_TOKEN_EXPIRE_DAYS` | No | Refresh token TTL (default 7). |
| `ANOMALY_HIGH_RISK_THRESHOLD` / `_MEDIUM_RISK_THRESHOLD` | No | Anomaly-score banding cutoffs (default 70 / 40). |
| `BENFORD_SIGNIFICANCE_LEVEL` | No | Chi-square p-value threshold (default 0.05). |
| `SIGNING_KEY_PATH` | If real RSA signing wired | Path to RSA private key. Currently the service stamps with `RSA-MOCK::<hex>`. |

## Security Checklist (before any non-demo deploy)

- [ ] Rotate every demo password (`admin@auditlens.test` / `auditor@auditlens.test` etc.) or delete those users.
- [ ] Set `SECRET_KEY` to 64+ random hex chars. **Never reuse across environments.**
- [ ] Set `ALLOWED_ORIGINS` to exactly your frontend origin (no wildcards).
- [ ] Never commit `.env` (it's gitignored, but `cp` once and verify).
- [ ] Enable HTTPS — the HSTS header preloads `includeSubDomains; max-age=2 years`, so http→https redirects must work before going live.
- [ ] Rotate `OPENAI_API_KEY` and `DEEPINFRA_API_KEY` before launch; use per-environment keys.
- [ ] Verify hash-chain integrity in production after migrating data: `GET /api/v1/audit-trail/{engagement_id}/verify` should return `{"valid": true}`.
- [ ] Snapshot Postgres before any schema change (no Alembic safety net yet).

## Backups (production)

Until Alembic + DB-trigger immutability ship, backups are the only line of defence for audit-trail integrity:

- **Postgres**: nightly `pg_dump` to encrypted S3, retained 7 years (PCAOB).
- **`audit_trail_events` table**: cross-region replicate; treat as append-only in the app layer (no UPDATE/DELETE routes).
- **Workpapers**: the `sha256_hash` column lets you verify content hasn't changed; replay verification quarterly.

## Observability — Recommended (not yet wired)

- **Sentry** for backend exceptions and frontend errors. The `ErrorBoundary` is already wired to log to `console.error` — swap for `Sentry.captureException` when ready.
- **OpenTelemetry** for FastAPI → Postgres → OpenAI traces.
- **Prometheus** scraping `/health` and per-router latency.

## Health Check

```bash
curl https://audit.yourdomain.com/health
# {"status":"healthy","service":"AuditLens AI","version":"1.0.0"}
```

## Re-seeding (staging only)

```bash
docker compose exec backend python seed.py --reset     # destroys + recreates all data
```

Never run `--reset` on production. Use `seed.py` (no flag) to top-up missing demo users only.
