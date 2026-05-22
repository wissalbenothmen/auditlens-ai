# AuditLens AI

> Runs Benford's Law chi-square + offshore money-flow + management-override detection on 54 journal entries in seconds — surfacing the high-risk picture a PCAOB AS 2315 audit grinds at for days.

<p align="center">
  <img src="docs/screenshots/01_HERO_benford_money_flow.png" alt="AuditLens fraud indicators page showing Benford's Law analysis (chi-square 29.3511, p-value 0.000275, DEVIATION DETECTED), an entity and money-flow graph with red dashed offshore edges, related-party loan annotations, 30 risk flags across 54 journal entries, and AI Systems live status panel showing GPT-4.1-nano / Whisper v3 / Benford engine online." width="720">
</p>

---

## The problem

External auditors at mid-size firms working PCAOB-graded engagements have to demonstrate the "professional skepticism" standard requires: identify fraud risk factors in journal entries, scrutinise related-party transactions, evaluate management override of controls (PCAOB AS 2401 / ASC 850). The audit-grade analytical procedures — Benford's Law, duplicate payments, offshore money flow — are well-known but rarely executed end-to-end because each one requires its own analyst.

## What this does

AuditLens ingests the year's journal-entry data, runs Benford's Law chi-square goodness-of-fit on leading-digit distribution (PCAOB AS 2315), builds an entity + money-flow graph that flags related-party offshore edges, runs management-override admission detection on management interview transcripts (Whisper Large v3 of meetings with named participants like the CFO), surfaces missing related-party disclosures, and produces an engagement-partner management letter PDF.

## Real-world scenario

> A senior auditor opens Bayfront Logistics LLC. Threshold $10,000. The system runs: **30 risk flags across 54 journal entries**, **HIGH RISK overall**. Benford's Law: **chi-square 29.3511, p-value 0.000275 → DEVIATION DETECTED**. Money-flow graph: Parent Co owns 51 % of BVI Affiliate (offshore VIE); BVI Affiliate custodies funds to a Related-Party Trust; $8.5 M offshore dividend marked critical; Founder GP controls 51 %. The auditor opens the management interview transcript — the CFO admits "I approved that entry even though policy required board approval." The system tags it as a management-override admission and the management letter PDF is ready for the engagement partner.

## Why it saves time

| Metric | Manual approach | AuditLens | Improvement |
|---|---|---|---|
| Per-engagement analytical procedures | days, per analyst | **minutes for the AI pass + targeted review** | qualitative |
| Benford evidence write-up | manual chi-square in Excel | live chi-square + p-value with DEVIATION DETECTED verdict | systematic |
| Related-party graph | by hand | offshore edges flagged automatically | qualitative |

## Key features

- **Benford's Law analyzer** with chi-square statistic + p-value + DEVIATION DETECTED verdict (PCAOB AS 2315).
- **Entity + Money-Flow Graph** with related-party offshore edge flagging.
- **Management Inquiry Analyzer** — risk-signal detector for override admissions, pressure / incentive, unusual transaction, control bypass, tone-at-the-top concerns, going-concern hints.
- **Related-party catalog cross-check** (ASC 850).
- **Composite tone-at-the-top score** (0–100, low/medium/high/critical bands).
- **Voice transcription** (Whisper Large v3) of CFO + management interviews.
- **Management letter PDF** for the engagement partner.
- **Hash-chained immutable audit trail** for every step.
- **AI Systems live status panel** in the sidebar (GPT / Whisper / Benford engine).

## How it works

The non-obvious decision was to **render the Benford evidence as a verdict, not as raw chi-square**. Most auditors are fluent in chi-square in theory but slow to apply it under deadline. AuditLens computes chi-square + p-value + critical value, then renders a one-line verdict: *DEVIATION DETECTED*. The raw numbers stay visible for the workpaper, but the auditor's decision-pulled forward to "investigate" rather than "compute first, decide later."

## Architecture

```mermaid
flowchart LR
    JE[Year Journal Entries] --> Benford[Benford Chi-Square Analyzer]
    JE --> Graph[Money-Flow Graph Builder]
    RP[(Related-Party Catalog)] --> Graph
    Interview[Management Interview Audio] -->|Whisper| Inquiry[Management Inquiry Analyzer]
    Benford --> Findings
    Graph --> Findings[(Risk Findings)]
    Inquiry --> Findings
    Findings --> Letter[Management Letter PDF]
    Findings --> Trail[Hash-Chained Audit Trail]
```

