# ADR 0005: Single Outcome Source (`placed` Derived Solely From Accepted Offer)

## Status
Accepted (`PLANNED` — Phase 1)

## Context
- **CURRENT (`src/db/schema.ts:52-61`, `src/server/services/placement-service.ts:762, 1471`, `src/server/repositories/placement-repository.ts:2994-3004`)**:
  - `application_status` includes `'accepted'` as a stage status that any `Staff`/`Recruiter`/`Admin` can set directly via `PATCH /api/applications/:id` or `POST /api/applications/bulk-status` without any corresponding row in `offers`.
  - Meanwhile, `placement-repository.ts:3001` sets `applications.status = 'rejected'` whenever a student declines an offer—falsely recording a declined offer as an employer rejection.
  - `offers` lacks `expires_at` and `offer_source`, and `respondOfferService` neither blocks updates on already accepted/declined/expired offers nor guards non-student callers.

## Decision
Establish **`offers.status === 'accepted'` as the single source of truth** for student placement outcomes:
1. **Remove Application `'accepted'` Status**:
   - `application_status` becomes `submitted | under_review | shortlisted | in_rounds | offer_extended | placed | rejected | withdrawn`.
2. **`placed` Is Strictly Derived / System-Driven**:
   - No HTTP endpoint (`PATCH /applications/:id`, `POST /applications/bulk-status`) may accept `'placed'` as a manual target status (`400/403` rejected).
   - `applications.status` transitions to `'placed'` **only inside the atomic transaction** where `offers.status` transitions from `'pending'` to `'accepted'` (whether accepted by the student before `expires_at` or finalized via `officer_recorded` offline offer).
3. **Declining or Expiring an Offer Does Not Forge Rejection**:
   - Declining a pending offer transitions `offers.status = 'declined'` and closes eligibility cleanly without overwriting `applications.status` to `'rejected'`.
4. **Offline Offers (`officer_recorded`)**:
   - Campus Placement Officers (`staff` with `assignedDepartment === null`) can record verified offline/direct campus offers tagged `offer_source = 'officer_recorded'` so every placed student still has an authoritative `offers` row.
5. **Offer Expiry & Immutability**:
   - Every offer has `expires_at NOT NULL`. Expired offers transition cleanly to `'expired'`, and `'accepted' | 'declined' | 'expired'` are immutable terminals.

## Consequences
- Eliminates split-brain mismatches between policy tier checks (`policy-engine.ts`, which queries `offers.status = 'accepted'`) and application funnel dashboards.
- Requires numbered Drizzle enum/column migration (`PH1-002`, `PH1-004`).
