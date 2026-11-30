# Placify Structured Interview Feedback & Appeals

> **Tagging Convention**: Every statement is tagged **`CURRENT (<path>)`** or **`PLANNED`**.

---

## 1. Current Shipped Architecture (`CURRENT`)

- **Scorecard Storage (`src/db/schema.ts`)**: `interview_scorecards` stores `technicalScore` (1–5), `problemSolvingScore` (1–5), `communicationScore` (1–5), `overallRecommendation` (`strong_hire | hire | hold | no_hire`), evaluator `feedbackSummary`, plus sanitized candidate-facing fields (`releasedFeedbackTags`, `studentVisibleSummary`, `feedbackReleaseStatus`, `feedbackReleasedAt`).
- **Strict Student Scorecard Isolation (`src/server/repositories/operations-repository.ts`, `src/server/services/placement-service.ts`)**:
  - `GET /api/interviews` calls `listInterviews({ hideScorecard: user.role === 'student' })`, setting **`scorecard: null`** on every student response so raw internal scores, hiring committee notes, and `overallRecommendation` never leak to candidates.
  - Students only receive `releasedFeedback: { releasedTags, studentVisibleSummary, releasedAt }` once explicitly released.

---

## 2. Released Prep Feedback & Appeals (`CURRENT`)

### A. Constructive Prep Tag Release (`PATCH /api/interviews/:id/release-feedback`)
- Restricted to owning-company `recruiter`, Campus Placement Officers (`staff` with `assignedDepartment === null`), and `admin` — explicitly **blocking Department Coordinators** (`403 Forbidden`).
- Requires an existing saved interview scorecard (`400 Bad Request` otherwise).
- Publishes `releasedTags` and `studentVisibleSummary` (`ReleasedInterviewFeedback`), dispatches a student notification (`Interview Prep Tags Released`), and writes `INTERVIEW_FEEDBACK_RELEASED` to `audit_logs`.

### B. Direct Integration with Student Milestone Roadmap (`src/server/services/roadmap-service.ts`)
- Released `releasedTags` from completed interviews are automatically ingested as **`feedback_tag`** sources inside `POST /api/roadmap/generate`.
- Targeted remedial milestones appear with clear `"Because ..."` explanations citing the released tag (`Distributed Caching`, `SQL Indexing`, `System Design`) while keeping internal evaluator scores completely private.

### C. Student Feedback Appeals (`POST /api/interviews/:id/appeal` & `PATCH /api/interviews/appeals/:id`)
1. Students submit an appeal reason (`min 12 chars`) on `POST /api/interviews/:id/appeal` (`feedback_appeals` table), writing `FEEDBACK_APPEAL_SUBMITTED` to `audit_logs`.
2. Campus Placement Officers (`staff` with `assignedDepartment === null`) or `admin` review appeals alongside internal scorecard details and resolve them via `PATCH /api/interviews/appeals/:id` (`resolved_accepted | resolved_dismissed`, `officerNote`), writing `FEEDBACK_APPEAL_RESOLVED` and notifying the student.
3. Department Coordinators are explicitly blocked (`403 Forbidden`) from adjudicating feedback appeals.

---

## 3. Future Extensions (`PLANNED`)

- **Automated Moderation Dictionary & Time-Window Cutoff**: Automated regex/policy filter rejecting protected-attribute phrasing prior to release, plus configurable post-round appeal submission deadline (`72` hours).
- **Round Result Sub-Resource (`round_results`)**: Separating multi-panel per-round decisions cleanly from legacy interview slots (`PH4-002`).
