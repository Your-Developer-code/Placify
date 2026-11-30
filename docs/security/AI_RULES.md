# Placify Engineering & AI Collaboration Rules

This document governs every change to the Placify codebase after the architecture documentation reset. Every rule below is binding for both human engineers and AI coding agents.

---

## Rule 1 — One Task Card Per Change
- Work strictly one task card at a time from `docs/work/tasks/` (`PH1-*` through `PH5-*`).
- Claim the card via `node scripts/work.mjs start <TASK_ID> --by <owner>` before editing files.
- **Never touch files outside the card's `files` list** unless explicitly approved in advance by updating the card first.
- Keep stream locks respected (`contracts`, `backend`, `frontend`, `devops` — at most one `in_progress` card per stream).

## Rule 2 — Never Delete or Weaken Tests
- **Never** delete, skip (`.skip`), or relax assertions in existing Vitest suites (`tests/*.test.ts` / `tests/*.test.tsx`).
- Every behavior change, bug fix, permission tightening, or workflow transition change MUST ship with new or updated automated tests verifying both the positive path and negative/authorization/failure paths.
- A task card may not move to `done` until `npm run typecheck`, `npm run lint`, and `npm run test` pass.

## Rule 3 — Numbered Drizzle Migrations Only
- All PostgreSQL schema changes MUST be authored as **numbered Drizzle SQL migrations** in `drizzle/` (e.g., `0005_*.sql`, `0006_*.sql`) paired with matching definitions in `src/db/schema.ts`.
- **Show every migration SQL file for explicit human review before applying** it to any database or modifying `src/db/bootstrap.ts`.
- Do not add new imperative `CREATE TABLE IF NOT EXISTS` or `ALTER TABLE` workarounds in `src/db/bootstrap.ts` (`CURRENT` legacy drift—16 bootstrap tables plus 6 additive roadmap tables in `src/db/roadmap-ddl.ts`—is tracked for consolidation under Phase 1/5).

## Rule 4 — UI Components and Styles Are Frozen
- All React pages (`src/pages/**`), design system primitives/composites/templates (`src/components/**`), CSS (`src/index.css`), and visual tokens are **frozen** unless a task card explicitly lists UI files and specifies approved visual or copy changes.
- Backend, security, privacy, and workflow hardening cards must preserve existing API response compatibility or isolate UI updates into dedicated, approved cards.

## Rule 5 — Provenance Tagging & Discrepancy Reporting
- Every architectural, schema, permission, endpoint, or behavioral claim in `docs/` MUST be explicitly tagged:
  - **`CURRENT (<file_path>:<lines>)`** — verified behavior implemented in the repository right now.
  - **`PLANNED`** — target behavior scheduled in `docs/work/tasks/` and `docs/adr/`.
- **If code and docs disagree, report the discrepancy in `docs/work/GAPS.md` (or in the task review); never silently rewrite docs to hide a bug or silently patch unapproved code to match docs.**

---

## Task Board Workflow (`scripts/work.mjs`)

- List all cards: `node scripts/work.mjs list`
- Show unblocked cards ready to start: `node scripts/work.mjs next`
- Read full brief for a card: `node scripts/work.mjs brief PH1-001`
- Validate dependency DAG and stream locks: `node scripts/work.mjs guard`
- Regenerate board snapshot: `node scripts/work.mjs board --write` (writes `# Placify Task Workflow Board` into `docs/work/BOARD.md`)
