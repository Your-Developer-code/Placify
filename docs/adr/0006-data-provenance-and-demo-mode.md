# ADR 0006: Data Provenance Separation & Synthetic Quick-Login Directory

## Status
Accepted (`CURRENT` Unified Seeding & Fictional Directory; `PLANNED` `data_origin` Provenance, `db:reset-demo` & AI Rate Caps)

## Context
- **CURRENT (`src/db/placify-ground-truth.ts`, `src/db/kletech-enrichment.ts`, `src/db/seed.ts`, `src/pages/AuthPages.tsx`)**:
  - Zero real individual student data exists in the repository; all student rows are synthetic (`SYN27*`) while `historical_hires` contains institutional aggregate benchmarks.
  - Only 4 core tables (`companies`, `drives`, `interview_experiences`, `company_outreach`) track `isSyntheticEstimate`; core student/application/offer/roadmap/analytics tables do not yet carry unified `data_origin` columns.
  - Startup, auth routes, and `/api/platform/public` invoke unified idempotent seeding (`ensureSeededDatabase()`), and `/login` always renders the 8-role fictional `@demo.placify.local` Quick-Login Directory (`DEMO_MODE` gating was intentionally removed to keep local/preview evaluation frictionless).

## Decision
1. **Explicit Provenance Model (`data_origin` — `PLANNED`)**:
   - Introduce `data_origin` enum (`'real_aggregate' | 'synthetic' | 'user_entered'`) across domain tables (including `roadmaps*`) and API responses.
   - Keep `real_aggregate` statistics in separate tables/views from `synthetic` cohort records; analytics responses must never silently blend synthetic rows into official placement counts without explicit `Synthetic Estimate` labels.
2. **Seeded Quick-Login Directory & Sandbox Safeguards**:
   - Keep the always-visible 8-role fictional `@demo.placify.local` Quick-Login Directory on `/login` (`src/pages/AuthPages.tsx`) backed by `ensureSeededDatabase()`.
   - (`CURRENT`): 100% fictional staff/student personas (`0` real institutional employee names) on `@demo.placify.local`.
   - (`PLANNED`): Add `db:reset-demo` snapshot restore command, render explicit `"Synthetic Student Data"` provenance notice on synthetic cohort views, and enforce strict per-session/per-IP/daily AI rate and token/cost caps (`AI_DAILY_CALL_CAP`) on Gemini endpoints.

## Consequences
- Preserves instant multi-role access on `/login` without extra mode switches or missing-directory regressions.
- Prevents real faculty/student PII leakage while laying a clear path for `data_origin` analytics transparency and reset/rate-cap safeguards.
