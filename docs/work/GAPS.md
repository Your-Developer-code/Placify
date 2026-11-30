# Placify Known Loopholes, Security Gaps & Code/Doc Discrepancies

> Updated to reflect the **Platform Refinement & Hardening** release (`src/server/`, `src/db/`, `src/pages/`). Every item below is tagged **`RESOLVED`** (verified in code and tests) or **`CURRENT` / Remaining** (still deferred).

---

## 1. Seeded Credentials, Startup Seeding & Auth Secrets

1. **Synthetic Seeded Accounts in Source (`CURRENT` — `src/db/placify-ground-truth.ts`)**:
   - All seeded accounts use strictly fictional personas on `@demo.placify.local` (`Dr. Arvind Deshpande`, `Kavita Hegde`, `Prof. Suresh Kamath`, `Dr. Pramod Bhat`, `Neha Sharma`, `Vikram Nair`, `Aarav Deshmukh`, `Meera Kulkarni`, `Rohan Joshi`) with zero real student or faculty PII.
2. **Always-Visible Quick-Login Directory (`CURRENT` — `src/pages/AuthPages.tsx`)**:
   - `/login` renders the 8-role fictional `@demo.placify.local` Quick-Login Directory directly below the login form (`DEMO_MODE` gating was intentionally omitted to keep preview evaluation simple).
3. **Unified Startup & Route Seeding (`CURRENT` — `server.ts`, `src/db/seed.ts`, `src/server/middleware/auth.ts`, `src/server/routes/api.ts`)**:
   - All startup, CLI, auth, and `/api/platform/public` paths call `ensureSeededDatabase()` idempotently.
4. **CSPRNG CSV Bulk-Import Student Passwords (`RESOLVED` — `src/server/repositories/operations-repository.ts`)**:
   - `bulkImportStudentsFromCsv` now generates per-student cryptographic random temporary passwords via `crypto.randomBytes(9).toString('base64url')` (removed static `'Placify@2026'`), and provisions default-`false` DPDP consents.
5. **CSPRNG `SESSION_SECRET` Fallback & 7-Day Session Token TTL (`RESOLVED` — `src/server/middleware/auth.ts`)**:
   - Removed the hardcoded `'placify-dev-session-secret-change-in-prod'` fallback; `getSessionSecret()` generates an ephemeral 32-byte CSPRNG secret when `SESSION_SECRET` is unset.
   - `verifySessionToken` now enforces `SESSION_MAX_AGE_MS` (7 days) against `iat` and rejects expired or future-skewed tokens (`> 7d` or `< -60s`). *(Note: server-side revocation table on password change remains a future enhancement.)*

---

## 2. Authorization, Gatekeeper & Sub-Role Controls

6. **Student-Only Offer Response & Expiry Guard (`RESOLVED` — `src/server/services/placement-service.ts`)**:
   - `respondOfferService` (`PATCH /api/offers/:id`) rejects non-students (`403`), verifies offer ownership, requires `offer.status === 'pending'`, and rejects expired offers (`expiresAt <= now`).
7. **Department Coordinator Sub-Role Guards (`RESOLVED` — `placement-service.ts`, `verification-ledger-service.ts`)**:
   - Explicitly blocks Department Coordinators (`assignedDepartment !== null`) in `issueOfferService`, `bulkIssueOffersService`, `extendOfferValidityService`, `releaseInterviewFeedbackService`, `resolveFeedbackAppealService`, `signoffDriveHrRosterService`, `listApplicationsService`, and `getApplicationDetailService`.
8. **Granular `requirePermission` / `requireAnyPermission` Route Guards (`RESOLVED` — `src/server/routes/api.ts`)**:
   - Replaced bare `requireAuth` on `/api/students/:studentId/documents/:docType`, `/api/verifications/achievements/:id/proof`, `/api/invites`, `/api/applications*`, `/api/offers*`, `/api/notifications*`, `/api/announcements`, `/api/privacy/deletion-requests`, and `/api/platform/feedback` with explicit `requirePermission` / `requireAnyPermission` middleware.
9. **Recruiter Release Gate & Admin Over-Privilege (`CURRENT` — Remaining / Deferred)**:
   - `listApplications`, `exportApplicationsCsvData`, and `downloadStudentDocumentService` still scope recruiters by company membership (`companyScope`) / `employerSharingOptIn || appliedToCompany` without a separate `applications.releasedToRecruiterAt` column gate.
   - `ROLE_PERMISSIONS.admin` retains operational permissions (`drive:write`, `offer:issue`, `application:update_status`) in `src/contracts/enums.ts`.
   - `ROLE_PERMISSIONS.staff` omits `'audit:read'` (admin-only at router layer); a dedicated scoped officer drive/verification audit feed remains deferred (`PH5-002`).

---

## 3. State Machine, Outcome & Verification Integrity

10. **Immutable Eligibility Snapshot (`RESOLVED` — `src/db/schema.ts`, `placement-service.ts`)**:
    - `POST /api/applications` persists `applications.eligibilitySnapshot` atomically (CGPA, 10th/12th %, backlogs, verification status, discrepancy count, drive rules, timestamp, `eligible`).