## Screenshots

### Benford's Law + offshore money-flow

<img src="docs/screenshots/01_HERO_benford_money_flow.png" alt="Fraud indicators page with Benford chi-square verdict and entity money-flow graph." width="720">

### Journal entries with anomaly flags

<img src="docs/screenshots/02_je_anomaly_flags.png" alt="Journal entries listed with per-entry anomaly flags." width="640">

### CFO interview detail

<img src="docs/screenshots/08_cfo_interview.png" alt="CFO management interview transcript with risk-signal annotations." width="640">

### Workpapers with fraud detail

<img src="docs/screenshots/04_workpapers_fraud.png" alt="Workpaper view showing fraud-detection details and supporting evidence." width="640">

### Journal entries risk analytics

<img src="docs/screenshots/05_je_risk_analytics.png" alt="Risk analytics chart across all journal entries." width="640">

### Sampling

<img src="docs/screenshots/10_sampling.png" alt="Audit sampling configuration screen." width="640">

### Audit trail

<img src="docs/screenshots/12_audit_trail.png" alt="Hash-chained immutable audit trail entries." width="640">

### Reconciliation

<img src="docs/screenshots/09_reconciliation.png" alt="Reconciliation view across multiple sub-ledgers." width="640">

### Dashboard

<img src="docs/screenshots/06_dashboard.png" alt="Engagement dashboard overview." width="640">

## Stack

- **Backend:** `fastapi`, `sqlalchemy` + PostgreSQL, `openai` SDK against DeepInfra (Whisper) and OpenAI (management-letter writer), `numpy` + `scipy` for Benford chi-square, `networkx` for the entity graph, `reportlab` for the management letter PDF.
- **Frontend:** `react` + `vite` + `react-router-dom`, `@tanstack/react-query`, `recharts`, `react-flow` for the money-flow graph.
- **Infra:** Docker Compose (api, worker, postgres, redis, frontend).

## Quick start

```bash
git clone https://github.com/wissalbenothmen/auditlens-ai.git
cd auditlens-ai
cp .env.example .env   # DEEPINFRA_API_KEY, OPENAI_API_KEY, JWT_SECRET
docker compose up -d
# API: http://localhost:8005/docs — UI: http://localhost:5005
```

## Limitations

- **US GAAP / PCAOB-focused.** IFRS-specific tests and ISA-level disclosures need their own modules.
- **Manual related-party catalog input.** Auto-discovery from SEC EDGAR is on the roadmap.
- **English management interviews only.** Bilingual support is a roadmap item.
- **Benford is one analytical procedure of many.** Duplicate payments, ghost employees, etc. need their own detectors (some implemented, some planned).

## Roadmap

- [ ] IFRS + ISA disclosure modules.
- [ ] SEC EDGAR auto-import of related-party records.
- [ ] Bilingual management-interview support.
- [ ] Ghost-employee detector across HR ↔ payroll ↔ GL.
- [x] Benford's Law chi-square analyzer.
- [x] Entity + money-flow graph with offshore edges.
- [x] Management Inquiry Analyzer (PCAOB AS 2401 + ASC 850).
- [x] Composite tone-at-the-top score.

## What I learned

- **Verdict-first presentation of Benford** ("DEVIATION DETECTED") changed the way auditors used the analytic — from "should I run this?" to "this requires investigation."
- **The money-flow graph is a credibility multiplier** — auditors can argue with a number, but they can't argue with a labelled red dashed edge from Parent Co to a BVI Affiliate.

## License

Released under the [MIT License](LICENSE).

## Acknowledgements

Built with [FastAPI](https://fastapi.tiangolo.com/), [SQLAlchemy](https://www.sqlalchemy.org/), [React](https://react.dev/), [NumPy](https://numpy.org/), [SciPy](https://scipy.org/), [NetworkX](https://networkx.org/), [Whisper](https://github.com/openai/whisper) via [DeepInfra](https://deepinfra.com/), and [ReportLab](https://www.reportlab.com/).
