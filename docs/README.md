# Placify Documentation Index

All architectural specifications, security policies, operational guides, feature specs, decision records, and phased task boards are organized below by topic.

> **Synthetic Data Safety**: Every seeded persona (`@demo.placify.local`) and student dossier in development/preview seeds is 100% synthetic. Only published KLE Technological University Hubballi annual statistics and partner company names represent institutional ground-truth aggregates.

---

## Architecture & Contracts (`docs/architecture/`)

| Document | Scope |
| :--- | :--- |
| [Product Vision & Gatekeeper Model](architecture/PRODUCT.md) | Role separation across Students, Recruiters, Department Coordinators, Campus Placement Officers, and Admins. |
| [Domain Workflows & State Machines](architecture/WORKFLOWS.md) | Shipped `ALLOWED_APPLICATION_TRANSITIONS`, bounded interview reschedules/cutoffs, offer validity & extension rules. |
| [Data Architecture & Provenance](architecture/DATA.md) | All 42 Drizzle tables (34 core + 8 roadmap), verification ledger sync, and planned provenance isolation views. |
| [Realtime SSE Specification](architecture/REALTIME.md) | Current live drive SSE broadcast and planned per-user replay architecture. |
| [OpenAPI 3.1 Specification](architecture/openapi.yaml) | Complete REST API endpoint, payload, permission, and status code reference. |

---

## Security, Privacy & Engineering (`docs/security/`)

| Document | Scope |
| :--- | :--- |
| [Permissions & RBAC Matrix](security/PERMISSIONS.md) | Route-level `ROLE_PERMISSIONS`, coordinator gatekeeper blocks, and resource ownership checks. |
| [Privacy, DPDP Consent & AI Governance](security/PRIVACY.md) | Default-`false` DPDP opt-ins (`aiProcessingOptIn`, `employerSharingOptIn`), PII stripping, and deletion anonymization. |
| [Engineering & AI Rules](security/AI_RULES.md) | Guardrails for schema migrations, provenance tagging, testing, and AI safety boundaries. |

---

## Operational Guides (`docs/guides/`)

| Document | Scope |
| :--- | :--- |
| [Local Integration, Architecture & Workflow Guide](guides/LOCAL_INTEGRATION.md) | Tool-agnostic zip-to-local setup runbook, one-sentence tech stack summary, and ASCII + Mermaid architecture & workflow diagrams. |
| [Seeded Accounts & Quick-Login Guide](guides/DEMO.md) | All `@demo.placify.local` quick-login personas, USNs, passwords, and seeding flows. |
| [Deployment Guide](guides/DEPLOYMENT.md) | Local PGlite mode, external PostgreSQL / Docker Compose, environment variables, and Cloud Run notes. |
| [Structured Interview Feedback & Appeals](guides/FEEDBACK.md) | Scorecard isolation (`scorecard: null` for students), released prep tags, and Campus Officer appeal resolution. |

---

## Feature Specifications (`docs/features/`)

| Document | Scope |
| :--- | :--- |
| [Student & Officer Milestone Roadmap](features/ROADMAP.md) | Deterministic gap engine, YouTube grounding, proof verification queue, promoted skills, and cohort readiness. |

---

## Planning, Audit & Task Tracking (`docs/work/` & `docs/adr/`)

| Document | Scope |
| :--- | :--- |
| [Known Gaps & Remediation Ledger](work/GAPS.md) | Detailed breakdown of resolved Wave 1–3 hardening items and remaining deferred infrastructure tasks. |
| [Phased Engineering Board](work/BOARD.md) | Active deliverable tracker (`DONE` vs remaining `TODO` cards). |
| [Task CLI Workflow Guide](work/TASK_WORKFLOW.md) | Usage instructions for `scripts/work.mjs` and dependency guard checks. |
| [Architecture Decision Records](adr/) | Numbered ADRs (`0001` through `0007`) documenting major architectural decisions. |
