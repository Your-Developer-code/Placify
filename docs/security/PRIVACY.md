# Placify Privacy, Consent & AI Data Governance

> **Tagging Convention**: Every statement is tagged **`CURRENT (<path>:<line>)`** or **`PLANNED`**.

---

## 1. Consent Toggles & Defaults

| Consent Flag | `CURRENT` (`src/db/schema.ts:749-761`, `placement-repository.ts:3310`, `operations-repository.ts:868`) | Notes |
| :--- | :--- | :--- |
| `employerSharingOptIn` | Defaults to **`false` (`OFF`)** on fresh registrations, CSV bulk imports, and missing `privacy_consents` rows (`getPrivacyConsentRecord`). | Seeded `@demo.placify.local` demo accounts are pre-seeded with `true` for interactive preview flows; applying to a drive permits drive-specific document sharing (`ctx.appliedToCompany`). |
| `analyticsOptIn` | Defaults to **`false` (`OFF`)** on user creation and missing rows. | Seeded demo accounts default to `true`. |
| `communicationsOptIn` | Defaults to **`false` (`OFF`)** on user creation and missing rows. | Mandatory legal/discrepancy/security notices remain operational. |
| `aiProcessingOptIn` | **Shipped (`ai_processing_opt_in boolean NOT NULL DEFAULT false`)**. | Required (`403 Forbidden`) for Guidance Bot (`POST /guidance/chat*`), Document OCR Assist, and Roadmap AI Search Video Grounding; when `false`, Roadmap generation falls back deterministically to `'rules'`. |

---

## 2. Document & Dossier Sharing Rules (`CURRENT`)

- **Proactive Talent Directory & Invites (`src/server/repositories/placement-repository.ts:1668-1673`)**: `listVerifiedTalentDossiers` excludes any student whose `privacy_consents` row is missing or has `employerSharingOptIn === false`.
- **Recruiter Document Downloads (`src/server/services/placement-service.ts:2076-2082`)**: Recruiters can download student PDFs only when `employerSharingOptIn === true` **OR** the student has applied to that company's drive (`ctx.appliedToCompany`).
- **Remaining Future Enhancement (`PLANNED`)**: Restrict `ctx.appliedToCompany` document downloads strictly to officer-released rosters (`released_to_recruiter_at IS NOT NULL`).

---

## 3. Exact Payloads Sent to Gemini (`CURRENT`)

Placify invokes `@google/genai` server-side in three modules, all gated by `privacy_consents.ai_processing_opt_in`:

### A. Placement Guidance Bot (`CURRENT` — `src/server/services/guidance-service.ts:53, 294-413`)
1. **Consent Gate**: `getGuidanceContextService`, `sendGuidanceChatService`, and `streamGuidanceChatService` verify `aiProcessingOptIn === true` before loading or invoking Gemini (`403 Forbidden` when opted out). `PlacementGuidancePage.tsx` surfaces an explicit consent prompt linking to `/privacy`.
2. **PII Redaction**: `buildSystemInstruction` omits `fullName`, `rollNumber` (USN), emails, and phone numbers — identifying the student strictly as an anonymized `department (Class of graduationYear)` candidate (`"ANONYMIZED STUDENT PROFILE & SKILLSET"`), alongside skills, CGPA/backlogs, project/achievement summaries, and target drive JD metadata.

### B. Academic Document OCR Assist (`CURRENT` — `src/server/services/verification-ledger-service.ts:1595-1613`)
- **Consent Gate**: Checks the owning student's `privacy_consents.ai_processing_opt_in === true` before extracting or invoking Gemini (`403 Forbidden` when opted out; deterministic College Ledger Sync remains unaffected).
- Calls `redactAcademicDocumentPii` to strip `studentName`, `rollNumber`, emails, `+91`/10-digit phones, and 12-digit numeric strings before sending redacted text to `gemini-4-hydrogen`.

### C. Student Milestone Roadmap AI Refiner & YouTube Video Grounding (`CURRENT` — `src/server/services/roadmap-service.ts:2259, 2655`)
- **Zero-PII + Consent Gate**:
  - `generateMyRoadmapService` checks `aiProcessingOptIn` (`privacy_consents`) and bypasses Gemini (`useAi: false` -> `'rules'` fallback) whenever opted out. Gemini receives only skill names, gap priorities, deadlines, and `hoursPerWeek`.
  - `refreshMilestoneVideosService` (`POST /api/roadmap/milestones/:id/videos`) requires `aiProcessingOptIn === true` (`403 Forbidden` when opted out) and sends only milestone topic, `targetRole`, and `practiceLevel` to `@google/genai` `googleSearch`. Curated top-rated YouTube channels continue working without AI.

---

## 4. Retention Policy & DPDP Deletion Anonymization (`CURRENT` — `placement-repository.ts:3485-3565`)

When an admin updates a `deletion_requests` row to `'completed'`, `updateDeletionRequestStatusRecord` executes the full DPDP anonymization & scrub pipeline:

| Data Category | Retention / Deletion Behavior (`CURRENT`) |
| :--- | :--- |
| **Account Credentials & Identity (`users`)** | Sets `deletedAt = now()`, replaces `email` with `deleted-user-<id>@anonymized.local`, sets `fullName = 'Deleted User'`, nulls `passwordHash` & `avatarUrl`, clears staff metadata, and sets `accountStatus = 'suspended'` (blocking login). |
| **Student Profile (`students`)** | Clears `phone`, `bio`, `skills = []`, `resumeUrl`, `transcriptUrl`, and `openDiscrepancyCount = 0`; deletes `verificationDiscrepancies` and `collegeLedgerRecords`. |
| **Uploaded Docs, Portfolio, Roadmaps & Appeals** | Hard-deletes `studentDocuments`, `studentProjects`, `studentAchievements`, `roadmaps` (cascading versions/milestones/tasks/evidence/resources/logs), `feedbackAppeals`, `candidateShortlists`, and `candidateInvites`. |
| **AI Guidance Chats & Notifications** | Hard-deletes `guidanceSessions` (cascading `guidanceMessages`), `notifications`, and `driveBookmarks`. |
| **Immutable Audit Logs (`audit_logs`)** | **RETAINED** for institutional audit integrity with PII scrubbed (`actorName = 'Deleted User'`, `actorEmail = 'deleted@anonymized.local'`). |
