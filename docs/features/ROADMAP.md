# Feature Specification: Student Placement Roadmap (`CURRENT` R1–R3 Shipped; Infra `PLANNED`)

> **Status**: **R1 (Backend Engine + API), R2 (Student Roadmap UI), and R3 (AI Consent Gate, Feedback-Tag Gap Ingestion, Officer Queue & Anonymized Cohort Readiness, Recruiter Verified Prep Skills) IMPLEMENTED (`CURRENT`)**; `data_origin` provenance tags & numbered `drizzle/` migration consolidation remain **`PLANNED`** (`PH1-001` / `PH5-001`).
> **Provenance Rule (`docs/security/AI_RULES.md` Rule 5)**: Verified shipped code is tagged **`CURRENT (<path>)`**. Remaining infra extensions are tagged **`PLANNED`**.

---

## 1. Purpose & Product Principles (`CURRENT`)

1. **Milestone-Based Execution, Not Chat (`CURRENT` — `src/pages/RoadmapPage.tsx`, `/roadmap`)**:
   - Exposes a dedicated top-level student workspace tab, **`Roadmap`** (`/roadmap`), complementing the mentor chat (`src/pages/PlacementGuidancePage.tsx`).
   - Students work through structured, time-bound milestones grouped into four placement phases (**Foundations → Build → Prove → Apply**).
2. **Deterministic Rule Engine Owns the Gaps; AI Only Refines (`CURRENT` — `src/server/services/roadmap-service.ts`)**:
   - A server-side deterministic gap engine (`buildRoadmapBlueprint`, `generateMyRoadmapService`) evaluates student profile/skills, projects, documents, achievements, target/bookmarked drives, released interview feedback tags, and deadlines to compute prioritized skill gaps capped at `MAX_ACTIVE_MILESTONES = 12` and bounded by `hoursPerWeek`. Works with zero AI calls.
   - Optional Gemini refinement (`@google/genai`) runs **only** when `privacy_consents.ai_processing_opt_in === true`, receives **only** skill names, gap priorities, deadlines, and `hoursPerWeek` (zero name, USN, email, phone, or CGPA), validates strict JSON (`aiRoadmapOutputSchema`) + known skill vocabulary, and falls back to deterministic rules when opted out, unconfigured, or invalid.
