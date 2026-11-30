import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface DriveCtcBreakdownRow {
  baseInr: number;
  variableInr: number;
  joiningBonusInr: number;
  equityOrEsopInr: number;
  relocationInr: number;
  notes?: string;
}

export interface DriveSelectionRoundRow {
  roundNumber: number;
  title: string;
  format: string;
  durationMinutes: number;
  topics: string[];
  eliminationNote?: string;
}

export interface DriveEligibilityRulesRow {
  minCgpa: number;
  minTenthPercent?: number;
  minTwelfthPercent?: number;
  maxBacklogs: number;
  allowedDepartments: string[];
  allowedGraduationYears: number[];
  minVerifiedProjects: number;
  requiredSkills: string[];
}

export interface ApplicationEligibilitySnapshotRow {
  evaluatedAt: string;
  cgpa: number;
  tenthPercentage: number;
  twelfthPercentage: number;
  activeBacklogs: number;
  academicVerificationStatus: string;
  openDiscrepancyCount: number;
  minCgpaRequired: number;
  maxBacklogsAllowed: number;
  eligible: boolean;
}

export const userRoleEnum = pgEnum('user_role', ['student', 'staff', 'admin', 'recruiter']);
export const accountStatusEnum = pgEnum('account_status', [
  'active',
  'pending_approval',
  'suspended',
  'rejected',
]);
export const applicationStatusEnum = pgEnum('application_status', [
  'submitted',
  'under_review',
  'shortlisted',
  'interviewing',
  'offer_extended',
  'accepted',
  'rejected',
  'withdrawn',
]);
export const offerStatusEnum = pgEnum('offer_status', [
  'pending',
  'accepted',
  'declined',
  'expired',
]);
export const driveStatusEnum = pgEnum('drive_status', [
  'open',
  'closing_soon',
  'closed',
  'archived',
]);
export const workModeEnum = pgEnum('work_mode', ['onsite', 'hybrid', 'remote']);
export const interviewModeEnum = pgEnum('interview_mode', ['virtual', 'in_person', 'phone']);
export const interviewStatusEnum = pgEnum('interview_status', [
  'scheduled',
  'confirmed',
  'completed',
  'reschedule_requested',
  'cancelled',
]);
export const scorecardRecommendationEnum = pgEnum('scorecard_recommendation', [
  'strong_hire',
  'hire',
  'hold',
  'no_hire',
]);
export const inviteStatusEnum = pgEnum('invite_status', ['pending', 'accepted', 'declined']);
export const announcementScopeEnum = pgEnum('announcement_scope', [
  'all',
  'department',
  'drive',
]);
export const announcementPriorityEnum = pgEnum('announcement_priority', [
  'normal',
  'important',
  'urgent',
]);
export const documentTypeEnum = pgEnum('document_type', ['resume', 'transcript']);
export const notificationCategoryEnum = pgEnum('notification_category', [
  'application',
  'offer',
  'drive',
  'interview',
  'announcement',
  'privacy',
  'system',
]);
export const deletionRequestStatusEnum = pgEnum('deletion_request_status', [
  'pending',
  'in_review',
  'completed',
  'cancelled',
]);
export const verificationStatusEnum = pgEnum('verification_status', [
  'pending',
  'verified',
  'needs_revision',
]);
export const achievementCategoryEnum = pgEnum('achievement_category', [
  'hackathon',
  'certification',
  'publication',
  'competition',
  'leadership',
]);
export const achievementAffiliationEnum = pgEnum('achievement_affiliation', [
  'kle_tech_affiliated',
  'external',
]);
export const outreachStageEnum = pgEnum('outreach_stage', [
  'prospecting',
  'contacted',
  'jd_received',
  'drive_scheduled',
  'onboarded',
  'deferred',
]);
export const difficultyLevelEnum = pgEnum('difficulty_level', ['easy', 'medium', 'hard']);
export const ledgerSourceEnum = pgEnum('ledger_source_type', ['mock_erp', 'registrar_csv', 'erp_api']);
export const syncRunStatusEnum = pgEnum('sync_run_status', ['running', 'completed', 'failed']);
export const discrepancySeverityEnum = pgEnum('discrepancy_severity', ['blocking', 'warning']);
export const discrepancyStatusEnum = pgEnum('discrepancy_status', [
  'open',
  'student_submitted_fix',
  'resolved_synced_to_ledger',
  'resolved_officer_override',
  'dismissed',
]);
export const feedbackAppealStatusEnum = pgEnum('feedback_appeal_status', [
  'pending',
  'resolved_accepted',
  'resolved_dismissed',
]);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    passwordHash: text('password_hash'),
    role: userRoleEnum('role').notNull().default('student'),
    accountStatus: accountStatusEnum('account_status').notNull().default('active'),
    assignedDepartment: text('assigned_department'),
    staffTitle: text('staff_title'),
    avatarUrl: text('avatar_url'),
    reviewedByUserId: integer('reviewed_by_user_id'),
    reviewedByName: text('reviewed_by_name'),
    reviewedAt: timestamp('reviewed_at'),
    rejectionReason: text('rejection_reason'),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_role_idx').on(table.role),
    index('users_status_idx').on(table.accountStatus),
  ],
);

