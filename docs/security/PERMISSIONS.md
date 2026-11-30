# Placify Permissions Matrix (`CURRENT` vs `PLANNED`)

> Sources inspected for **`CURRENT`**:
> - `src/contracts/enums.ts:218-411` (`PERMISSIONS`, `ROLE_PERMISSIONS`, `isCampusPlacementOfficer`, `isDepartmentCoordinator`)
> - `src/server/routes/api.ts:206-2307` (route middleware `requireAuth` vs `requirePermission`)
> - `src/server/services/placement-service.ts` (2424 lines) & `src/server/services/verification-ledger-service.ts` (1904 lines)
> - `src/server/repositories/placement-repository.ts` & `src/server/repositories/operations-repository.ts`

---

## 1. Role × Resource × Action Matrix

Legend:
- `YES` = allowed globally across scope
- `OWN` = strictly scoped to actor's own student/user records
- `COMP` = scoped to actor's verified `companyId` / `companyName`
- `COMP+REL` = scoped to actor's verified company **AND** officer-released applicants only
- `DEPT` = `staff` with `assignedDepartment !== null` restricted to that department
- `OFFICER` = `staff` with `assignedDepartment === null` (Campus Placement Officer)
- `OFFLINE` = officer-recorded offline/direct offers (`offerSource = 'officer_recorded'`)
- `NO` = denied (`403 Forbidden`)

