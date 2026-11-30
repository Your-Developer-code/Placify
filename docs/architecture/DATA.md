# Placify Data Architecture & Provenance

> **Tagging Convention**: Every table, column, and provenance rule is explicitly tagged **`CURRENT (<path>:<line>)`** or **`PLANNED`**.

---

## 1. Current Database Schema (`CURRENT` — `src/db/schema.ts`, `src/db/roadmap-schema.ts`)

Placify currently defines **42 PostgreSQL tables**: **34 core campus tables** in `src/db/schema.ts` and **8 Milestone Roadmap tables** in `src/db/roadmap-schema.ts`.

> **Schema Drift Warning (`CURRENT`)**: Only tables from early releases are captured in `drizzle/0001_initial_schema.sql` through `drizzle/0004_portfolios_recruiter_analytics.sql`. **17 newer core tables** (`student_documents`, `interview_scorecards`, `feedback_appeals`, `candidate_shortlists`, `candidate_invites`, `announcements`, `guidance_sessions`, `guidance_messages`, `placement_policies`, `student_policy_waivers`, `platform_settings`, `ux_feedback`, `verification_sync_runs`, `college_ledger_records`, `verification_discrepancies`, `drive_roster_signoffs`, `company_outreach`) plus the **8 Milestone Roadmap tables** (`roadmaps`, `roadmap_versions`, `milestones`, `milestone_tasks`, `milestone_sources`, `milestone_evidence`, `milestone_resources`, `roadmap_activity_logs` via `src/db/roadmap-ddl.ts`) are idempotently initialized at runtime in `src/db/bootstrap.ts`. Consolidating these into `drizzle/` remains deferred (`PH1-001`).

### Core Identity, Portfolio, Verification & Recruiting ERD (`CURRENT`)

```mermaid
erDiagram
    users ||--o| students : "1:1 student profile"
    users ||--o| recruiter_profiles : "1:1 recruiter profile"
    users ||--o| privacy_consents : "1:1 consent row"
    users ||--o{ deletion_requests : "submits"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "performs"
    users ||--o{ drive_bookmarks : "bookmarks"
    users ||--o{ announcements : "authors"
    users ||--o{ ux_feedback : "submits"
    users ||--o{ guidance_sessions : "owns"

    companies ||--o{ recruiter_profiles : "employs"
    companies ||--o{ drives : "sponsors"
    companies ||--o{ historical_hires : "archived aggregates"
    companies ||--o{ interview_experiences : "alumni prep"
    companies ||--o{ company_outreach : "tracks"

    students ||--o{ student_documents : "uploads"
    students ||--o{ student_projects : "builds"
    students ||--o{ student_achievements : "claims"
    students ||--o{ applications : "submits"
    students ||--o{ interviews : "attends"
    students ||--o{ offers : "receives"
    students ||--o{ feedback_appeals : "files"
    students ||--o{ student_policy_waivers : "granted"
    students ||--o{ verification_discrepancies : "flagged"
    students ||--o| college_ledger_records : "reconciles against"
    students ||--o{ candidate_shortlists : "shortlisted in"
    students ||--o{ candidate_invites : "invited to"
    students ||--o{ roadmaps : "owns active roadmap"

    roadmaps ||--o{ roadmap_versions : "versions"
    roadmaps ||--o{ roadmap_activity_logs : "activity log"
    roadmap_versions ||--o{ milestones : "contains"
    milestones ||--o{ milestone_tasks : "checklist"
    milestones ||--o{ milestone_sources : "because provenance"
    milestones ||--o{ milestone_evidence : "proofs"
    milestones ||--o{ milestone_resources : "video courses"

    drives ||--o{ applications : "receives"
    drives ||--o{ interviews : "schedules"
    drives ||--o{ drive_bookmarks : "saved in"
    drives ||--o{ drive_roster_signoffs : "locked via"
    drives ||--o{ candidate_invites : "targets"
    drives ||--o| company_outreach : "converts from"

    applications ||--o{ interviews : "progresses through"
    applications ||--o| offers : "1:1 offer"
    interviews ||--o| interview_scorecards : "1:1 evaluation & released tags"
    interviews ||--o| feedback_appeals : "1:1 appeal"
    verification_sync_runs ||--o{ college_ledger_records : "ingests"
    verification_sync_runs ||--o{ verification_discrepancies : "opens"
    guidance_sessions ||--o{ guidance_messages : "contains"

    users {
        serial id PK
        text uid UK
        text email UK
        text full_name
        user_role role
        account_status account_status
        text assigned_department
        timestamp deleted_at
    }
    students {
        serial id PK
        int user_id FK
        text roll_number UK
        text department
        int graduation_year
        numeric cgpa
        int active_backlogs
        verification_status academic_verification_status
        int open_discrepancy_count
        boolean is_eligible
    }
    companies {
        serial id PK
        text name UK
        text industry
        text tier
        boolean is_synthetic_estimate
    }
    drives {
        serial id PK
        int company_id FK
        text company_name
        text role_title
        int package_min
        int package_max
        numeric min_cgpa
        drive_status status
        jsonb selection_rounds
        jsonb eligibility_rules
        boolean is_synthetic_estimate
    }
    applications {
        serial id PK
        int student_id FK
        int drive_id FK
        application_status status
        jsonb eligibility_snapshot
        timestamp applied_at
        timestamp deleted_at
    }
    interviews {
        serial id PK
        int application_id FK
        int student_id FK
        int drive_id FK
        int round_number
        interview_status status
        int reschedule_count
        timestamp scheduled_at
    }
    offers {
        serial id PK
        int application_id FK
        int student_id FK
        int package_amount
        offer_status status
        timestamp expires_at
        int extension_count
        text last_extension_reason
        timestamp issued_at
        timestamp responded_at
    }
```

