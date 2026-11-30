# Placify Local Integration, Architecture & Workflow Guide

**Main Tech Stack**: Placify is a full-stack TypeScript web application built with **React 19, Vite 8, and Tailwind CSS v4** on the frontend, **Express 4, Zod, and Server-Sent Events (SSE)** on the backend, and **PostgreSQL via Drizzle ORM** (running zero-config locally through embedded **PGlite** or external PostgreSQL), with optional server-side **Google Gemini (`@google/genai`)** and **Firebase Auth**.

---

## 1. Purpose of This Document

This guide is written so that **either a developer or an automated coding/setup assistant** working strictly from an extracted project `.zip` archive can configure, verify, seed, and launch Placify locally end-to-end without manual guesswork.

When pointing an automated setup assistant at an extracted project folder, instruct it to read:
1. This file (`docs/guides/LOCAL_INTEGRATION.md`) — primary autonomous runbook
2. `package.json` — authoritative scripts and Node/TypeScript dependencies
3. `docs/guides/DEMO.md` — pre-seeded synthetic accounts (`@demo.placify.local`) and passwords
4. `docs/architecture/DATA.md` & `docs/architecture/WORKFLOWS.md` — schema and state-machine details

---

## 2. Autonomous Local Setup Procedure (Zero-Config Primary Path)

> **Default Mode**: Embedded persistent PostgreSQL (`@electric-sql/pglite` saved under `.placify-data/pg`) + local password & HMAC-signed cookie sessions. No external PostgreSQL daemon, Docker engine, Firebase project, or Gemini API key is required for core operation.

### Step 0 — Extract Archive & Inspect Workspace Root

Confirm the working directory is the project root containing `package.json`, `server.ts`, `vite.config.ts`, and `.env.example`:

```bash
# If starting from a zip archive:
unzip placify.zip -d placify-local
cd placify-local

# Verify required root files and Node.js version (>= 20.x required)
node -v
ls -la package.json server.ts .env.example
```

### Step 1 — Install Dependencies

```bash
npm install
```

### Step 2 — Generate `.env` with Valid Local Secrets

`npm run setup:local` copies `.env.example` into `.env`. Because `.env.example` ships with blank variable assignments, immediately ensure `SESSION_SECRET` is populated with a 64-character hex string and disable external Google OAuth for clean local password-only operation:

```bash
npm run setup:local
node -e '
const fs = require("node:fs");
const crypto = require("node:crypto");
let env = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : fs.readFileSync(".env.example", "utf8");
const setOrReplace = (text, key, value) => {
  const re = new RegExp("^" + key + "=.*$", "m");
  return re.test(text) ? text.replace(re, key + "=" + value) : text.trimEnd() + "\n" + key + "=" + value + "\n";
};
if (/^SESSION_SECRET=\s*$/m.test(env) || !/^SESSION_SECRET=/m.test(env) || env.includes("CHANGE_ME")) {
  env = setOrReplace(env, "SESSION_SECRET", crypto.randomBytes(32).toString("hex"));
}
env = setOrReplace(env, "VITE_ENABLE_GOOGLE_AUTH", "false");
env = setOrReplace(env, "FEATURE_PRIVACY_EXPORTS", "true");
if (/^LOG_LEVEL=\s*$/m.test(env) || !/^LOG_LEVEL=/m.test(env)) {
  env = setOrReplace(env, "LOG_LEVEL", "info");
}
fs.writeFileSync(".env", env, "utf8");
console.log("Verified .env for zero-config local execution.");
'
```

### Step 3 — Run Environment Doctor & Seed Synthetic Dataset

```bash
npm run doctor
npm run db:seed
```

Expected behavior:
- `npm run doctor` reports Node `>= 20`, writable `.placify-data/pg` storage, configured `SESSION_SECRET`, and local password + HMAC auth mode.
- `npm run db:seed` idempotently initializes all Drizzle tables and seeds the synthetic KLE Technological University cohort (`84` drives, `3,740` outcome records, multi-year trends, student dossiers, roadmaps, and `9` curated demo personas on `@demo.placify.local`).

