# ADR 0003: Phased Remediation & Architecture Roadmap

## Status
Accepted (`PLANNED` Execution Sequence)

## Context
The architecture audit across `src/contracts/`, `src/db/`, `src/server/`, and `docs/` uncovered foundational correctness, authorization, privacy, and data-provenance gaps (`docs/work/GAPS.md`):
- Application/round/offer state machines allow arbitrary backward transitions (`CURRENT` blocks only `withdrawn`), lack offer expiry, and store dual outcome truth (`applications.status = 'accepted'` vs `offers.status = 'accepted'`).
- Students lacking `academicVerificationStatus === 'verified'` can apply; recruiters see un-released applicants across companies; `admin` holds operational stage/offer powers; `staff` cannot record offline offers.
- Privacy consents default `true` and lack an `ai_processing` toggle, while Gemini prompts transmit unredacted student PII (`guidance-service.ts`).
- Scorecards leak directly to students (`operations-repository.ts:504, 524`), SSE broadcasts drives globally in memory (`drive-events.ts`), 16 tables live outside `drizzle/` migrations (`bootstrap.ts`), and production boots auto-seed hardcoded credentials (`placify-ground-truth.ts`, `AuthPages.tsx`).

## Decision
Execute remediation sequentially across **5 strictly scoped phases** (`docs/work/BOARD.md`) under `docs/security/AI_RULES.md`:

1. **Phase 1 — Migration Baseline, Domain Integrity & Auth Security (`PH1-001`..`PH1-007`)**:
   - **First (`PH1-001`)**: Consolidate all 16 `bootstrap.ts` runtime tables into numbered Drizzle migrations (`drizzle/0005_*.sql`) as the blocking prerequisite for every subsequent schema migration card.
   - Deterministic Application & Round transition engine; remove application `accepted`; derive `placed` solely from accepted offer; offer `expires_at` (`7`-day policy default + per-drive override + officer-only extension with logged reason).
   - Immutable `eligibility_snapshots` on application submit; strict Verification Gate (`academicVerificationStatus === 'verified'` + `openDiscrepancyCount === 0` + profile edit ledger reconciliation).
   - DB-enforced append-only `audit_logs` + full audit coverage across student/recruiter/officer mutations.
   - Security hardening (`PH1-007`): keep the always-visible fictional `@demo.placify.local` 8-role Quick-Login Directory backed by unified idempotent seeding (`ensureSeededDatabase()`), remove `SESSION_SECRET` production fallback, and enforce token expiry (`SESSION_TTL_HOURS`).
2. **Phase 2 — Gatekeeper Model & RBAC Alignment (`PH2-001`..`PH2-002`)**:
   - Restrict `admin` to governance; enable `officer_recorded` offline offers for Campus Placement Officers; enforce 3-step Gatekeeper release (officer verifies student -> officer releases drive roster -> recruiter sees company-scoped released applicants only); unify `departmentCoordinator` guards; keep `audit:read` admin-only and clean up stale staff-scoping comments/dead code; convert remaining `requireAuth` routes to `requirePermission`.
3. **Phase 3 — Privacy-by-Default & AI Consent Governance (`PH3-001`..`PH3-003`)**:
   - Default all 4 consents (`employer_sharing`, `analytics`, `communications`, `ai_processing`) to `OFF`; enforce purpose-limited sharing on apply; real `users`/`students` PII anonymization + artifact deletion preserving `audit_logs`.
   - Dedicated AI consent & redaction guard (`PH3-003`) across `guidance-service.ts` and `verification-ledger-service.ts` sending only allowed fields with zero name/USN and skipping calls when AI consent is off.
4. **Phase 4 — Feedback Privacy, Bounded Scheduling, Per-User Realtime & Seeded Sandbox Safeguards (`PH4-001`..`PH4-006`)**:
   - Never expose raw `interview_scorecards` to students (`PH4-002` — students receive shared feedback tags only); optional officer moderation, student appeals, and policy-backed `24`-hour `RESCHEDULE_CUTOFF_HOURS` with per-drive overrides (`PH4-003`).
   - Per-user replayable SSE stream with persisted `notifications` and `Last-Event-ID`; fictional `@demo.placify.local` personas (`DONE`), scheduled reset (`db:reset-demo`), strict Gemini rate/cost caps, and approved UI updates.
5. **Phase 5 — Data Provenance, Scoped Officer Audit & Skill Roadmap Engine (`PH5-001`..`PH5-004`)**:
   - `data_origin` provenance views (`real_aggregate` vs `synthetic`), 4-year USN fix, and randomized CSV temp passwords (`PH5-001`); scoped Placement Officer audit feed for drive and verification events only (`PH5-002`); R1+R2 Student Milestone Roadmap (`roadmaps*`, `/api/roadmap*`, `RoadmapPage`) already shipped (`CURRENT`), with `PH4-002` `round_result_tags` triggers + Officer/Recruiter projections (`PH5-003`..`PH5-004`) remaining.

## Consequences
- UI components and styles remain frozen until dedicated frontend cards in Phases 4–5 are explicitly approved.
- Every task card ships with Vitest regression tests (`docs/security/AI_RULES.md` Rule 2) and numbered Drizzle SQL review (`Rule 3`).
