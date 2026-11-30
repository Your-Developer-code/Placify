# Placify Product Architecture & Domain Vision

> **Tagging Convention**: Every statement is tagged **`CURRENT (<path>)`** (implemented in code today) or **`PLANNED`** (target state defined in `docs/adr/` and `docs/work/`).

---

## 1. Vision
- **CURRENT (`README.md`, `src/db/placify-ground-truth.ts`)**: Placify is a campus placement portal tailored to KLE Technological University (`01FE` USN conventions, department scoping, academic ledger sync, and placement policy tiers).
- **PLANNED**: Placify exists to create **end-to-end transparency** among **students**, the **university Placement Cell (officers & faculty coordinators)**, and **campus recruiters**:
  1. **Students** see verified eligibility rules, exact discrepancy reasons blocking applications, transparent round progression, job-related interview feedback (with appeal rights), and personalized skill roadmaps.
  2. **The Placement Cell (Officers)** acts as the trusted institutional intermediary verifying academic standing, running outreach, enforcing placement tier policy, and releasing vetted cohorts to employers.
  3. **Recruiters** receive reliable, college-verified applicant rosters for their own company drives without wasting interview bandwidth on ineligible or unverified candidates.

---

## 2. Primary Users
- **CURRENT (`src/db/placify-ground-truth.ts`, `src/lib/usn.ts:103`)**: Targets undergraduate engineering cohorts (seeded Class of 2027, plus alumni historical hires 2024–2026). Note `CURRENT (src/lib/usn.ts:103)` computes `graduationYear = admissionYear + 3` instead of a 4-year B.E. lifecycle.
- **PLANNED**: Primary student users are **3rd-year (pre-placement readiness, internship/eligibility auditing, skill gap roadmaps)** and **4th-year (final campus drive applications, interview rounds, offers, tier upgrades)** B.E./B.Tech students (`admissionYear + 4` default in USN parser).

---

## 3. Institutional Roles (`USER_ROLES`)

Placify uses four primary roles in `CURRENT (src/contracts/enums.ts:1)`:

| Role | Code Identifier | Institutional Responsibility (`CURRENT` vs `PLANNED`) |
| :--- | :--- | :--- |
| **Student** | `student` | **CURRENT (`src/contracts/enums.ts:295-311`, `src/pages/RoadmapPage.tsx`, `src/server/routes/roadmap.ts`)**: Maintains academic profile/portfolio/documents, responds to ledger discrepancies, builds/tracks a private Milestone Roadmap (`/roadmap`, `/api/roadmap*` with diff-then-accept replanning and zero-PII optional Gemini fallback), applies to eligible drives, confirms/requests round reschedules, accepts/declines offers, manages privacy, uses Gemini guidance.<br>**PLANNED**: Scoped strictly to own data; default-off privacy consents; cannot apply until academically `verified`; max 1 reschedule request per round before cutoff; receives structured job-related feedback driving automatic roadmap tags (`PH5-003`); can appeal unfair feedback. |
| **Recruiter** | `recruiter` | **CURRENT (`src/contracts/enums.ts:312-331`, `src/server/repositories/placement-repository.ts:2495-2568`)**: Creates drives/companies, views *all* non-deleted applications for their company (even unverified/unreleased), downloads documents (`employerSharingOptIn` or applied), schedules interviews, submits scorecards, issues online offers.<br>**PLANNED**: Onboarded and approved by Placement Cell; views **only** applicants explicitly **released by a Placement Officer** for **their own company's drives**; cannot create unapproved companies independently; moves stage only within released applicants; submits structured bias-safe tags + private/shared feedback; approves/declines round reschedule requests; issues company offers with explicit expiry timestamps. |
| **Placement Cell Staff** | `staff` | **CURRENT (`src/contracts/enums.ts:332-357, 398-410`)**: Split dynamically via `users.assignedDepartment`: **Campus Placement Officer (`null`)** manages outreach, companies, drives, verification ledger sync, mass discrepancy alerts, HR roster signoff; **Department Coordinator (`assignedDepartment !== null`)** is restricted to one department for verification/discrepancies/roster viewing and blocked in some services (`createDrive`, `updateApplicationStatus`, `createInterview`, `createCompanyOutreach`) while inconsistently unblocked in `issueOfferService` and `signoffDriveHrRosterService`. Cannot issue offers or read audit logs per `ROLE_PERMISSIONS`.<br>**PLANNED**: **Campus Placement Officers** act as institutional gatekeepers: verify student records, verify and release applicants per drive, onboard companies and recruiters, moderate feedback (optional gate), review feedback appeals, record offline/direct offers tagged **`officer_recorded`**, extend offer deadlines with a logged reason, and view a scoped drive/verification audit feed (Phase 5). **Department Coordinators** remain scoped strictly to their department's verification/discrepancy/portfolio review and read-only analytics—no campus-wide drive lock or cross-dept offer rights. |
| **Administrator** | `admin` | **CURRENT (`src/contracts/enums.ts:358-391`)**: Superuser holding *every* operational and governance permission—including `application:update_status`, `application:bulk_manage`, `interview:manage`, `offer:issue`, and `offer:bulk_issue`.<br>**PLANNED**: Pure **system & institutional governance role**: manages user account approvals/suspensions (`user:manage`), placement tier policies and waivers (`policy:manage`), platform feature flags (`platform:manage`), DPDP deletion reviews (`privacy:review_deletions`), and full audit log oversight (`audit:read`, admin-only for now). **Admin CANNOT move application stages, schedule/score interviews, or issue offers.** |

