# Placify Domain Workflows & State Machines

> **Tagging Convention**: Every diagram and rule is explicitly tagged **`CURRENT (<path>)`** (verified shipped behavior) or **`PLANNED`** (deferred enhancements).

---

## 1. Application Lifecycle

### `CURRENT` (`src/contracts/enums.ts`, `src/server/services/placement-service.ts`, `src/server/repositories/placement-repository.ts`)

- **Submission Gate (`submitApplicationService`)**:
  - Blocks `academicVerificationStatus === 'needs_revision'`, `openDiscrepancyCount > 0`, and `!profile.isEligible`. *(Permits `'pending'` applications so HR Roster blocked-partition sign-off flows remain active.)*
  - Freezes an immutable `eligibilitySnapshot` (`cgpa`, `tenthPercentage`, `twelfthPercentage`, `activeBacklogs`, `academicVerificationStatus`, `openDiscrepancyCount`, `eligible`, `evaluatedAt`, `driveRules`) onto `applications.eligibility_snapshot`.
- **Deterministic Transition Matrix (`ALLOWED_APPLICATION_TRANSITIONS`)**:
  - `updateApplicationStatusService` and `bulkUpdateApplicationStatusService` reject invalid backward or post-terminal transitions (`400 Bad Request`).
  - Department Coordinators (`assignedDepartment !== null`) are blocked (`403 Forbidden`) from listing, viewing, or mutating applications.
- **Withdrawal & Offer Decline Integrity**:
  - `withdrawApplicationService` emits `APPLICATION_WITHDRAWN` into `audit_logs`.
  - Declining an offer sets `applications.status = 'withdrawn'` (never retroactively overwriting `applications.status` to `'rejected'`).

```mermaid
stateDiagram-v2
    [*] --> submitted : Student applies (needs_revision & discrepancy blocked, eligibilitySnapshot frozen)
    submitted --> under_review : Officer / Recruiter / Admin
    under_review --> shortlisted : Officer / Recruiter / Admin
    shortlisted --> interviewing : Officer / Recruiter / Admin
    interviewing --> offer_extended : Offer issued / stage updated
    offer_extended --> accepted : Owning student accepts pending non-expired offer
    offer_extended --> withdrawn : Owning student declines offer
    submitted --> rejected : Officer / Recruiter / Admin
    under_review --> rejected : Officer / Recruiter / Admin
    shortlisted --> rejected : Officer / Recruiter / Admin
    interviewing --> rejected : Officer / Recruiter / Admin
    submitted --> withdrawn : Student DELETE (audited)
    under_review --> withdrawn : Student DELETE (audited)
    shortlisted --> withdrawn : Student DELETE (audited)
    interviewing --> withdrawn : Student DELETE (audited)

    accepted --> [*]
    rejected --> [*]
    withdrawn --> [*]
```

### `PLANNED` (Recruiter Release Gate & Single Outcome Rename)

- Rename `accepted` -> `placed` (triggered solely by offer acceptance) and add `applications.releasedToRecruiterAt` release gating (`PH2-002`).

---

## 2. Interview / Selection Round Lifecycle

### `CURRENT` (`src/db/schema.ts`, `src/server/services/placement-service.ts`, `src/server/repositories/enhancements-repository.ts`)

- **Terminal State Lock**: Once an interview is `'completed'` or `'cancelled'`, subsequent `PATCH /api/interviews/:id` edits are rejected (`400 Bad Request`).
- **Bounded Student Rescheduling**:
  - Enforces **max 1 reschedule request per interview round** (`interviews.rescheduleCount < 1`).
  - Enforces configurable cutoff window **`platformSettings.interviewRescheduleCutoffHours`** (default `24` hours before `scheduledAt`, configurable via Platform Studio).
- **Scorecard Isolation, Released Prep Tags & Appeals**:
  - Submitting a scorecard (`POST /api/interviews/:id/scorecard`) marks evaluation internally; `GET /api/interviews` masks `scorecard: null` for all student responses.
  - Recruiters and Campus Placement Officers (never Department Coordinators) release sanitized prep tags and constructive summaries via `PATCH /api/interviews/:id/release-feedback`, syncing into Roadmap `feedback_tag` milestones.
  - Students can file `POST /api/interviews/:id/appeal`, adjudicated by Campus Placement Officers via `PATCH /api/interviews/appeals/:id`.

```mermaid
stateDiagram-v2
    [*] --> scheduled : Recruiter / Officer / Admin schedules round
    scheduled --> confirmed : Student confirms
    scheduled --> reschedule_requested : Student requests reschedule (max 1, >= cutoff hours)
    confirmed --> reschedule_requested : Student requests reschedule (max 1, >= cutoff hours)
    reschedule_requested --> scheduled : Recruiter / Officer / Admin updates slot
    scheduled --> completed : Scorecard saved with markCompleted (terminal)
    confirmed --> completed : Scorecard saved with markCompleted (terminal)
    scheduled --> cancelled : Recruiter / Officer / Admin cancels (terminal)
    confirmed --> cancelled : Recruiter / Officer / Admin cancels (terminal)
    reschedule_requested --> cancelled : Recruiter / Officer / Admin cancels (terminal)

    completed --> [*]
    cancelled --> [*]
```

---

## 3. Offer Lifecycle

### `CURRENT` (`src/db/schema.ts`, `src/server/services/placement-service.ts`, `src/server/repositories/placement-repository.ts`)

- **Issuance & Validity Window**:
  - Both `issueOfferService` and `bulkIssueOffersService` verify the linked application is active (never `withdrawn`, `rejected`, or `accepted`) and reject Department Coordinators (`403 Forbidden`).
  - Every issued offer computes `expiresAt` (`TIMESTAMP`) using `platformSettings.offerValidityDays` (default **`7` days**).
- **Student-Only Response & Expiry Enforcement**:
  - `respondOfferService` (`PATCH /api/offers/:id`) requires `user.role === 'student'`, verifies ownership, requires `offer.status === 'pending'`, and blocks expired offers (`expiresAt <= now`).
  - Accepting an offer runs placement tier/multiplier checks and marks the application `'accepted'`; declining an offer transitions the application cleanly to `'withdrawn'`.
- **Validity Extension (`PATCH /api/offers/:id/extend`)**:
  - Allows Campus Placement Officers, Admin, and owning company Recruiters (blocking Department Coordinators) to extend `pending` or `expired` offers by `extendDays` with a mandatory logged reason (`OFFER_VALIDITY_EXTENDED`).

```mermaid
stateDiagram-v2
    [*] --> pending : Issued on active application with expiresAt (default +7d)
    pending --> accepted : Owning student accepts before expiresAt (sets application = accepted)
    pending --> declined : Owning student declines before expiresAt (sets application = withdrawn)
    pending --> pending : Officer/Recruiter/Admin extends validity via PATCH /api/offers/:id/extend
    pending --> expired : Past expiresAt (blocked on respond until extended)

    accepted --> [*]
    declined --> [*]
```