3. **Trust & Gatekeeper Alignment (`CURRENT`)**:
   - The student roadmap is a private coaching surface, never a public score or peer leaderboard.
   - Submitted external evidence links are classified against `ALLOWED_RESOURCE_DOMAINS` (`self_claimed` if allowlisted, `unverified` otherwise).
   - **Officers & Department Coordinators (`CURRENT` — `/verifications`, `/placement-roster`, `roadmap:verify`)**: See anonymized department-grouped cohort readiness aggregates (without student rankings, names, or USNs) and a dedicated **Milestone Proofs** verification tab for `milestone_evidence` (with optional skill promotion into the student's verified profile + audit trail).
   - **Recruiters (`CURRENT` — `src/pages/TalentDirectoryPage.tsx`)**: See **Verified Prep Skills** only (`verifiedPrepSkills` backed by officer-verified `milestone_evidence`) on opted-in/released dossiers, never roadmap versions, skipped/blocked milestones, effort hours, or feedback from other companies.

---

## 2. Design System Alignment & UI Specification (`CURRENT`)

All Roadmap views reuse existing Placify primitives, composites, templates, layout grids, and CSS custom properties (`CURRENT` `src/index.css`, `src/components/primitives/`, `src/components/composites/`, `src/components/templates/`).

### Navigation Entry (`CURRENT` — `src/components/templates/WorkspaceShellTemplate.tsx`, `src/App.tsx`)
- **`NAV_ENTRIES`**: Includes the `student`-only navigation entry `{ to: '/roadmap', label: 'Roadmap', mobileLabel: 'Roadmap', icon: Compass }` routed to `RoadmapPage` (`src/pages/RoadmapPage.tsx`).

### Page Layout & Component Mapping (`CURRENT` — `src/pages/RoadmapPage.tsx`)

Uses `PageHeader` + responsive `lg:grid-cols-12` layout (`lg:col-span-8` Main Timeline + `lg:col-span-4` Right Rail), tested across `390px`, `768px`, `1440px`, and `1920px`:

#### A. Header Band (`CURRENT`)
- **Editable Target Label, Role, Practice Level & Drive Selector**: Target label input, `Targeted role` (`full_stack | backend_swe | data_ml | cloud_devops | embedded_core | product_analytics`), `Practice level` (`beginner | intermediate | interview_ready`), target drive dropdown, `hoursPerWeek` budget, and a live `"Tailored to your profile"` strip summarizing department, CGPA, active backlogs, academic verification status, verified projects, achievements, and completed interviews.
- **Consent & Status States**: Empty state (`Generate my roadmap` CTA), loading skeletons, error recovery state, DPDP `aiProcessingOptIn: false` notice (`Alert` linking to `/privacy` while keeping deterministic planning active and disabling external YouTube Search grounding), and explicit fallback notice when deterministic rules run.
- **Primary Action**: `Replan` button generating a proposed diff (`proposalToken`) without mutating the saved plan.

#### B. Main Column (`lg:col-span-8`): Vertical Milestone Timeline (`CURRENT`)
- **Phase Filter / Jump**: Phase filter (`All Phases`, `Foundations`, `Build`, `Prove`, `Apply`), plus active milestone count (`<= 12`).
- **Phase Groups**: Ordered sections rendered via vertical timeline rail containing `SurfaceCard` cards:
  1. **Foundations** (core concepts, academic blocker clearance, baseline CS/branch fundamentals)
  2. **Build** (hands-on projects, schema/system artifacts, coding drills)
  3. **Prove** (officer-verifiable evidence, mock assessments, certifications)
  4. **Apply** (drive-specific readiness checklists, dossier completeness, interview round prep)
- **Milestone Card Anatomy (`SurfaceCard`)**:
  - **Header Row**: Milestone heading, status badge (`not_started`, `in_progress`, `done`, `blocked`, `skipped`), and status control.
  - **"Because" Provenance Line**: Callout naming the exact source record (`skill_gap`, `drive_requirement`, `feedback_tag` from released interview feedback, or `event`).
  - **Checklist Tasks**: Interactive checkboxes persisting completion state + timestamps via `PATCH /api/roadmap/milestones/:id`.
  - **Curated & Grounded Video Courses**: Top-reviewed YouTube course/channel cards with `"Find fresh videos"` button (`POST /api/roadmap/milestones/:id/videos`, gated on `aiProcessingOptIn`).
  - **Add Proof Action**: Modal workflow (`POST /api/roadmap/milestones/:id/evidence`) to submit allowlisted URLs, notes, or certificates into `milestone_evidence` for placement cell review.

#### C. Right Rail (`lg:col-span-4`): Next-Up Queue, Activity Log & Skills Matrix (`CURRENT`)
Stacked `SurfaceCard` modules:
1. **Next-Up Focus Queue**: Highlights prioritized uncompleted tasks across active milestones with quick completion.
2. **Completed & Activity Log**: Timestamped `roadmap_activity_logs` recording task completions/reopenings, milestone status transitions, proof submissions, and grounded video lookups.
3. **Skills & Readiness Snapshot**: Shows verified profile signals, target gaps, and deadlines.

#### D. Replan Diff View Modal (`CURRENT`)
Clicking **`Replan`** opens a wide modal comparing the current version vs proposed draft (`added`, `changed`, `removed` milestones, weekly hour realism check, and `Accept Plan Update` / `Discard Draft` actions backed by atomic `proposalToken` verification in `POST /api/roadmap/:id/accept`).

#### E. Officer & Recruiter Views (`CURRENT`)
- **Officer Milestone Verification Queue (`src/pages/VerificationsPage.tsx`)**:
  - Dedicated **Milestone Proofs** tab listing pending and reviewed `milestone_evidence` items (`GET /api/roadmap/verifications`, scoped to the coordinator's department for non-campus-officer staff).
  - Officers can **Approve (`verified`)** or **Flag (`unverified`)** proofs (`PATCH /api/roadmap/evidence/:id/verify`), optionally specifying `promoteSkill` to append a verified skill onto `students.skills` and record a `MILESTONE_EVIDENCE_VERIFIED` audit log.
- **Officer Anonymized Cohort Readiness (`src/pages/PlacementRosterPage.tsx`)**:
  - Department-grouped `KpiMetricTile` + aggregate readiness summary (`GET /api/roadmap/cohort-readiness`) displaying active roadmaps, average milestone completion %, pending evidence count, and top recurring department skill/feedback gaps with **zero peer rankings, zero student names, and zero USNs**.
- **Recruiter Verified Prep Skills (`src/pages/TalentDirectoryPage.tsx`)**:
  - Opted-in talent dossiers (`/api/talent`) surface `verifiedPrepSkills` (skill/title + verification timestamp) backed strictly by officer-verified `milestone_evidence`, without exposing roadmap plans, effort hours, skipped milestones, or feedback lines from competing companies.

### Design Token Reference (`CURRENT` `src/index.css:16-243`)
| Element | Light / Dark Token (`CURRENT`) | Usage in Roadmap (`CURRENT`) |
| :--- | :--- | :--- |
| Primary cards / timeline items | `.glass-card`, `--glass`, `--line`, `--radius-lg` (`1.25rem`) | Milestone cards, Skills Matrix, Deadlines |
| Emphasized action card | `.panel`, `--glass2`, `--line-strong` | Next-Up card, Diff Modal (`glass-popover`) |
| Primary / Accent CTA | `--acc` (`#1d4ed8` / `#60a5fa`), `--btn-grad`, `--on` | `Replan`, `Accept`, progress bar fill |
| Verified / Done states | `--ok`, `--success-surface`, `--success-border` | Verified skill badges, `done` milestones, `Added` diff |
| Self-claimed / Unverified / Changed | `--warn`, `--warning-surface`, `--warning-border` | `Unverified` link warning, `Changed` diff, `self_claimed` proof |
| Blocked / Missing / Removed | `--bad`, `--error-surface`, `--error-border` | `blocked` milestones, overdue due dates, `Removed` diff |
| Typography | `--font-display`, `--font-sans`, `--font-mono` (`tabular-nums`) | Milestone effort hours, dates, readiness %, counts |

---

## 3. Functional Architecture (`CURRENT`)

### 3.1 Inputs (`CURRENT`)
1. **Verified Student Profile & Portfolio (`CURRENT` `src/db/schema.ts`)**:
   - `students`: `department`, `graduationYear`, `cgpa`, `activeBacklogs`, `academicVerificationStatus`, `openDiscrepancyCount`, `skills[]`.
   - `student_projects`, `student_achievements`, and `student_documents` verification states (`verified` vs `pending` / `needs_revision`).
2. **Canonical Skill & Role Catalog (`CURRENT` — `src/server/services/roadmap-service.ts`, `src/server/services/roadmap-videos.ts`)**:
   - Role tracks (`full_stack`, `backend_swe`, `data_ml`, `cloud_devops`, `embedded_core`, `product_analytics`), practice levels (`beginner`, `intermediate`, `interview_ready`), canonical skill matching, and curated high-review educational YouTube catalogs.
3. **Saved & Target Drives (`CURRENT` `drives`, `drive_bookmarks`, `applications`)**:
   - Active target drive or bookmarked/applied drives (`requiredSkills[]`, `minCgpa`, `applicationDeadline`, `selectionRounds`).
4. **Released Interview Feedback Tags (`CURRENT` `interviews.releasedTags`, `interviews.feedbackReleasedAt`)**:
   - Only officer-moderated / interviewer-released `releasedTags` on `interviews` (never raw `interview_scorecards` ratings or private interviewer notes) feed directly into deterministic `feedback_tag` milestones during roadmap generation.
5. **Placement Calendar (`CURRENT` `interviews`, `drives`, `announcements`)**:
   - Scheduled interview dates and upcoming drive application deadlines.
6. **Student Capacity & Consent (`CURRENT`)**: `hoursPerWeek` (`2..40`, default `8`) and `privacy_consents.ai_processing_opt_in`.

### 3.2 Two-Stage Generation Pipeline: Deterministic Gap Engine → Consent-Gated AI (`CURRENT`)

```text
[Profile + Verified Evidence + Target Drives + Released Feedback Tags + Calendar + hoursPerWeek]
                                      │
                                      ▼
               ┌──────────────────────────────────────────────┐
               │ 1. DETERMINISTIC GAP ENGINE (No LLM)         │
               │ • Computes missing/targeted track skills     │
               │ • Maps released interview feedback_tags      │
               │ • Checks academic/verification blockers      │
               │ • Adapts depth by practiceLevel              │
               │ • Enforces 12-milestone & hours/week budget  │
               └──────────────────────────────────────────────┘
                                      │
                        Structured GapList (Zero PII)
                                      │
                 ┌────────────────────┴────────────────────┐
                 │ ai_processing_opt_in === true           │ ai_processing_opt_in === false
                 │ AND Gemini available                    │ OR Gemini down / unconfigured
                 ▼                                         ▼
  ┌──────────────────────────────┐          ┌──────────────────────────────┐
  │ 2a. GEMINI PLAN SYNTHESIZER  │          │ 2b. DETERMINISTIC FALLBACK   │
  │ • Refines titles, tasks,     │          │ • Curated phase templates &  │
  │   summaries with strict JSON │          │   allowlisted/curated links  │
  │ • Zero PII in prompt         │          └──────────────────────────────┘
  │ • Zod validated; invalid =>  │
  │   clean deterministic fallback │
  └──────────────────────────────┘
                 │                                         │
                 └────────────────────┬────────────────────┘
                                      ▼
               ┌──────────────────────────────────────────────┐
               │ 3. DIFF PROPOSAL / VERSION PERSISTENCE       │
               │ • Version 1 persisted immediately (201)      │
               │ • Subsequent plans return signed diff (200)  │
               │   requiring explicit student Accept (409 on  │
               │   stale/replayed proposalToken)              │
               └──────────────────────────────────────────────┘
```

### 3.3 Trust Boundary & Evidence Verification (`CURRENT`)
- **Rule**: Roadmap generation and Gemini refinement **never** mutate `students.skills`, `students.academicVerificationStatus`, `student_projects.verificationStatus`, or `student_achievements.verificationStatus`.
- **Add Proof & Officer Verification Workflow**:
  1. Student submits proof via `POST /api/roadmap/milestones/:id/evidence` (allowlisted domains marked `self_claimed`, unknown domains marked `unverified`, unsafe URL schemes rejected with `400`).
  2. Officers / scoped Department Coordinators review pending items via `GET /api/roadmap/verifications`.
  3. Officer approves (`trust = 'verified'`) or flags (`trust = 'unverified'`) via `PATCH /api/roadmap/evidence/:id/verify` (`roadmap:verify`), optionally promoting `promoteSkill` onto the student's verified skill set and writing `MILESTONE_EVIDENCE_VERIFIED` to `audit_logs`.
  4. Approved proofs appear as `verifiedPrepSkills` on opted-in recruiter dossiers (`GET /api/talent`).

### 3.4 Resource Allowlist & Caps (`CURRENT`)
- Curated allowlist (`ALLOWED_RESOURCE_DOMAINS`) covers approved technical documentation and learning platforms (`youtube.com`, `youtu.be`, `developer.mozilla.org`, `postgresql.org`, `react.dev`, `typescriptlang.org`, `nptel.ac.in`, `swayam.gov.in`, `leetcode.com`, `neetcode.io`, `cp-algorithms.com`, `ocw.mit.edu`, `github.com`, etc.).
- Active milestones are capped at **12** per active roadmap version.
- Cohort readiness (`GET /api/roadmap/cohort-readiness`) exposes department aggregates only — **no peer rankings, percentiles, or leaderboards**.

---

## 4. Shipped Data Model (`CURRENT` — `src/db/roadmap-schema.ts`, `src/db/roadmap-ddl.ts`)

All 8 additive Roadmap tables are defined in `src/db/roadmap-schema.ts` and created via `src/db/roadmap-ddl.ts` (invoked from `src/db/bootstrap.ts`):

1. **`roadmaps`**: `(id, student_id, target_label, target_role, practice_level, profile_snapshot_summary, target_drive_id nullable, hours_per_week, status active|archived, created_at)`
2. **`roadmap_versions`**: `(id, roadmap_id, version, generated_by rules|ai, created_at, summary)` with `UNIQUE (roadmap_id, version)`
3. **`milestones`**: `(id, roadmap_version_id, phase foundations|build|prove|apply, title, description, effort_hours, due_date, status not_started|in_progress|done|blocked|skipped, completed_at nullable, position)`
4. **`milestone_tasks`**: `(id, milestone_id, text, done, completed_at nullable)`
5. **`milestone_sources`**: `(id, milestone_id, source_type skill_gap|drive_requirement|feedback_tag|event, source_ref, label)`
6. **`milestone_evidence`**: `(id, milestone_id, kind link|certificate|note, url_or_text, trust self_claimed|pending_verification|verified|unverified, created_at)`
7. **`milestone_resources`**: `(id, milestone_id, title, channel_name, url, resource_type youtube_course|youtube_channel|docs, review_highlight, origin curated|search_grounded, created_at)`
8. **`roadmap_activity_logs`**: `(id, roadmap_id, milestone_id nullable, milestone_title, task_id nullable, event_type task_completed|task_reopened|milestone_completed|milestone_status_changed|proof_added|videos_grounded, summary, created_at)`

```mermaid
erDiagram
    students ||--o{ roadmaps : "owns active roadmap"
    roadmaps ||--o{ roadmap_versions : "version snapshots"
    roadmaps ||--o{ roadmap_activity_logs : "timestamped execution log"
    roadmap_versions ||--o{ milestones : "max 12 active"
    milestones ||--o{ milestone_tasks : "checklist items"
    milestones ||--o{ milestone_sources : "because provenance"
    milestones ||--o{ milestone_evidence : "proof submissions"
    milestones ||--o{ milestone_resources : "curated + grounded YouTube courses"
```

---

## 5. API Contracts (`CURRENT` Shipped vs `PLANNED` Infra)

### 5.1 Shipped Roadmap REST Endpoints (`CURRENT` — `src/server/routes/roadmap.ts`, mounted at `/api/roadmap`)

| Method & Path | Access Control (`CURRENT`) | Behavior |
| :--- | :--- | :--- |
| `GET /api/roadmap` | `requireAuth` + `student` own only | Returns `{ roadmap, currentVersion, milestones, versions, activityLogs, nextUpTasks, profileSignals }` (`null` roadmap when not yet generated). |
| `POST /api/roadmap/generate` | `requireAuth` + `student` own only | Evaluates multi-signal student profile (`academics`, skills, projects, achievements, released interview `feedback_tag` signals, `targetRole`, `practiceLevel`), gates optional Gemini synthesis on `privacy_consents.ai_processing_opt_in` (falling back cleanly to `'rules'` when opted out), attaches top-reviewed YouTube resources, and either creates `version 1` (`201`) or returns a non-destructive diff + `proposalToken` (`200`). |
| `POST /api/roadmap/:id/accept` | `requireAuth` + `student` own only | Validates `proposalToken` (returning `409 Conflict` if replayed/stale) and promotes the proposed version atomically. |
| `PATCH /api/roadmap/milestones/:id` | `requireAuth` + `student` own only | Updates milestone `status`, `dueDate`, and/or `tasks[]` completion checkboxes, sets `completedAt` timestamps, and appends `roadmap_activity_logs` entries after verifying ownership (`403` cross-student). |
| `POST /api/roadmap/milestones/:id/evidence` | `requireAuth` + `student` own only | Validates safe URLs/notes, classifies allowlisted links/notes/certificates as `self_claimed` and non-allowlisted links as `unverified`, rejecting unsafe schemes (`400`), and records a `proof_added` activity entry. |
| `POST /api/roadmap/milestones/:id/videos` | `requireAuth` + `student` own only | Enforces `privacy_consents.ai_processing_opt_in === true` (`403` when opted out), runs zero-PII Gemini Search grounding (`tools: [{ googleSearch: {} }]`) with curated YouTube catalog fallback to persist and return top-reviewed YouTube courses/channels on the milestone (`403` cross-student). |
| `GET /api/roadmap/verifications` | `requirePermission('roadmap:verify')` | Lists milestone proof submissions for Officers & Department Coordinators (automatically scoped to coordinator department). |
| `PATCH /api/roadmap/evidence/:id/verify` | `requirePermission('roadmap:verify')` | Verifies (`verified`) or flags (`unverified`) a student's milestone proof, enforces coordinator department scoping, optionally promotes `promoteSkill` to verified skills, and writes `MILESTONE_EVIDENCE_VERIFIED` audit entry. |
| `GET /api/roadmap/cohort-readiness` | `requirePermission('roadmap:verify')` | Returns anonymized department-level active roadmap counts, average milestone completion %, pending evidence count, and top recurring gap categories (`zero` student names, USNs, or peer rankings). |

### 5.2 Remaining Infrastructure Work (`PLANNED`)

- `PH1-001` / `PH5-001`: Add `data_origin` columns across tables and consolidate `roadmap-ddl.ts` + `bootstrap.ts` into numbered `drizzle/` migrations.

---

## 6. AI Safety & Privacy Guarantees (`CURRENT` — `src/server/services/roadmap-service.ts`, `src/server/services/roadmap-videos.ts`)

1. **DPDP AI Consent Enforcement (`CURRENT`)**: `generateMyRoadmapService` checks `aiProcessingOptIn` before calling Gemini (automatically falling back to `generated_by = 'rules'` when opted out), and `refreshMilestoneVideosService` rejects Search-grounded video discovery with `403` when `aiProcessingOptIn` is `false`.
2. **Zero-PII Prompt Payload (`CURRENT`)**: Gemini prompt payload contains strictly skill names, gap priorities, deadlines, and `hoursPerWeek` — never student name, USN, email, phone, or CGPA.
3. **Strict Schema & Skill Grounding (`CURRENT`)**: AI output is validated against `aiRoadmapOutputSchema`; malformed JSON, timeouts, or absent `GEMINI_API_KEY` automatically fall back to the deterministic rules engine (`generated_by = 'rules'`).
4. **Untrusted Free-Text & Domain Allowlist (`CURRENT`)**: Resource links outside `ALLOWED_RESOURCE_DOMAINS` are marked `trust = 'unverified'`, and `javascript:` / unsafe URL schemes are rejected (`400 Bad Request`).

---

## 7. Implementation Status Checklist

- [x] **R1 Backend Engine, Personalization, Videos & Tracking (`CURRENT`)**: All 8 roadmap tables (`roadmaps`, `roadmap_versions`, `milestones`, `milestone_tasks`, `milestone_sources`, `milestone_evidence`, `milestone_resources`, `roadmap_activity_logs`), multi-signal gap engine (`academics`, `achievements`, `interviews`, `targetRole`, `practiceLevel`), curated + Search-grounded YouTube courses (`src/server/services/roadmap-videos.ts`), completion timestamps + activity logging, and `/api/roadmap*` tests (`tests/roadmap.test.ts`).
- [x] **R2 Student Roadmap UI (`CURRENT`)**: Top-level `Roadmap` student navigation (`/roadmap`, `src/pages/RoadmapPage.tsx`), targeted role & practice level selectors, profile baseline summary, phase timeline, curated/grounded YouTube video course cards + `"Find fresh videos"`, Next-Up task queue, Completed & Activity Log, Diff Modal (`Accept` / `Discard`), and component tests (`tests/roadmap-page.test.tsx`).
- [x] **R3 Consent Gate, Feedback Tags, Officer Verification & Recruiter Prep Skills (`CURRENT`)**: `aiProcessingOptIn` enforcement in `roadmap-service.ts` + `RoadmapPage.tsx`, released interview `feedback_tag` gap ingestion, Officer Milestone Proofs queue (`VerificationsPage.tsx` + `GET/PATCH /api/roadmap/verifications|evidence/:id/verify`), anonymized cohort readiness (`PlacementRosterPage.tsx` + `GET /api/roadmap/cohort-readiness`), and Recruiter `verifiedPrepSkills` on `/api/talent` dossiers (`TalentDirectoryPage.tsx`).
- [ ] **Infrastructure Consolidation (`PLANNED`)**: Linked under `PH1-001` & `PH5-001` (`data_origin` provenance tagging and numbered `drizzle/` migration consolidation).
