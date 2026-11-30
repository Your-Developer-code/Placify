# Placify — Campus Placement Management Platform

Placify is an institutional campus placement platform built with React, Vite, Express, TypeScript, and PostgreSQL (via Drizzle ORM), designed for university Training & Placement cells, 3rd/4th-year engineering students, and partner recruiters.

> **Important Security & Data Notice**: All seeded accounts and student records created by `npm run db:seed` (and automatic startup initialization) are **100% synthetic data** (`@demo.placify.local`) for local development and evaluation—no real student PII or personal academic records are included in this repository.

---

## Current Capabilities (`CURRENT`)

- **Local & PostgreSQL Persistence**: Runs locally on `http://localhost:3000` using embedded PGlite (`.placify-data/pg`) when `DATABASE_URL` / Cloud SQL variables are unset, or connects to PostgreSQL / Docker Compose.
- **USN Student Mapping & Login Directory**: Supports synthetic University Seat Number parsing (`src/lib/usn.ts`), `@demo.placify.local` persona login, and an 8-role Quick-Login Directory on `/login` (`src/pages/AuthPages.tsx`).
- **Role Workspaces**: Separate views and endpoints for **Student**, **Recruiter**, **Placement Staff** (Campus Placement Officer and Department Coordinator), and **Admin**.
- **Student Milestone Roadmap (`CURRENT` R1 + R2)**: Computes deterministic skill/drive gaps, enforces the `<= 12` active milestone and `hours_per_week` deadline cap, optionally refines milestone plans via zero-PII `@google/genai` with strict JSON schema validation + automatic rule fallback, tags external non-allowlisted resource/proof links as `unverified`, and provides a diff-then-accept replanning workflow on `/roadmap` (`src/pages/RoadmapPage.tsx`, `/api/roadmap*`).
- **Academic Verification Ledger**: Supports ERP/CSV ledger discrepancy detection, mass discrepancy notification previews, project/achievement verification queues, and drive HR roster signoff exports.
- **Placement Policy Engine**: Evaluates Standard, Dream, and Super-Dream compensation tiers, active application caps, upgrade multipliers, and per-student waivers (`src/server/services/policy-engine.ts`).
- **Drives, Applications, Interviews & Offers**: Supports drive publishing with CTC breakdowns and deterministic 5-rule eligibility checks, application submission/withdrawal, interview scheduling/scorecards, offer issuance/response, and a printable verified resume route (`/profile/print`).
- **Server-Side Gemini Features (Optional)**: Placement Guidance Bot (`@google/genai`), OCR assist, and optional Roadmap synthesis when `GEMINI_API_KEY` is configured server-side.
- **Audit Trail & Privacy Endpoints**: Records administrative and placement mutations in `audit_logs` and enforces default-`false` DPDP consents (including `aiProcessingOptIn`), PII-stripped AI calls, JSON data export, and full deletion anonymization.

> See [`docs/README.md`](docs/README.md), [`docs/work/GAPS.md`](docs/work/GAPS.md), and [`docs/work/BOARD.md`](docs/work/BOARD.md) for the complete documentation index, resolved security/workflow items, and remaining infrastructure backlog.

---

## Local Quickstart

### Prerequisites
- Node.js 20+
- Optional: PostgreSQL 15+ or Docker Compose

### Option A: Zero-Config Local Database (Embedded PGlite)

```bash
npm install
npm run setup:local
npm run db:seed
npm run dev
```

Open `http://localhost:3000`. Embedded PostgreSQL files are stored in `.placify-data/pg`, and startup automatically ensures the synthetic KLE Tech ground-truth cohort is seeded if empty.

### Option B: External PostgreSQL or Docker Compose

```bash
docker compose up -d
# Or set DATABASE_URL="postgresql://placify_app:<password>@localhost:5432/placify" in .env
npm run setup:local
npm run db:seed
npm run dev
```

Run `npm run doctor` to verify Node version, `.env` variables, database connectivity, `SESSION_SECRET`, and optional Gemini configuration.

For an autonomous step-by-step integration runbook (ready for extracted `.zip` archives), tech stack summary, and ASCII + Mermaid architecture/workflow diagrams, see [`docs/guides/LOCAL_INTEGRATION.md`](docs/guides/LOCAL_INTEGRATION.md).

---

## Seeded Campus Accounts (`@demo.placify.local`)

All pre-seeded user accounts represent fictional campus personas on `@demo.placify.local` (`src/db/placify-ground-truth.ts`) and are exposed in the **Directory Accounts (Click to Prefill Login Form)** grid on `/login` (`src/pages/AuthPages.tsx`). See [`docs/guides/DEMO.md`](docs/guides/DEMO.md) for the complete role directory and synthetic dataset details.

---

## Available Scripts

- `npm run setup:local` — Initialize `.env` with a local `SESSION_SECRET` and verify prerequisites
- `npm run doctor` — Check environment, database mode, and optional Gemini/Firebase readiness
- `npm run db:seed` — Populate synthetic KLE Tech development cohort data (`src/db/placify-ground-truth.ts`)
- `npm run dev` — Run Express API + Vite dev middleware on port `3000`
- `npm run build` — Build frontend bundle into `dist/`
- `npm run start` — Serve compiled production app via Express on port `3000`
- `npm run typecheck` — Run strict TypeScript checking (`tsc --noEmit`)
- `npm run lint` — Run typechecking / codebase lint validation
- `npm run test` — Execute Vitest unit, UI, and API integration suites
- `npm run test:coverage` — Generate V8 coverage report
- `node scripts/work.mjs list|next|guard` — Inspect or validate the phased task board

---

## Documentation Index

Full master index: [`docs/README.md`](docs/README.md)

- **Architecture (`docs/architecture/`)**: [Product Vision](docs/architecture/PRODUCT.md) · [Domain Workflows](docs/architecture/WORKFLOWS.md) · [Data Architecture](docs/architecture/DATA.md) · [Realtime SSE](docs/architecture/REALTIME.md) · [OpenAPI 3.1](docs/architecture/openapi.yaml)
- **Security (`docs/security/`)**: [Permissions Matrix](docs/security/PERMISSIONS.md) · [Privacy & DPDP](docs/security/PRIVACY.md) · [Engineering & AI Rules](docs/security/AI_RULES.md)
- **Guides (`docs/guides/`)**: [Local Integration & Diagrams](docs/guides/LOCAL_INTEGRATION.md) · [Seeded Accounts & Login](docs/guides/DEMO.md) · [Deployment](docs/guides/DEPLOYMENT.md) · [Feedback & Appeals](docs/guides/FEEDBACK.md)
- **Features & Planning**: [Milestone Roadmap](docs/features/ROADMAP.md) · [Architecture ADRs](docs/adr/) · [Known Gaps](docs/work/GAPS.md) · [Task Board](docs/work/BOARD.md) · [Task CLI Guide](docs/work/TASK_WORKFLOW.md)