### Step 4 — Verify Code Integrity & Tests (Recommended Gate)

```bash
npm run typecheck
npm run test
npm run build
```

All TypeScript checks (`tsc --noEmit`), Vitest suites, and Vite production bundle checks must exit with code `0`.

### Step 5 — Start Full-Stack Server on Port `3000`

- **Development mode (Express API + Vite middleware with hot client reload)**:
  ```bash
  npm run dev
  ```
- **Production-bundled mode (Express API + compiled `dist/` SPA)**:
  ```bash
  npm run build
  NODE_ENV=production npm run start
  ```

### Step 6 — Automated Verification Smoke Checks

Once listening on `http://localhost:3000`, verify health, auth config, and SPA delivery:

```bash
curl -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/api/health
curl -fsS -I http://localhost:3000/login
```

- `/health` returns `{"status":"ok","service":"placify-web",...}`.
- `/api/health` confirms `"connected": true` with `"mode": "embedded_pglite"` (or `"database_url"` if switched to external Postgres).
- Open `http://localhost:3000/login` in a browser and use any **Directory Accounts** card (for example `SYN27CSE001` / `Student@2027`, `neha.sharma@demo.placify.local` / `Infosys@2027`, `kavita.hegde@demo.placify.local` / `Officer@2027`, or `arvind.deshpande@demo.placify.local` / `Admin@2027`).

### Troubleshooting Rules for Automated Setup

- **Port `3000` already in use**: Free the port or start with `PORT=3001 npm run dev` (keep default `3000` whenever available).
- **Reset local embedded database cleanly**: Stop the server, delete `.placify-data/pg`, then re-run `npm run db:seed && npm run dev`.
- **SQLite / `better-sqlite3` note**: Do not install SQLite—Placify speaks native PostgreSQL SQL via Drizzle ORM and `@electric-sql/pglite`.

---

## 3. Optional Upgrades (External PostgreSQL, Docker, Gemini AI & Google Auth)

| Feature | Required `.env` / Command | Notes |
| :--- | :--- | :--- |
| **External PostgreSQL** | `DATABASE_URL=postgresql://user:pass@localhost:5432/placify` | Automatically bypasses `.placify-data/pg` and connects via `pg.Pool`; run `npm run db:seed` after setting `DATABASE_URL`. |
| **Docker Compose Stack** | `docker compose up --build` | Starts `postgres:15-alpine` (`5432`), `redis:7-alpine` (`6379`), `api` (`3000`), and Nginx `web` (`8080`). |
| **AI Guidance & Roadmap Polish** | `GEMINI_API_KEY=<your_server_key>` | Enables server-side `@google/genai` Placement Guidance Bot, OCR assist, and PII-stripped Roadmap refinement; never expose in `VITE_*` variables. |
| **Firebase Google Sign-In** | `VITE_ENABLE_GOOGLE_AUTH=true` + valid `firebase-applet-config.json` | Optional OAuth flow alongside local password login. |

---

## 4. System Architecture Diagram

### A. ASCII Architecture View (CLI & Tool-Readable)