export const companies = pgTable(
  'companies',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull().unique(),
    industry: text('industry').notNull(),
    headquarters: text('headquarters').notNull(),
    website: text('website'),
    tier: text('tier').notNull().default('Tier 1 Product'),
    overview: text('overview').notNull(),
    engineeringCulture: text('engineering_culture').notNull(),
    benefitsSummary: text('benefits_summary').notNull(),
    contactName: text('contact_name'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    isSyntheticEstimate: boolean('is_synthetic_estimate').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('companies_name_idx').on(table.name)],
);

export const recruiterProfiles = pgTable(
  'recruiter_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull()
      .unique(),
    companyId: integer('company_id').references(() => companies.id),
    companyName: text('company_name').notNull(),
    designation: text('designation').notNull(),
    phone: text('phone'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('recruiter_profiles_company_idx').on(table.companyName)],
);

export const uxFeedbackCategoryEnum = pgEnum('ux_feedback_category', [
  'bug',
  'ux_improvement',
  'feature_request',
]);
export const uxFeedbackStatusEnum = pgEnum('ux_feedback_status', [
  'open',
  'planned',
  'shipped',
  'closed',
]);

export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull()
      .unique(),
    rollNumber: text('roll_number').notNull().unique(),
    department: text('department').notNull(),
    graduationYear: integer('graduation_year').notNull(),
    cgpa: numeric('cgpa', { precision: 4, scale: 2 }).notNull(),
    tenthPercentage: numeric('tenth_percentage', { precision: 5, scale: 2 })
      .notNull()
      .default('85.00'),
    twelfthPercentage: numeric('twelfth_percentage', { precision: 5, scale: 2 })
      .notNull()
      .default('84.00'),
    activeBacklogs: integer('active_backlogs').notNull().default(0),
    skills: text('skills').array().notNull().default([]),
    resumeUrl: text('resume_url'),
    transcriptUrl: text('transcript_url'),
    isEligible: boolean('is_eligible').notNull().default(true),
    phone: text('phone'),
    bio: text('bio'),
    academicVerificationStatus: verificationStatusEnum('academic_verification_status')
      .notNull()
      .default('pending'),
    academicVerifiedByUserId: integer('academic_verified_by_user_id').references(() => users.id),
    academicVerifiedByName: text('academic_verified_by_name'),
    academicVerificationNote: text('academic_verification_note'),
    academicVerifiedAt: timestamp('academic_verified_at'),
    lastLedgerSyncedAt: timestamp('last_ledger_synced_at'),
    openDiscrepancyCount: integer('open_discrepancy_count').notNull().default(0),
    verificationSource: text('verification_source').notNull().default('manual'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('students_department_idx').on(table.department)],
);

