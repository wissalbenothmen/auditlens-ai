# Quick Start Guide — AuditLens AI

Get from `git clone` to a fully-seeded demo in **under 10 minutes**.

## Prerequisites
- Python 3.11+ (`python --version`)
- Node.js 18+ (`node --version`)
- Git

## Backend (5 min)

```bash
cd backend

# 1. Virtualenv
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS/Linux

# 2. Install
pip install -r requirements.txt

# 3. Configure .env
cp .env.example .env
# Edit .env — minimum required:
#   SECRET_KEY=$(python -c "import secrets; print(secrets.token_hex(32))")
#   OPENAI_API_KEY=sk-...      (optional for demo — workpaper service falls back to a template)
#   DATABASE_URL=sqlite+aiosqlite:///./auditlens_demo.db

# 4. Seed the demo (creates 10 engagements, 516 JEs, 172 anomaly flags,
#    30 workpapers, 20 interviews, 50 reconciliations, 60 audit-trail events)
python seed.py --reset

# 5. Run
uvicorn app.main:app --reload --port 8005
```

API docs: **http://localhost:8005/docs**

## Frontend (3 min)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

App: **http://localhost:5005**

## Log in

| Email | Password | Role |
|-------|----------|------|
| `auditor@auditlens.test` | `Auditor123!` | Senior Auditor (recommended for demo) |
| `admin@auditlens.test` | `Admin123!` | Admin |
| `partner@auditlens.test` | `Partner123!` | Partner |

## Suggested first walk

1. **Dashboard** — see the hero banner + AI Insights pulled live from your data.
2. **JE Analysis** — pick *Helix Pharmaceuticals Inc*, scroll to the **Anomaly Flags** tab. Each flag has a GPT-4.1-narrated audit explanation.
3. **Fraud Detection** — pick *Bayfront Logistics LLC* (the fraud-biased seed client) → click **Run Analysis** → Benford chart renders with **DEVIATION DETECTED** verdict (χ²≈29, p < 0.001).
4. **Workpapers** — click **WP-A-001** for any client to see the fully rendered AI-drafted PCAOB AS 2101 planning workpaper.
5. **Audit Trail** — pick any engagement → the green banner reads *"Hash chain integrity verified — 6 events validated"*. Try `/api/v1/audit-trail/{eng_id}/verify` directly to see the chain proof.

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Backend errors `SECRET_KEY must be at least 32 chars` | Generate one: `python -c "import secrets; print(secrets.token_hex(32))"`, paste into `.env`. |
| Frontend blank page | Make sure backend is running on `:8005`. Check `frontend/.env.local` has `VITE_API_TARGET=http://localhost:8005`. |
| Database errors after schema edits | `rm backend/auditlens_demo.db && python seed.py --reset` rebuilds everything. |
| Port 8005 already in use | `netstat -ano \| findstr :8005` then `taskkill /F /PID <pid>`. |
| Seed fails on Windows with Unicode error | Run with `PYTHONIOENCODING=utf-8 python seed.py --reset`. |

## Re-running tests

```bash
cd backend
pytest tests/ -v               # 87 tests, ~6 seconds
```

## Re-capturing the screenshot deck

```bash
cd backend && python seed.py --reset
# Start backend + frontend (both terminals)
python ../project-audit/take_screenshots.py    # produces 22 PNGs into project-audit/screenshots/
```
