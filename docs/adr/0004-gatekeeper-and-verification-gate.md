# ADR 0004: Officer Gatekeeper & Student Verification Gate

## Status
Accepted (`PLANNED` — Phase 1 & Phase 2)

## Context
- **CURRENT (`src/server/services/placement-service.ts:666-673`)**: `submitApplicationService` validates drive eligibility rules and checks `openDiscrepancyCount > 0`, **but does NOT require `academicVerificationStatus === 'verified'`**. Students in `'pending'` status without synced discrepancy rows can submit live applications.
- **CURRENT (`src/server/repositories/placement-repository.ts:2495-2568`)**: `listApplications` returns all non-deleted company applications directly to recruiters, ignoring `drive_roster_signoffs.lockedForHr`. Furthermore, `downloadStudentDocumentService` (`placement-service.ts:1905-1910`) allows recruiters to download documents for un-applied students whenever `employerSharingOptIn` is true (which defaults `true`).
- **CURRENT (`src/contracts/enums.ts:316, 364-370`)**: Recruiters hold `company:manage`, and Admins hold `application:update_status`, `interview:manage`, and `offer:issue`.

## Decision
Enforce a three-stage **Institutional Gatekeeper Chain**:
1. **Onboarding Gate (Officer -> Company & Recruiter)**:
   - Campus Placement Officers onboard companies and verify recruiter company affiliations (`recruiter_profiles.companyId`). Recruiters cannot create unapproved companies (`company:manage` removed from `recruiter`).
2. **Pre-Apply Verification Gate (System & Officer -> Student)**:
   - `submitApplicationService` MUST reject any student where `academicVerificationStatus !== 'verified'` or `openDiscrepancyCount > 0`.
   - Updating student academic attributes (`cgpa`, `activeBacklogs`, `tenthPercentage`, `twelfthPercentage`, `department`, `graduationYear`) immediately resets `academicVerificationStatus = 'pending'` AND runs synchronous ledger reconciliation to surface blocking discrepancies immediately.
3. **Applicant Release Gate (Officer -> Recruiter)**:
   - Applications remain hidden from recruiters until an Officer verifies the drive roster and stamps `applications.releasedToRecruiterAt` / `release_signoff_id` (excluding Department Coordinators from campus-wide HR release).
   - Recruiter queries (`GET /applications`, `GET /applications/:id`, `/interviews`, `/offers`, CSV export, and `/students/:id/documents/:docType`) filter strictly on `companyId = recruiter.companyId AND releasedToRecruiterAt IS NOT NULL`.
   - `admin` cannot bypass the gatekeeper chain to move stages or issue offers.

## Consequences
- Recruiters trust every candidate visible in their workspace as college-verified and policy-eligible.
- Requires adding `released_to_recruiter_at`, `released_by_user_id`, and `release_signoff_id` to `applications` via numbered migration in Phase 2.