### Complete `CURRENT` 42-Table Inventory (`src/db/schema.ts` + `src/db/roadmap-schema.ts`)
1. Identity & Auth: `users`, `recruiter_profiles`, `students`
2. Portfolio & Verification Ledger: `student_documents`, `student_projects`, `student_achievements`, `verification_sync_runs`, `college_ledger_records`, `verification_discrepancies`, `drive_roster_signoffs`
3. Recruiting & Companies: `companies`, `company_outreach`, `drives`, `drive_bookmarks`, `candidate_shortlists`, `candidate_invites`, `historical_hires`, `interview_experiences`
4. Pipeline & Outcomes: `applications`, `interviews`, `interview_scorecards`, `feedback_appeals`, `offers`
5. Governance, Privacy & AI: `placement_policies`, `student_policy_waivers`, `platform_settings`, `audit_logs`, `privacy_consents`, `deletion_requests`, `notifications`, `announcements`, `ux_feedback`, `guidance_sessions`, `guidance_messages`
6. Milestone Roadmap Engine (`src/db/roadmap-schema.ts`): `roadmaps`, `roadmap_versions`, `milestones`, `milestone_tasks`, `milestone_sources`, `milestone_evidence`, `milestone_resources`, `roadmap_activity_logs` (**42 tables total**).

### Recently Shipped Hardening Columns (`CURRENT` — `src/db/schema.ts`, `src/db/roadmap-schema.ts`, `src/db/bootstrap.ts`)
- **`applications.eligibility_snapshot` (`jsonb`)**: Immutable evaluation snapshot recorded at submission time.
- **`offers.expires_at` (`timestamp`), `extension_count` (`integer`), `last_extension_reason` (`text`)**: 7-day default validity window (driven by `platform_settings.offer_validity_days`) and officer/recruiter deadline extensions.
- **`interviews.reschedule_count` (`integer DEFAULT 0`)**: Tracks per-round student reschedule requests (capped at 1, gated by `platform_settings.interview_reschedule_cutoff_hours`, default 24h).
- **`interview_scorecards.released_feedback_tags` (`text[]`), `student_visible_summary` (`text`), `feedback_release_status` (`text`), `feedback_released_at` (`timestamp`)**: Separates private evaluator scores from constructive student-visible tags/summaries and feeds `roadmap-service.ts`.
- **`feedback_appeals` table**: Student interview feedback appeal workflow adjudicated by Campus Placement Officers.
- **`privacy_consents.ai_processing_opt_in` (`boolean DEFAULT false`)**: Defaults all 4 DPDP consent flags to `false` on new registrations, CSV imports, and missing rows.
- **`milestone_evidence.verified_by_user_id`, `verified_by_name`, `verification_note`, `verified_at`**: Officer verification trail powering `/verifications` Milestone Proofs and recruiter `verifiedPrepSkills`.