| Resource | Action | Student (`CURRENT` / `PLANNED`) | Recruiter (`CURRENT` / `PLANNED`) | Staff Officer (`CURRENT` / `PLANNED`) | Dept Coordinator (`CURRENT` / `PLANNED`) | Admin (`CURRENT` / `PLANNED`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Users / Accounts** | Approve, suspend, change role (`user:manage`) | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` (may onboard recruiters in **PLANNED** scoped flow) | `NO` / `NO` | `YES` / `YES` |
| **Platform Settings / UX Feedback** | Toggle feature flags, manage feedback (`platform:manage`) | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `YES` / `YES` |
| **Policies & Waivers** | Read rules (`policy:read`) | `YES` / `YES` | `YES` / `YES` | `YES` / `YES` | `YES` / `YES` | `YES` / `YES` |
| **Policies & Waivers** | Edit policy / grant waivers (`policy:manage`) | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `YES` / `YES` |
| **Partner Companies** | Read directory (`company:read`) | `NO` (`drive:read` only) / `NO` | `YES` / `COMP` | `YES` / `YES` | `YES` / `YES` | `YES` / `YES` |
| **Partner Companies** | Create / edit company (`company:manage`) | `NO` / `NO` | `YES` / **`NO`** | `YES` / `YES` | `YES` (in `ROLE_PERMISSIONS`) / **`NO`** | `YES` / `YES` (governance) |
| **Company Outreach** | Read & manage outreach (`outreach:*`) | `NO` / `NO` | `NO` / `NO` | `YES` / `YES` | Blocked in service (`placement-service.ts:2327`) / `NO` | `YES` / `NO` (governance read-only or `NO`) |
| **Placement Drives** | Read & bookmark (`drive:read`) | `YES` / `YES` | `YES` / `YES` (company-filtered edit, public open view) | `YES` / `YES` | `YES` / `YES` | `YES` / `YES` |
| **Placement Drives** | Create / edit drive (`drive:write`) | `NO` / `NO` | `COMP` / `COMP` (for onboarded company only) | `YES` / `YES` | Blocked in service (`placement-service.ts:448`) / `NO` | `YES` / **`NO`** |
| **Student Profile / Portfolio** | Read & update own (`student:*_own`, `portfolio:manage_own`) | `OWN` / `OWN` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` |
| **Student Documents** | Download resume / transcript (`GET /students/:id/documents/:docType`) | `OWN` / `OWN` | `COMP` if `employerSharingOptIn` OR applied (`placement-service.ts:2077`) / `COMP+REL` | `YES` / `YES` | `DEPT` / `DEPT` | `YES` / `NO` |
| **Verification Ledger & Portfolio** | Verify academic records, projects, achievements (`portfolio:verify`, `verification:ledger_sync`) | `NO` (reads own discrepancies only) / `NO` | `NO` / `NO` | `YES` / `YES` | `DEPT` / `DEPT` | `YES` / `NO` |
| **HR Roster Release** | View & sign off verified roster (`roster:signoff`) | `NO` / `NO` | `NO` / `NO` | `YES` / `YES` | **Blocked in `signoffDriveHrRosterService`** (`403`) | `YES` / `NO` |
| **Talent Directory** | Browse dossiers / shortlists / invites (`talent:read`) | `NO` (`GET /invites` own via `drive:read`) / `NO` | `COMP` (`employerSharingOptIn === true` strict) | `YES` / `YES` | `YES` / `DEPT` | `YES` / `NO` |
| **Applications** | Apply & withdraw (`application:create`, `application:withdraw`) | `OWN` (`needs_revision` & discrepancies blocked) / `OWN` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` |
| **Applications** | Read applications (`GET /applications`, `/:id`, `.csv`) | `OWN` / `OWN` | `COMP` (`COMP+REL` deferred) | `YES` / `YES` | **Blocked in `listApplicationsService`/`getApplicationDetailService`** (`403`) | `YES` / `YES` |
| **Applications** | Move stages (`application:update_status`, `application:bulk_manage`) | `NO` / `NO` | `COMP` (transition state machine enforced) | `YES` (transition state machine enforced) | Blocked in service (`403`) | `YES` / `NO` |
| **Interviews / Rounds** | Read schedule (`interview:read_own`) | `OWN` (`scorecard: null`; sees `releasedFeedback` & `appeal` only) | `COMP` / `COMP` | `YES` / `YES` | `DEPT` / `DEPT` | `YES` / `YES` |
| **Interviews / Rounds** | Student confirm / request reschedule (`PATCH /interviews/:id`) | `OWN` (max 1 per round, `>= cutoffHours`, blocks terminal rounds) | `COMP` | `YES` | Blocked (`403`) | `YES` / `NO` |
| **Interviews / Rounds** | Schedule / cancel / submit scorecard (`interview:manage`) | `NO` / `NO` | `COMP` | `YES` | Blocked (`403`) | `YES` / `NO` |
| **Feedback & Appeals** | Release feedback (`PATCH /interviews/:id/release-feedback`) & resolve appeals (`PATCH /interviews/appeals/:id`) | Appeal own (`POST /interviews/:id/appeal`) | `COMP` (release feedback tags) | `YES` (release feedback & resolve appeals) | **Blocked (`403`)** | `YES` |
| **Offers** | Read offers (`GET /offers`, `/:id`) | `OWN` / `OWN` | `COMP` / `COMP` | `YES` / `YES` | `DEPT` / `DEPT` | `YES` / `YES` |
| **Offers** | Issue single / bulk (`offer:issue`, `offer:bulk_issue`) | `NO` / `NO` | `COMP` | `NO` (`ROLE_PERMISSIONS.staff` omits `offer:issue`) / `OFFICER` | **Blocked in `issueOfferService`/`bulkIssueOffersService` (`403`)** | `YES` / `NO` |
| **Offers** | Extend expiry (`PATCH /api/offers/:id/extend`) | `NO` / `NO` | `COMP` | `YES` (via `offer:read` / officer path if granted; currently `offer:issue`) | **Blocked (`403`)** | `YES` |
| **Offers** | Accept / decline (`offer:respond`) | **`OWN` ONLY** (only while `pending` & unexpired; `declined` -> app `withdrawn`) | **`NO` (`403`)** | **`NO` (`403`)** | **`NO` (`403`)** | **`NO` (`403`)** |
| **Audit Logs** | Query full audit trail (`audit:read`) | `NO` / `NO` | `NO` / `NO` | `NO` (`PH5-002` scoped feed deferred) | `NO` / `NO` | `YES` / `YES` |
| **Privacy & Deletions** | Manage own consent / export / request deletion (`privacy:manage_own`) | `OWN` / `OWN` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `YES` / `OWN` |
| **Privacy & Deletions** | Review & execute deletions (`privacy:review_deletions`) | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `NO` / `NO` | `YES` / `YES` |
| **Milestone Roadmap** | Generate, replan, accept diff, tasks, submit proof (`/api/roadmap*`) | `OWN` (`src/server/routes/roadmap.ts`) | `NO` (reads `verifiedPrepSkills` on `/api/talent` dossiers only) | `YES` (`roadmap:verify`: verification queue + anonymized cohort readiness) | `DEPT` (`roadmap:verify`: dept-scoped evidence queue & cohort summary) | `YES` (`roadmap:verify`) |
| **AI Guidance & OCR** | AI coaching & OCR (`guidance:use`, OCR assist) | `OWN` (requires `aiProcessingOptIn: true`; zero name/USN in prompt) | `NO` / `NO` | `YES` on OCR (`portfolio:verify`, requires student `aiProcessingOptIn: true`) | `DEPT` (requires student `aiProcessingOptIn: true`) | `NO` / `NO` |

---

## 2. Hardening Summary & Remaining Mismatches

1. **Route-Level RBAC Coverage (`RESOLVED` — `src/server/routes/api.ts`)**:
   - Every protected API route now enforces explicit `requirePermission(...)` or `requireAnyPermission(...)` at the router layer (eliminating bare `requireAuth` bypasses on documents, achievement proofs, invites, applications, offers, notifications, announcements, deletion requests, and feedback submission).
2. **Department Coordinator Guards (`RESOLVED` — `placement-service.ts`, `verification-ledger-service.ts`)**:
   - Coordinators (`assignedDepartment !== null`) are explicitly blocked from `signoffDriveHrRosterService`, `issueOfferService`, `bulkIssueOffersService`, `extendOfferValidityService`, `releaseInterviewFeedbackService`, `resolveFeedbackAppealService`, `listApplicationsService`, and `getApplicationDetailService`, while retaining department-scoped review on `roadmap:verify` (`/api/roadmap/verifications`, `/api/roadmap/evidence/:id/verify`, `/api/roadmap/cohort-readiness`).
3. **Student-Only Offer Acceptance (`RESOLVED` — `placement-service.ts:1211-1261`)**:
   - `respondOfferService` enforces `user.role === 'student'`, ownership, `status === 'pending'`, and unexpired `expiresAt`.
4. **Scorecard Privacy & Released Feedback (`RESOLVED` — `operations-repository.ts`, `placement-service.ts`)**:
   - Students receive `scorecard: null` on interviews and only view explicitly released `releasedFeedback` prep tags/summaries plus appeal resolution records.
5. **Remaining Deferred Items (`CURRENT`)**:
   - `ROLE_PERMISSIONS.admin` retains operational permissions (`drive:write`, `offer:issue`, `application:update_status`) in `src/contracts/enums.ts` and `offer:issue` is still held by `recruiter` & `admin` (not yet split into an `officer_recorded` staff permission).
   - Recruiter application lists/downloads still filter by `companyScope` rather than a separate `applications.releasedToRecruiterAt` column gate.
   - `GET /api/audit-logs` remains admin-only (`audit:read`); `staff` does not have a dedicated drive/verification scoped audit feed yet.