export const studentDocuments = pgTable(
  'student_documents',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    docType: documentTypeEnum('doc_type').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull().default('application/pdf'),
    sizeBytes: integer('size_bytes').notNull(),
    contentBase64: text('content_base64').notNull(),
    verificationStatus: verificationStatusEnum('verification_status').notNull().default('pending'),
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
    verifiedByName: text('verified_by_name'),
    verificationNote: text('verification_note'),
    verifiedAt: timestamp('verified_at'),
    sha256Hash: text('sha256_hash'),
    ocrExtractedSummary: jsonb('ocr_extracted_summary').$type<Record<string, unknown> | null>(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('student_documents_student_type_uidx').on(table.studentId, table.docType),
    index('student_documents_student_idx').on(table.studentId),
  ],
);

export const studentProjects = pgTable(
  'student_projects',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id)
      .notNull(),
    title: text('title').notNull(),
    role: text('role').notNull(),
    techStack: text('tech_stack').array().notNull().default([]),
    summary: text('summary').notNull(),
    impactMetric: text('impact_metric'),
    repoUrl: text('repo_url'),
    liveUrl: text('live_url'),
    verificationStatus: verificationStatusEnum('verification_status').notNull().default('pending'),
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
    verifiedByName: text('verified_by_name'),
    verificationNote: text('verification_note'),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('student_projects_student_idx').on(table.studentId),
    index('student_projects_status_idx').on(table.verificationStatus),
  ],
);

export const studentAchievements = pgTable(
  'student_achievements',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id)
      .notNull(),
    title: text('title').notNull(),
    category: achievementCategoryEnum('category').notNull().default('certification'),
    issuer: text('issuer').notNull(),
    issuerAffiliation: achievementAffiliationEnum('issuer_affiliation')
      .notNull()
      .default('external'),
    affiliationBody: text('affiliation_body'),
    credentialId: text('credential_id'),
    achievedDate: text('achieved_date').notNull(),
    credentialUrl: text('credential_url'),
    proofFileName: text('proof_file_name'),
    proofMimeType: text('proof_mime_type'),
    proofBase64: text('proof_base64'),
    description: text('description').notNull(),
    verificationStatus: verificationStatusEnum('verification_status').notNull().default('pending'),
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
    verifiedByName: text('verified_by_name'),
    verificationNote: text('verification_note'),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('student_achievements_student_idx').on(table.studentId),
    index('student_achievements_status_idx').on(table.verificationStatus),
    index('student_achievements_affiliation_idx').on(table.issuerAffiliation),
  ],
);

export const drives = pgTable(
  'drives',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').references(() => companies.id),
    companyName: text('company_name').notNull(),
    roleTitle: text('role_title').notNull(),
    location: text('location').notNull(),
    workMode: workModeEnum('work_mode').notNull().default('hybrid'),
    packageMin: integer('package_min').notNull(),
    packageMax: integer('package_max').notNull(),
    currency: text('currency').notNull().default('INR'),
    minCgpa: numeric('min_cgpa', { precision: 4, scale: 2 }).notNull(),
    eligibleDepartments: text('eligible_departments').array().notNull().default([]),
    deadline: timestamp('deadline').notNull(),
    status: driveStatusEnum('status').notNull().default('open'),
    description: text('description').notNull(),
    ctcBreakdown: jsonb('ctc_breakdown').$type<DriveCtcBreakdownRow | null>(),
    requiredSkills: text('required_skills').array().notNull().default([]),
    preferredSkills: text('preferred_skills').array().notNull().default([]),
    selectionRounds: jsonb('selection_rounds').$type<DriveSelectionRoundRow[]>().notNull().default([]),
    eligibilityRules: jsonb('eligibility_rules').$type<DriveEligibilityRulesRow | null>(),
    backlogPolicy: text('backlog_policy').notNull().default('No active backlogs'),
    bondDetails: text('bond_details').notNull().default('No service bond'),
    isSyntheticEstimate: boolean('is_synthetic_estimate').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('drives_status_idx').on(table.status)],
);