```
+-----------------------------------------------------------------------------------+
|                               BROWSER CLIENT (Port 3000)                          |
|  React 19 + React Router v7 + TanStack Query v5 + Tailwind CSS v4 + Lucide Icons  |
|  AuthContext · ThemeContext · PlatformContext · useDriveStream (SSE EventSource)  |
+-----------------------------------------+-----------------------------------------+
                                          | HTTPS / JSON REST (/api/*) + SSE Stream
                                          v
+-----------------------------------------------------------------------------------+
|                        UNIFIED NODE.JS SERVER (`server.ts`)                       |
|  Express 4 (`trust proxy`, `cookie-parser`, `express.json`)                       |
|  +-- Dev Mode: `vite.middlewares` (SPA & TypeScript compilation on the fly)       |
|  +-- Prod Mode: `express.static('dist')` + SPA fallback                           |
|                                                                                   |
|  +---------------------------+    +--------------------------------------------+  |
|  | Auth & RBAC Middleware    |    | REST API Routers (`/api/*`, `/api/roadmap*`)|  |
|  | - HMAC-signed HTTP-only   |--->| - Zod Schema Validation (`src/contracts/`) |  |
|  |   cookie + password hash  |    | - Role Permissions & Dept Scope Gatekeeper |  |
|  | - Optional Firebase token |    | - Real-Time SSE Bus (`drive-events.ts`)    |  |
|  +---------------------------+    +---------------------+----------------------+  |
|                                                         |                         |
|  +------------------------------------------------------v----------------------+  |
|  | Domain Services & Policy Engine (`src/server/services/`)                    |  |
|  | - `placement-service.ts` (Drives, 5-Rule Eligibility, Applications, Offers) |  |
|  | - `policy-engine.ts` (Standard/Dream/Super-Dream tiers & upgrade multipliers) |  |
|  | - `verification-ledger-service.ts` (ERP CSV sync, discrepancies & proofs)   |  |
|  | - `guidance-service.ts` & `roadmap-service.ts` (Zero-PII Gemini / Rules)    |  |
|  +------------------------------------------------------+----------------------+  |
|                                                         |                         |
|  +------------------------------------------------------v----------------------+  |
|  | Repositories & Drizzle ORM (`src/server/repositories/` + `src/db/`)        |  |
|  +--------------------+-------------------------------------+------------------+  |
+-----------------------|-------------------------------------|---------------------+
                        |                                     |
        +---------------v----------------+    +---------------v----------------+
        | Default Local DB Mode          |    | Optional External DB / AI      |
        | Embedded PostgreSQL (PGlite)   |    | - PostgreSQL 15+ / Cloud SQL   |
        | `.placify-data/pg`             |    |   (`DATABASE_URL` or `SQL_*`)  |
        | Auto-bootstrapped & seeded     |    | - Google Gemini API (server)   |
        +--------------------------------+    +--------------------------------+
```

### B. Mermaid Architecture View

```mermaid
flowchart TB
    subgraph Client["Browser Client (React 19 + Tailwind CSS v4 + TanStack Query)"]
        UI["Role Pages & Auth Bento Portal"]
        Ctx["Auth, Platform, Theme & LiveAnnouncer Contexts"]
        SSEClient["useDriveStream (SSE EventSource)"]
    end

    subgraph Server["Node.js / Express Server (server.ts :3000)"]
        ViteOrDist["Vite Middleware (dev) / dist Static SPA (prod)"]
        AuthMW["Auth Middleware (HMAC Cookies + PBKDF2/Scrypt + RBAC + Dept Gatekeeper)"]
        APIRoutes["Express Routers (/api/* & /api/roadmap*) + Zod Contracts"]
        SSEBus["SSE Broadcast Bus (drive-events.ts)"]

        subgraph Services["Domain Services"]
            PlacementSvc["Placement Service (5-Rule Eligibility, Interviews, Offers)"]
            PolicyEng["Policy Engine (Standard / Dream / Super-Dream Tiers)"]
            LedgerSvc["Verification Ledger Service (ERP CSV & Milestone Proofs)"]
            RoadmapSvc["Guidance & Roadmap Services (Deterministic + Optional Gemini)"]
        end

        Repos["Repositories & Drizzle ORM (src/db/schema.ts)"]
    end

    subgraph Storage["Storage & Optional Cloud Integrations"]
        PGlite[("Embedded PostgreSQL PGlite\n(.placify-data/pg)")]
        Postgres[("External PostgreSQL 15+ / Docker\n(when DATABASE_URL is set)")]
        Gemini["Google Gemini API (@google/genai)\n(Optional, PII-stripped server calls)"]
    end

    UI <-->|"REST JSON + Cookies"| AuthMW
    SSEClient <-->|"Live Drive/Status Events"| SSEBus
    UI --- ViteOrDist
    AuthMW --> APIRoutes
    APIRoutes --> Services
    Services --> SSEBus
    Services --> Repos
    Repos -->|"Default (no DATABASE_URL)"| PGlite
    Repos -->|"External Config"| Postgres
    RoadmapSvc -.->|"If GEMINI_API_KEY + opt-in"| Gemini
```

---

## 5. End-to-End Campus Placement Workflow Diagram

### A. ASCII Workflow View (CLI & Tool-Readable)

```
[1. ONBOARDING & VERIFICATION]
  Student Dossier + ERP CSV Import
        │
        ├──► Faculty Dept Coordinator / Officer verifies CGPA, backlogs, proofs
        │         └── Mismatch? ─► Open Discrepancy ─► Student resolves & re-verifies
        │
        ▼ (academicVerificationStatus verified & 0 open discrepancies)
[2. DRIVE PUBLISHING & ELIGIBILITY GATE]
  Recruiter / Placement Officer publishes Drive (CTC, tier, branch & backlog rules)
        │
        ├──► 5-Rule Eligibility Check runs automatically:
        │    1) Placement Opt-In   2) Branch Match   3) Min CGPA & 10th/12th %
        │    4) Max Backlogs       5) Dream / Super-Dream Policy Tier & Waivers
        │
        ▼
[3. APPLICATION LIFECYCLE]
  [submitted] ──► [under_review] ──► [shortlisted] ──► [interviewing]
       │                 │                  │                 │
       └──► [withdrawn] (student)  or   [rejected] (staff/recruiter) ◄─┘
                                                              │
                                                              ▼
[4. INTERVIEWS, SCORECARDS & APPEALS]                   [offer_extended]
  Slot Scheduled ─► Confirmed / Max 1 Reschedule              │
  Scorecard (masked from student) ─► Sanitized Prep Tags      ├──► Student Accepts (before expiry)
        │                                └──► Roadmap Sync    │         └──► [accepted] + Official Letter
        └──► Optional Appeal ─► Officer Adjudicates           │
                                                              └──► Student Declines / Expires
                                                                        └──► [withdrawn] (audited)
```

### B. Mermaid Workflow View

```mermaid
flowchart LR
    subgraph Verify["1. Dossier & Ledger Verification"]
        S1["Student Profile & Proofs"] --> L1["ERP / CSV Ledger Sync"]
        L1 -->|"Discrepancy Found"| D1["Coordinator / Officer Flags & Student Resolves"]
        D1 --> L1
        L1 -->|"0 Discrepancies + Verified"| Ready["Eligible Profile Snapshot"]
    end

    subgraph Drive["2. Drive & 5-Rule Policy Gate"]
        R1["Recruiter / Officer Publishes Drive"] --> E1{"5-Rule Eligibility + Dream Tier Check"}
        Ready --> E1
        E1 -->|"Pass"| AppSub["Application: submitted"]
        E1 -->|"Blocked"| Gap["Actionable Block Reason / Roadmap"]
    end

    subgraph Pipe["3. Selection Pipeline & Interviews"]
        AppSub --> Rev["under_review -> shortlisted"]
        Rev --> Int["interviewing (Slot + Max 1 Reschedule >= Cutoff)"]
        Int --> SC["Recruiter Submits Masked Scorecard"]
        SC --> Tags["Release Sanitized Prep Tags -> Sync Roadmap"]
        Int -.->|"Student Appeal"| AppAdj["Officer Appeal Review"]
    end

    subgraph Offer["4. Offer & Final Outcome"]
        Int --> OffExt["offer_extended (expiresAt = +offerValidityDays)"]
        OffExt -->|"Student Accepts before Expiry"| Acc["Outcome: accepted + Printable Offer Letter"]
        OffExt -->|"Student Declines"| Dec["Application: withdrawn (Audited)"]
        OffExt -->|"Past Expiry"| Exp["Expired (Extendable via Officer/Recruiter)"]
    end
```