---

## 4. The Gatekeeper Principle (`PLANNED` Core Invariant)

Placify rejects open-marketplace direct-to-recruiter unvetted applications. After a Placement Officer onboards partner companies and approves recruiter accounts (`recruiter_profiles.companyId`), every campus drive strictly follows this **3-step Gatekeeper Chain**:

1. **Officer Verifies Student Records (`staff` Officer / Coordinator)**
   - **CURRENT (`src/server/services/placement-service.ts:666-673`)**: `submitApplicationService` only checks `profile.isEligible` and `(profile.openDiscrepancyCount ?? 0) > 0`; a student whose `academicVerificationStatus === 'pending'` or `'needs_revision'` (with 0 discrepancy rows yet created) can still submit applications!
   - **PLANNED**: An officer (or department-scoped coordinator) verifies each student's academic records against the college ledger, uploaded transcripts, and affiliated credentials. A student cannot apply to **any** drive unless `academicVerificationStatus === 'verified'` AND `openDiscrepancyCount === 0` AND all drive-required eligibility/policy checks pass at submission time (frozen into an immutable `eligibility_snapshot`). Profile edits affecting academic fields immediately re-reconcile against the ledger and lock applications until re-verified.

2. **Officer Verifies and Releases Applicants for Each Drive (`staff` Officer)**
   - **CURRENT (`src/server/services/verification-ledger-service.ts:1168-1275`, `src/server/repositories/placement-repository.ts:2495-2568`)**: `drive_roster_signoffs` records a snapshot checksum (`lockedForHr`), **but** `listApplications` and `GET /api/applications/:id` never join or check `drive_roster_signoffs` or any `releasedToRecruiterAt` flag—so recruiters immediately see un-released and even unverified applicants.
   - **PLANNED**: For each drive, a Campus Placement Officer verifies the applicant roster against academic standing, blocking discrepancies, and placement tier policy, signs off the drive roster (`lockedForHr`), and explicitly releases verified applicants (`applications.releasedToRecruiterAt IS NOT NULL`). Prior to release, applications remain visible only to the student and Placement Cell.

3. **Recruiter Acts Only on Released Applicants of Its Own Company (`recruiter`)**
   - **CURRENT (`src/server/services/placement-service.ts:1905-1910`, `src/server/routes/api.ts:951-986`)**: Recruiters hold `company:manage`, see unreleased applicants across their company, and `downloadStudentDocumentService` grants recruiters document access whenever `employerSharingOptIn` is `true` (default `true`!) even without an application.
   - **PLANNED**: Recruiters cannot self-create unapproved companies (`company:manage` removed) and can view applications, download drive resumes/dossiers, advance interview stages, schedule/complete rounds, submit feedback, or issue online offers **exclusively** for **released applicants belonging to their own company's drives**.