export const historicalHires = pgTable(
  'historical_hires',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id)
      .notNull(),
    academicYear: integer('academic_year').notNull(),
    department: text('department').notNull(),
    hiresCount: integer('hires_count').notNull(),
    avgCtcInr: integer('avg_ctc_inr').notNull(),
    highestCtcInr: integer('highest_ctc_inr').notNull(),
    minCgpaCutoff: numeric('min_cgpa_cutoff', { precision: 4, scale: 2 }).notNull(),
  },
  (table) => [
    index('historical_hires_company_idx').on(table.companyId),
    index('historical_hires_year_idx').on(table.academicYear),
  ],
);

export const interviewExperiences = pgTable(
  'interview_experiences',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id)
      .notNull(),
    alumniName: text('alumni_name').notNull(),
    graduationYear: integer('graduation_year').notNull(),
    roleTitle: text('role_title').notNull(),
    difficulty: difficultyLevelEnum('difficulty').notNull().default('medium'),
    outcome: text('outcome').notNull(),
    roundsSummary: text('rounds_summary').notNull(),
    questionsAsked: text('questions_asked').array().notNull().default([]),
    prepTips: text('prep_tips').notNull(),
    isSyntheticEstimate: boolean('is_synthetic_estimate').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('interview_experiences_company_idx').on(table.companyId)],
);

export const companyOutreach = pgTable(
  'company_outreach',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').references(() => companies.id, { onDelete: 'set null' }),
    companyName: text('company_name').notNull(),
    industry: text('industry').notNull(),
    hrContactName: text('hr_contact_name').notNull(),
    hrEmail: text('hr_email'),
    hrPhone: text('hr_phone'),
    stage: outreachStageEnum('stage').notNull().default('prospecting'),
    targetRoles: text('target_roles').array().notNull().default([]),
    expectedCtcMinInr: integer('expected_ctc_min_inr'),
    expectedCtcMaxInr: integer('expected_ctc_max_inr'),
    assignedOfficerUserId: integer('assigned_officer_user_id')
      .references(() => users.id)
      .notNull(),
    assignedOfficerName: text('assigned_officer_name').notNull(),
    nextFollowUpDate: text('next_follow_up_date'),
    notes: text('notes').notNull(),
    driveId: integer('drive_id').references(() => drives.id, { onDelete: 'set null' }),
    isSyntheticEstimate: boolean('is_synthetic_estimate').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('company_outreach_stage_idx').on(table.stage),
    index('company_outreach_officer_idx').on(table.assignedOfficerUserId),
  ],
);

export const applications = pgTable(
  'applications',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id)
      .notNull(),
    driveId: integer('drive_id')
      .references(() => drives.id)
      .notNull(),
    status: applicationStatusEnum('status').notNull().default('submitted'),
    coverNote: text('cover_note'),
    resumeSnapshot: text('resume_snapshot'),
    staffNotes: text('staff_notes'),
    eligibilitySnapshot: jsonb('eligibility_snapshot').$type<ApplicationEligibilitySnapshotRow | null>(),
    appliedAt: timestamp('applied_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [
    index('applications_student_idx').on(table.studentId),
    index('applications_drive_idx').on(table.driveId),
    index('applications_status_idx').on(table.status),
  ],
);

export const interviews = pgTable(
  'interviews',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .references(() => applications.id)
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id)
      .notNull(),
    driveId: integer('drive_id')
      .references(() => drives.id)
      .notNull(),
    roundNumber: integer('round_number').notNull().default(1),
    roundTitle: text('round_title').notNull(),
    scheduledAt: timestamp('scheduled_at').notNull(),
    durationMinutes: integer('duration_minutes').notNull().default(45),
    mode: interviewModeEnum('mode').notNull().default('virtual'),
    locationOrLink: text('location_or_link').notNull(),
    interviewerName: text('interviewer_name').notNull(),
    status: interviewStatusEnum('status').notNull().default('scheduled'),
    rescheduleCount: integer('reschedule_count').notNull().default(0),
    notes: text('notes'),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('interviews_student_idx').on(table.studentId),
    index('interviews_application_idx').on(table.applicationId),
    index('interviews_scheduled_idx').on(table.scheduledAt),
  ],
);

