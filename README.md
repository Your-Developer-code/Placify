# Placify — University Placement Management Platform

Placify is a commercial-grade campus placement and recruiting suite engineered for students, company recruiters, placement officers, and university administrators. Built with a contracts-first domain architecture, Drizzle ORM over PostgreSQL (supporting external `DATABASE_URL`, Docker Compose, Cloud SQL, or zero-config embedded PGlite), a Precision Swiss SaaS design system, and WCAG AA accessibility compliance.

## Key Capabilities

- **Zero-Config Local Portability**: Runs out of the box on your local machine (`http://localhost:3000`) with automatic persistent embedded PostgreSQL (`.placify-data/pg`) OR connects seamlessly to local PostgreSQL / Docker Compose via `DATABASE_URL`.
- **USN College Mail Identity (`@kletech.ac.in`)**: Student accounts map directly to University Seat Numbers (e.g. `01FE23BCS001` → `01fe23bcs001@kletech.ac.in`), where `23` = admission year, `BCS`/`BDS`/`BEE`/`BME` = branch code, and `001` = admission number. Students can sign in using either their full email or bare USN.
- **Role-Isolated Workspaces**: Tailored navigation and endpoints for **Student**, **Recruiter**, **Placement Staff**, and **Admin**.
- **Interactive Chart-to-Table Visualizations**: Switchable visual charts and sortable data tables across dashboards, hiring analytics, and placement drives.
- **Saved Drives, Eligibility Audit & Printable Verified Resume**: Bookmark target drives, audit itemized 5-rule eligibility checks, and export a verified portfolio PDF from `/profile/print`.
- **Placement Guidance Bot**: Server-side multi-turn Gemini guidance grounded in student skills, verified projects, achievements, and drive job descriptions with saved session history.

## Local Machine Quickstart

### Option A: Zero-Config Local (No External Database Needed)

```bash
npm install
npm run setup:local
npm run db:seed
npm run dev
```

Open `http://localhost:3000`. Placify automatically persists PostgreSQL data in `.placify-data/pg`.

### Option B: Local PostgreSQL via `DATABASE_URL` or Docker Compose

```bash
# Start Postgres + Redis + Placify container stack:
docker compose up -d

# Or point .env at your own local PostgreSQL instance:
# DATABASE_URL="postgresql://placify_app:dev_password_change_me@localhost:5432/placify"
npm run setup:local
npm run db:seed
npm run dev
```

Run `npm run doctor` anytime to inspect your Node runtime, `.env`, database mode, session secret, and optional Gemini/Google auth readiness.

## Directory Credentials

| Role | Identifier / USN | Password |
| :--- | :--- | :--- |
| Student (CSE) | `01fe23bcs001@kletech.ac.in` (or `01FE23BCS001`) | `Ananya@2026` |
| Student (EE) | `01fe23bee002@kletech.ac.in` (or `01FE23BEE002`) | `Rohan@2026` |
| Student (DS & AI) | `01fe23bds003@kletech.ac.in` (or `01FE23BDS003`) | `Kavya@2026` |
| Student (ME, 1 Backlog) | `01fe23bme004@kletech.ac.in` (or `01FE23BME004`) | `Siddharth@2026` |
| Placement Officer (CPO) | `priya.nair@careerforge.edu.in` | `Staff@2026` |
| CSE Faculty Coordinator | `kavita.joshi@careerforge.edu.in` | `Faculty@2026` |
| Dean / University Admin | `meenakshi.kulkarni@careerforge.edu.in` | `Admin@2026` |
| Recruiter (Razorpay) | `recruiter.razorpay@careerforge.edu.in` | `Razorpay@2026` |
| Recruiter (Flipkart) | `recruiter.flipkart@careerforge.edu.in` | `Flipkart@2026` |

## Available Scripts

- `npm run setup:local` — Initialize `.env` with a fresh `SESSION_SECRET` and run environment checks
- `npm run doctor` — Inspect local Node, `.env`, DB, AI, and Auth configuration readiness
- `npm run db:seed` — Seed 24 USN students, companies, drives, applications, interviews, offers, and analytics
- `npm run dev` — Start full-stack Express + Vite middleware server on `http://localhost:3000`
- `npm run build` — Build production Vite bundle into `dist/`
- `npm run start` — Serve production Express API and static bundle on port 3000
- `npm run typecheck` / `npm run lint` — Run strict TypeScript check (`tsc --noEmit`)
- `npm run test` — Run Vitest unit, component, and API integration tests
- `npm run test:coverage` — Generate V8 code coverage report

## Documentation Index

- [OpenAPI 3.1 Specification](docs/openapi.yaml)
- [ADR 0001: Vite Stability & Contracts-First](docs/adr/0001-vite-stability-and-contracts-first.md)
- [ADR 0002: Drizzle ORM & Cloud SQL Architecture](docs/adr/0002-drizzle-cloudsql-architecture.md)
- [Task Workflow Guide (`work.mjs`)](docs/WORKFLOW.md)
- [Docker & Production Deployment Guide](docs/DEPLOYMENT.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