11. **`needs_revision` Verification Gate (`RESOLVED` — `src/server/services/placement-service.ts`)**:
    - `submitApplicationService` blocks `academicVerificationStatus === 'needs_revision'` in addition to `openDiscrepancyCount > 0` and `!profile.isEligible`, while allowing `'pending'` applications so HR Roster blocked-partition workflows continue functioning.
    - *(Remaining)*: Direct student `PATCH /api/students/me/profile` still resets `academicVerificationStatus = 'pending'` without synchronous ledger reconciliation until `ledger-sync` runs.
12. **Application Stage State Machine & Withdrawal Audit (`RESOLVED` — `placement-service.ts`)**:
    - `updateApplicationStatusService` and `bulkUpdateApplicationStatusService` enforce `ALLOWED_APPLICATION_TRANSITIONS` (preventing backward or post-terminal transitions).
    - `withdrawApplicationService` emits an `APPLICATION_WITHDRAWN` entry to `audit_logs`.
13. **Declining an Offer Preserves Rejection Metrics (`RESOLVED` — `placement-repository.ts`)**:
    - `updateOfferStatusRecord` sets `applications.status = 'withdrawn'` (no longer `'rejected'`) when an offer is declined.
14. **Offer Issuance Guards, 7-Day Validity & Officer Extension (`RESOLVED` — `schema.ts`, `placement-service.ts`, `api.ts`)**:
    - Single `issueOfferService` checks `withdrawn`/`rejected`/`accepted` application status (matching `bulkIssueOffersService`).
    - Newly issued offers compute `expiresAt` from configurable `platformSettings.offerValidityDays` (default 7 days).
    - `PATCH /api/offers/:id/extend` allows Campus Placement Officers, Recruiters (own company), and Admin to extend `pending` or `expired` offers with a logged `reason` (`OFFER_VALIDITY_EXTENDED`).
15. **Interview Terminal Locks, Reschedule Cap (1) & Configurable Cutoff (`RESOLVED` — `schema.ts`, `placement-service.ts`)**:
    - `updateInterviewStatusService` blocks edits to `'completed'` or `'cancelled'` slots, enforces max 1 student `reschedule_requested` (`rescheduleCount >= 1`), and enforces `platformSettings.interviewRescheduleCutoffHours` (default 24h, configurable via Platform Studio).

---

## 4. Privacy, Feedback Isolation, Roadmap & Schema Hygiene

16. **Scorecard Isolation, Released Prep Feedback & Appeals (`RESOLVED` — `operations-repository.ts`, `enhancements-repository.ts`, `placement-service.ts`)**:
    - `GET /api/interviews` sets `scorecard: null` for students (`hideScorecard: user.role === 'student'`).
    - Staff/recruiters release non-sensitive prep tags & constructive summaries (`PATCH /api/interviews/:id/release-feedback`) which flow directly into the student's Roadmap gap engine (`feedback_tag`).
    - Students can submit `POST /api/interviews/:id/appeal` and Campus Placement Officers adjudicate via `PATCH /api/interviews/appeals/:id`.
17. **DPDP Default-`false` Consents, `aiProcessingOptIn` Gate & Guidance PII Stripping (`RESOLVED`)**:
    - `privacy_consents` defaults `analyticsOptIn`, `employerSharingOptIn`, `communicationsOptIn`, and `aiProcessingOptIn` to `false` on new registrations, CSV imports, and missing rows (seeded `@demo.placify.local` personas remain opted in for demo usability).
    - `aiProcessingOptIn === true` is strictly required across Placement Guidance Bot (`403`), Document OCR Assist (`403`), and Roadmap AI/YouTube Search grounding (deterministic fallback on generate; `403` on video search grounding).
    - `guidance-service.ts` strips `fullName` and `rollNumber` (USN) from Gemini `buildSystemInstruction`.
18. **Hardened DPDP Deletion Anonymization (`RESOLVED` — `placement-repository.ts`)**:
    - Setting a deletion request to `'completed'` sets `users.deletedAt = now()`, anonymizes email/name, nulls `passwordHash`/`avatarUrl`, suspends login, deletes student docs/projects/achievements/roadmaps/appeals/guidance chats/shortlists/invites/notifications/bookmarks, and scrubs `auditLogs` actor PII while preserving immutable audit history.
19. **Officer & Recruiter Roadmap Views (`RESOLVED` — `roadmap.ts`, `roadmap-service.ts`, `placement-repository.ts`)**:
    - Shipped `GET /api/roadmap/verifications`, `PATCH /api/roadmap/evidence/:id/verify` (with optional `promoteSkill`), anonymized `GET /api/roadmap/cohort-readiness`, and recruiter `verifiedPrepSkills` badges on dossiers.
20. **Deferred Infrastructure Items (`CURRENT` — Remaining)**:
    - **DB-Level Append-Only `audit_logs` Protection**: PostgreSQL role `REVOKE UPDATE, DELETE` / append-only trigger remains deferred.
    - **Global In-Memory SSE (`src/server/realtime/drive-events.ts`)**: Single-process `Set<Response>` without `Last-Event-ID` replay or per-user notification multiplex remains deferred.
    - **Schema Migration Drift**: `drizzle/` SQL stops at `0004`; newer tables and columns are idempotently reconciled via `src/db/bootstrap.ts` + `src/db/roadmap-ddl.ts` (42 tables total).
    - **USN Graduation Year Offset (`src/lib/usn.ts:103`)**: Preserved at `+3` for compatibility with current seeded USN expectations unless a batch-year migration is scheduled.