export const offers = pgTable(
  'offers',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .references(() => applications.id)
      .notNull()
      .unique(),
    studentId: integer('student_id')
      .references(() => students.id)
      .notNull(),
    companyName: text('company_name').notNull(),
    roleTitle: text('role_title').notNull(),
    packageAmount: integer('package_amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    joiningDate: timestamp('joining_date').notNull(),
    location: text('location').notNull(),
    status: offerStatusEnum('status').notNull().default('pending'),
    ctcBreakdownSnapshot: jsonb('ctc_breakdown_snapshot').$type<DriveCtcBreakdownRow | null>(),
    letterReference: text('letter_reference'),
    expiresAt: timestamp('expires_at'),
    extensionCount: integer('extension_count').notNull().default(0),
    lastExtensionReason: text('last_extension_reason'),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    respondedAt: timestamp('responded_at'),
  },
  (table) => [
    index('offers_student_idx').on(table.studentId),
    index('offers_status_idx').on(table.status),
  ],
);

export const interviewScorecards = pgTable(
  'interview_scorecards',
  {
    id: serial('id').primaryKey(),
    interviewId: integer('interview_id')
      .references(() => interviews.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    evaluatorUserId: integer('evaluator_user_id')
      .references(() => users.id)
      .notNull(),
    evaluatorName: text('evaluator_name').notNull(),
    technicalScore: integer('technical_score').notNull(),
    problemSolvingScore: integer('problem_solving_score').notNull(),
    communicationScore: integer('communication_score').notNull(),
    overallRecommendation: scorecardRecommendationEnum('overall_recommendation').notNull(),
    feedbackSummary: text('feedback_summary').notNull(),
    releasedFeedbackTags: text('released_feedback_tags').array().notNull().default([]),
    studentVisibleSummary: text('student_visible_summary'),
    feedbackReleaseStatus: text('feedback_release_status').notNull().default('internal'),
    feedbackReleasedAt: timestamp('feedback_released_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('interview_scorecards_interview_idx').on(table.interviewId)],
);

export const feedbackAppeals = pgTable(
  'feedback_appeals',
  {
    id: serial('id').primaryKey(),
    interviewId: integer('interview_id')
      .references(() => interviews.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    reason: text('reason').notNull(),
    status: feedbackAppealStatusEnum('status').notNull().default('pending'),
    officerNote: text('officer_note'),
    resolvedByUserId: integer('resolved_by_user_id').references(() => users.id),
    resolvedByName: text('resolved_by_name'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('feedback_appeals_student_idx').on(table.studentId),
    index('feedback_appeals_status_idx').on(table.status),
  ],
);

export const candidateShortlists = pgTable(
  'candidate_shortlists',
  {
    id: serial('id').primaryKey(),
    recruiterUserId: integer('recruiter_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    companyName: text('company_name').notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('candidate_shortlists_recruiter_student_uidx').on(
      table.recruiterUserId,
      table.studentId,
    ),
    index('candidate_shortlists_recruiter_idx').on(table.recruiterUserId),
  ],
);

export const candidateInvites = pgTable(
  'candidate_invites',
  {
    id: serial('id').primaryKey(),
    recruiterUserId: integer('recruiter_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recruiterName: text('recruiter_name').notNull(),
    companyName: text('company_name').notNull(),
    driveId: integer('drive_id')
      .references(() => drives.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    message: text('message').notNull(),
    status: inviteStatusEnum('status').notNull().default('pending'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    respondedAt: timestamp('responded_at'),
  },
  (table) => [
    uniqueIndex('candidate_invites_recruiter_drive_student_uidx').on(
      table.recruiterUserId,
      table.driveId,
      table.studentId,
    ),
    index('candidate_invites_student_idx').on(table.studentId),
    index('candidate_invites_recruiter_idx').on(table.recruiterUserId),
  ],
);

export const announcements = pgTable(
  'announcements',
  {
    id: serial('id').primaryKey(),
    authorUserId: integer('author_user_id')
      .references(() => users.id)
      .notNull(),
    authorName: text('author_name').notNull(),
    authorRole: userRoleEnum('author_role').notNull(),
    companyName: text('company_name'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    priority: announcementPriorityEnum('priority').notNull().default('normal'),
    targetScope: announcementScopeEnum('target_scope').notNull().default('all'),
    targetDepartment: text('target_department'),
    targetDriveId: integer('target_drive_id').references(() => drives.id, {
      onDelete: 'set null',
    }),
    actionUrl: text('action_url'),
    pinned: boolean('pinned').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('announcements_scope_idx').on(table.targetScope),
    index('announcements_created_idx').on(table.createdAt),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    category: notificationCategoryEnum('category').notNull().default('system'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    actionUrl: text('action_url'),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id')
      .references(() => users.id)
      .notNull(),
    actorName: text('actor_name').notNull(),
    actorEmail: text('actor_email').notNull(),
    actorRole: userRoleEnum('actor_role').notNull(),
    actorDepartment: text('actor_department'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_actor_idx').on(table.actorUserId),
    index('audit_logs_action_idx').on(table.action),
    index('audit_logs_created_idx').on(table.createdAt),
  ],
);

export const privacyConsents = pgTable('privacy_consents', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  analyticsOptIn: boolean('analytics_opt_in').notNull().default(false),
  employerSharingOptIn: boolean('employer_sharing_opt_in').notNull().default(false),
  communicationsOptIn: boolean('communications_opt_in').notNull().default(false),
  aiProcessingOptIn: boolean('ai_processing_opt_in').notNull().default(false),
  policyVersion: text('policy_version').notNull().default('2027.1'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const deletionRequests = pgTable('deletion_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  reason: text('reason').notNull(),
  status: deletionRequestStatusEnum('status').notNull().default('pending'),
  requestedAt: timestamp('requested_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const driveBookmarks = pgTable(
  'drive_bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    driveId: integer('drive_id')
      .references(() => drives.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('drive_bookmarks_user_drive_uidx').on(table.userId, table.driveId),
    index('drive_bookmarks_user_idx').on(table.userId),
  ],
);

export const guidanceSessions = pgTable(
  'guidance_sessions',
  {
    id: serial('id').primaryKey(),
    ownerUserId: integer('owner_user_id')
      .references(() => users.id)
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id)
      .notNull(),
    driveId: integer('drive_id').references(() => drives.id),
    title: text('title').notNull(),
    focusMode: text('focus_mode').notNull().default('gap_analysis'),
    model: text('model').notNull().default('gemini-4-hydrogen'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('guidance_sessions_owner_idx').on(table.ownerUserId),
    index('guidance_sessions_updated_idx').on(table.updatedAt),
  ],
);

export const guidanceMessages = pgTable(
  'guidance_messages',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => guidanceSessions.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(),
    content: text('content').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('guidance_messages_session_idx').on(table.sessionId)],
);

export const placementPolicies = pgTable('placement_policies', {
  id: serial('id').primaryKey(),
  standardMaxInr: integer('standard_max_inr').notNull().default(999999),
  dreamMinInr: integer('dream_min_inr').notNull().default(1000000),
  superDreamMinInr: integer('super_dream_min_inr').notNull().default(2000000),
  maxActiveApplications: integer('max_active_applications').notNull().default(5),
  upgradeMultiplier: numeric('upgrade_multiplier', { precision: 4, scale: 2 })
    .notNull()
    .default('1.40'),
  allowDreamUpgradeFromStandard: boolean('allow_dream_upgrade_from_standard')
    .notNull()
    .default(true),
  allowSuperDreamUpgradeFromDream: boolean('allow_super_dream_upgrade_from_dream')
    .notNull()
    .default(true),
  lockOnSuperDream: boolean('lock_on_super_dream').notNull().default(true),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id),
  updatedByName: text('updated_by_name'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const studentPolicyWaivers = pgTable(
  'student_policy_waivers',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id)
      .notNull(),
    extraApplicationsAllowed: integer('extra_applications_allowed').notNull().default(2),
    allowUpgradeBypass: boolean('allow_upgrade_bypass').notNull().default(false),
    reason: text('reason').notNull(),
    grantedByUserId: integer('granted_by_user_id')
      .references(() => users.id)
      .notNull(),
    grantedByName: text('granted_by_name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => [
    index('student_policy_waivers_student_idx').on(table.studentId),
    index('student_policy_waivers_active_idx').on(table.isActive),
  ],
);

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  enableGuidanceBot: boolean('enable_guidance_bot').notNull().default(true),
  enableStudentSelfSignup: boolean('enable_student_self_signup').notNull().default(true),
  enableRecruiterInvites: boolean('enable_recruiter_invites').notNull().default(true),
  maintenanceBanner: text('maintenance_banner'),
  interviewRescheduleCutoffHours: integer('interview_reschedule_cutoff_hours').notNull().default(24),
  offerValidityDays: integer('offer_validity_days').notNull().default(7),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id),
  updatedByName: text('updated_by_name'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uxFeedback = pgTable(
  'ux_feedback',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    userName: text('user_name').notNull(),
    userRole: userRoleEnum('user_role').notNull(),
    routePath: text('route_path').notNull(),
    category: uxFeedbackCategoryEnum('category').notNull().default('ux_improvement'),
    message: text('message').notNull(),
    status: uxFeedbackStatusEnum('status').notNull().default('open'),
    adminNotes: text('admin_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('ux_feedback_status_idx').on(table.status),
    index('ux_feedback_created_idx').on(table.createdAt),
  ],
);

export const verificationSyncRuns = pgTable(
  'verification_sync_runs',
  {
    id: serial('id').primaryKey(),
    triggeredByUserId: integer('triggered_by_user_id')
      .references(() => users.id)
      .notNull(),
    triggeredByName: text('triggered_by_name').notNull(),
    adapterType: ledgerSourceEnum('adapter_type').notNull().default('mock_erp'),
    batchYear: integer('batch_year').notNull(),
    totalRecords: integer('total_records').notNull().default(0),
    autoVerifiedCount: integer('auto_verified_count').notNull().default(0),
    discrepancyCount: integer('discrepancy_count').notNull().default(0),
    unmatchedRollCount: integer('unmatched_roll_count').notNull().default(0),
    status: syncRunStatusEnum('status').notNull().default('completed'),
    summaryNote: text('summary_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('verification_sync_runs_batch_idx').on(table.batchYear),
    index('verification_sync_runs_created_idx').on(table.createdAt),
  ],
);

export const collegeLedgerRecords = pgTable(
  'college_ledger_records',
  {
    id: serial('id').primaryKey(),
    rollNumber: text('roll_number').notNull().unique(),
    studentId: integer('student_id').references(() => students.id, { onDelete: 'set null' }),
    department: text('department').notNull(),
    graduationYear: integer('graduation_year').notNull(),
    cgpa: numeric('cgpa', { precision: 4, scale: 2 }).notNull(),
    tenthPercentage: numeric('tenth_percentage', { precision: 5, scale: 2 }).notNull(),
    twelfthPercentage: numeric('twelfth_percentage', { precision: 5, scale: 2 }).notNull(),
    activeBacklogs: integer('active_backlogs').notNull().default(0),
    ledgerSource: ledgerSourceEnum('ledger_source').notNull().default('mock_erp'),
    syncRunId: integer('sync_run_id').references(() => verificationSyncRuns.id, {
      onDelete: 'set null',
    }),
    rawChecksum: text('raw_checksum').notNull(),
    lastSyncedAt: timestamp('last_synced_at').defaultNow().notNull(),
  },
  (table) => [
    index('college_ledger_records_student_idx').on(table.studentId),
    index('college_ledger_records_batch_idx').on(table.graduationYear),
  ],
);

export const verificationDiscrepancies = pgTable(
  'verification_discrepancies',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    syncRunId: integer('sync_run_id').references(() => verificationSyncRuns.id, {
      onDelete: 'set null',
    }),
    fieldName: text('field_name').notNull(),
    studentClaimedValue: text('student_claimed_value').notNull(),
    ledgerOfficialValue: text('ledger_official_value').notNull(),
    severity: discrepancySeverityEnum('severity').notNull().default('blocking'),
    status: discrepancyStatusEnum('status').notNull().default('open'),
    reasonCode: text('reason_code').notNull(),
    studentExplanation: text('student_explanation'),
    evidenceDocumentId: integer('evidence_document_id').references(() => studentDocuments.id, {
      onDelete: 'set null',
    }),
    resolvedByUserId: integer('resolved_by_user_id').references(() => users.id),
    resolvedByName: text('resolved_by_name'),
    resolutionNote: text('resolution_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at'),
  },
  (table) => [
    index('verification_discrepancies_student_idx').on(table.studentId),
    index('verification_discrepancies_status_idx').on(table.status),
    index('verification_discrepancies_field_idx').on(table.fieldName),
  ],
);

export const driveRosterSignoffs = pgTable(
  'drive_roster_signoffs',
  {
    id: serial('id').primaryKey(),
    driveId: integer('drive_id')
      .references(() => drives.id, { onDelete: 'cascade' })
      .notNull(),
    signedOffByUserId: integer('signed_off_by_user_id')
      .references(() => users.id)
      .notNull(),
    signedOffByName: text('signed_off_by_name').notNull(),
    eligibleCount: integer('eligible_count').notNull().default(0),
    excludedCount: integer('excluded_count').notNull().default(0),
    blockedPendingCount: integer('blocked_pending_count').notNull().default(0),
    exclusionBreakdown: jsonb('exclusion_breakdown')
      .$type<Array<{ studentId: number; rollNumber: string; studentName: string; reason: string }>>()
      .notNull()
      .default([]),
    rosterChecksum: text('roster_checksum').notNull(),
    lockedForHr: boolean('locked_for_hr').notNull().default(true),
    note: text('note'),
    exportedAt: timestamp('exported_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('drive_roster_signoffs_drive_idx').on(table.driveId),
    index('drive_roster_signoffs_created_idx').on(table.createdAt),
  ],
);

export const usersRelations = relations(users, ({ one, many }) => ({
  student: one(students, {
    fields: [users.id],
    references: [students.userId],
  }),
  recruiterProfile: one(recruiterProfiles, {
    fields: [users.id],
    references: [recruiterProfiles.userId],
  }),
  notifications: many(notifications),
  auditLogs: many(auditLogs),
  privacyConsent: one(privacyConsents, {
    fields: [users.id],
    references: [privacyConsents.userId],
  }),
  deletionRequests: many(deletionRequests),
}));

export const companiesRelations = relations(companies, ({ many }) => ({
  drives: many(drives),
  historicalHires: many(historicalHires),
  interviewExperiences: many(interviewExperiences),
  recruiters: many(recruiterProfiles),
}));

export const studentsRelations = relations(students, ({ one, many }) => ({
  user: one(users, {
    fields: [students.userId],
    references: [users.id],
  }),
  projects: many(studentProjects),
  achievements: many(studentAchievements),
  applications: many(applications),
  interviews: many(interviews),
  offers: many(offers),
}));

export const drivesRelations = relations(drives, ({ one, many }) => ({
  company: one(companies, {
    fields: [drives.companyId],
    references: [companies.id],
  }),
  applications: many(applications),
  interviews: many(interviews),
}));

export const applicationsRelations = relations(applications, ({ one, many }) => ({
  student: one(students, {
    fields: [applications.studentId],
    references: [students.id],
  }),
  drive: one(drives, {
    fields: [applications.driveId],
    references: [drives.id],
  }),
  interviews: many(interviews),
  offer: one(offers, {
    fields: [applications.id],
    references: [offers.applicationId],
  }),
}));

export const interviewsRelations = relations(interviews, ({ one }) => ({
  application: one(applications, {
    fields: [interviews.applicationId],
    references: [applications.id],
  }),
  student: one(students, {
    fields: [interviews.studentId],
    references: [students.id],
  }),
  drive: one(drives, {
    fields: [interviews.driveId],
    references: [drives.id],
  }),
}));

export const offersRelations = relations(offers, ({ one }) => ({
  application: one(applications, {
    fields: [offers.applicationId],
    references: [applications.id],
  }),
  student: one(students, {
    fields: [offers.studentId],
    references: [students.id],
  }),
}));

export * from './roadmap-schema.ts';