---

## 2. Remaining Deferred Schema Additions (`PLANNED`)

All remaining additions below are deferred for future Drizzle migration consolidation (`PH1-001` onward):

1. **Per-Drive Normalized Rounds (`drive_rounds`)**: Replaces JSONB `drives.selection_rounds` as relational source of truth.
2. **Per-Drive Workflow Overrides (`drives`)**: Optional per-drive `reschedule_cutoff_hours_override` and `offer_validity_days_override` (campus-wide defaults already shipped in `platform_settings`).
3. **Gatekeeper Release Column (`applications.released_to_recruiter_at`)**: Explicit officer-release timestamp and strict status enum rename (`in_rounds`, `placed`).
4. **Uniform `data_origin` Provenance Column & Isolated Views**:
   - Add `data_origin` enum (`'real_aggregate'`, `'synthetic'`, `'user_entered'`) across `users`, `students`, `companies`, `drives`, `applications`, `offers`, `historical_hires`, `interview_experiences`, `company_outreach`, and roadmap records.

---

## 3. Data Provenance & Synthetic Isolation (`CURRENT` vs `PLANNED`)

### Explicit Statement on Real Student Data
- **Zero real student PII, personal transcripts, or real individual student records exist in Placify (`CURRENT` and `PLANNED`).**
- All seeded individual students (`SYN27CSE001` etc. in `src/db/placify-ground-truth.ts`), synthetic student avatars, interview experiences (`isSyntheticEstimate = true`), and company outreach pipelines (`src/db/kletech-enrichment.ts`) are synthetic modeling datasets.
- Aggregate hiring statistics (`historical_hires` derived from published placement cell annual summaries) represent **`real_aggregate`** institutional benchmarks—never individual student rows.

### `CURRENT` Provenance Limitations
- Only 4 tables (`companies`, `drives`, `interview_experiences`, `company_outreach`) expose `is_synthetic_estimate: boolean` (`src/db/schema.ts:194, 384, 425, 452`).
- `users`, `students`, `applications`, `offers`, `historical_hires`, and the 8 `roadmap*` tables have no `data_origin` column yet, mixing seeded synthetic student records and historical aggregates inside shared queries without uniform provenance tags.

### `PLANNED` Provenance Rules
1. **Strict `data_origin` Tagging**: Every dataset record carries `data_origin ∈ {'real_aggregate', 'synthetic', 'user_entered'}`.
2. **Physical Separation of Real Aggregates vs. Synthetic Rows**:
   - Aggregate institutional statistics live exclusively in dedicated `real_aggregate` tables/views (`historical_hires` / `v_real_aggregate_placement_stats`) and are **never** joined or summed together with `synthetic` student rows in official placement reports.
   - Synthetic cohort records live in isolated synthetic scope (`v_synthetic_demo_cohort` / filtered by `data_origin = 'synthetic'`).
3. **Mandatory Analytics & UI Provenance Labels**:
   - Every analytics API response includes `{ dataOrigin: 'real_aggregate' | 'synthetic' | 'mixed_labeled', syntheticExcludedCount }`.
   - Any UI view displaying synthetic cohorts or synthetic company estimates renders explicit provenance tags (`Synthetic Estimate` / `Official Aggregate`).
