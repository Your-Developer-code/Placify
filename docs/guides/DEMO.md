# Placify Seeded Campus Accounts & Login Directory Guide

> **Tagging Convention**: Every statement is tagged **`CURRENT (<path>:<line>)`** or **`PLANNED`**.

---

## 1. Synthetic Cohort Safety Rule (`CURRENT`)

> **CRITICAL**: Every seeded account and individual student record in Placify (`src/db/placify-ground-truth.ts`, `src/db/kletech-enrichment.ts`) is **100% synthetic** on `@demo.placify.local` — never real student PII, personal transcripts, or real faculty credentials. Only published institutional annual aggregates and partner company names carry `real_aggregate` / `public_data` provenance.

---

## 2. Current Implementation (`CURRENT`)

- **Unified Database Seeding (`server.ts`, `src/db/seed.ts`, `src/server/routes/api.ts`, `src/server/middleware/auth.ts`)**:
  - `ensureSeededDatabase()` idempotently initializes all PostgreSQL tables (`ensureDatabaseSchemaReady()`) and populates the deterministic KLE Tech ground-truth dataset if `GROUND_TRUTH_MARKER_UID` (`placify-gt-admin-demo`) is not present.
  - Invoked automatically at server boot (`server.ts`), CLI seeding (`npm run db:seed`), `/api/platform/public`, `/api/auth/login`, `/api/auth/register`, and authenticated session middleware (`auth.ts`).
- **Always-Visible Quick-Login Directory (`src/pages/AuthPages.tsx`)**:
  - `/login` renders the **Directory Accounts (Click to Prefill Login Form)** two-column grid directly beneath the USN/email + password login form (`CAMPUS_ACCOUNT_PRESETS`).
  - Clicking any of the 8 role tiles populates the login form inputs cleanly so reviewers can switch across Student, Recruiter, Placement Officer, Department Coordinator, and Admin workflows in one click.
- **Remaining Unimplemented Items (`PLANNED`)**:
  - Persistent `"Synthetic Student Data"` provenance notice across authenticated views (`PH4-006`).
  - Automated `db:reset-demo` schedule (`PH4-005`).
  - Per-session/per-IP/daily Gemini rate & token cost caps (`PH4-005`).

---

## 3. Fictional Seeded Accounts (`CURRENT` — `@demo.placify.local`)

**Rule**: Every individual persona—Admin, Placement Officer, Faculty Coordinator, Recruiter, and Student—is **100% fictional** on `@demo.placify.local`. Real faculty, staff, or student names never appear in seeded accounts or `/login`.

| Directory Slot / Role | Role Key | Fictional Display Name | Email / Identifier (`@demo.placify.local`) | Seeded Password | Scope & Purpose (`CURRENT`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `Student · SYN27CSE001 (CSE)` | `student` | **Aarav Deshmukh** *(fictional)* | `aarav.deshmukh@demo.placify.local` (`SYN27CSE001`) | `Student@2027` | 4th-year CSE student, verified — demonstrates applying, rounds, roadmap milestones, and offers. |
| `Recruiter · Infosys` | `recruiter` | **Neha Sharma** *(fictional)* | `neha.sharma@demo.placify.local` | `Infosys@2027` | Campus Recruiter for Infosys (`real_aggregate` company profile). |
| `Training & Placement Officer` | `staff` (`null` dept) | **Kavita Hegde** *(fictional)* | `kavita.hegde@demo.placify.local` | `Officer@2027` | Campus-wide Placement Officer (`assignedDepartment: null`) managing outreach, drives, and ledger verification. |
| `Faculty Placement Officer (CSE)` | `staff` (`CSE` dept) | **Prof. Suresh Kamath** *(fictional)* | `suresh.kamath@demo.placify.local` | `Coordinator@2027` | Department Coordinator (`assignedDepartment: 'CSE'`) for CSE verification and analytics. |
| `Placement Officer · Admin` | `admin` | **Dr. Arvind Deshpande** *(fictional)* | `arvind.deshpande@demo.placify.local` | `Admin@2027` | Synthetic Platform Admin (`uid: placify-gt-admin-demo`) shown in the quick-login directory. |
| `Recruiter · Texas Instruments` | `recruiter` | **Vikram Nair** *(fictional)* | `vikram.nair@demo.placify.local` | `Texas@2027` | Campus Recruiter for Texas Instruments (`real_aggregate` company profile). |
| `Student · SYN27ECE002 (ECE)` | `student` | **Meera Kulkarni** *(fictional)* | `meera.kulkarni@demo.placify.local` (`SYN27ECE002`) | `Student@2027` | 4th-year ECE student, verified — demonstrates cross-branch eligibility and interview reschedules. |
| `Student · SYN27MEC003 (Mech · 1 Backlog)` | `student` | **Rohan Joshi** *(fictional)* | `rohan.joshi@demo.placify.local` (`SYN27MEC003`) | `Student@2027` | Mechanical student with 1 active backlog — demonstrates eligibility & discrepancy gating. |
| *(Seeded Account Only — Not in Quick-Login)* | `staff` (`null` dept) | **Dr. Pramod Bhat** *(fictional)* | `pramod.bhat@demo.placify.local` | `Faculty@2027` | Additional seeded placement coordinator slot (`isSeeded: true`). |

Additional generated cohort students use `syn{yy}{code}{seq}@demo.placify.local` (parsed alongside bare USNs like `SYN27CSE001` via `src/lib/usn.ts` and `findUserAuthRecordByEmail` in `src/server/repositories/placement-repository.ts`).

---

## 4. Scheduled Reset & Data Isolation (`PLANNED`)

- **Database Boundary**: Shared evaluation/preview deployments use an isolated synthetic database containing only `@demo.placify.local` personas and `real_aggregate` institutional statistics — **never real user data**.
- **Automated Reset Schedule (`PLANNED`, `PH4-005`)**:
  - A scheduled job (calling `db:reset-demo`) truncates mutated tables (including the 8 `roadmap*` tables) and restores the deterministic fictional cohort snapshot cleanly.

---

## 5. AI Consent Gates & Rate Limits

Because authenticated seeded sessions can reach Gemini endpoints (`/api/guidance/chat`, `/api/guidance/chat/stream`, `/api/verifications/documents/:id/ocr-assist`, `/api/roadmap/generate`, and `/api/roadmap/milestones/:id/videos`):
1. **DPDP AI Processing Consent & Zero-PII Redaction (`CURRENT`)**:
   - All Gemini features check `privacy_consents.aiProcessingOptIn === true`: Guidance Chat (`403`), Document OCR Assist (`403`), Roadmap Video Grounding (`403`), and Roadmap AI Refinement (falls back deterministically to `'rules'`).
   - `guidance-service.ts`, `verification-ledger-service.ts`, and `roadmap-service.ts` strip names, USNs, emails, phone numbers, and IDs server-side before calling Gemini.
2. **Per-Session & Per-IP Rate Limiting (`PLANNED`, `PH4-005`)**: Max `10` AI requests per session/hour and `30` requests per IP/day (`429 Too Many Requests`).
3. **Per-Request Token Budgets (`PLANNED`, `PH4-005`)**: Prompt context capped at `<= 4,000` tokens, `maxOutputTokens <= 1,200` (with deterministic fallback for Roadmap when exceeded).
4. **Global Daily Spend / Call Cap (`PLANNED`, `PH4-005`)**: Track daily Gemini calls (`AI_DAILY_CALL_CAP`); once reached, short-circuit cleanly (`429` for chat/OCR; rule-based fallback for Roadmap).
