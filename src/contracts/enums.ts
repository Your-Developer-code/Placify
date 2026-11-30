export const USER_ROLES = ['student', 'staff', 'admin', 'recruiter'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = [
  'active',
  'pending_approval',
  'suspended',
  'rejected',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const CAMPUS_DEPARTMENTS = [
  'CSE',
  'CSE (AI)',
  'ECE',
  'Electronics (VLSI Design & Technology)',
  'EEE',
  'Mechanical',
  'Automation & Robotics',
  'Civil',
  'Biotechnology',
  'Architecture',
] as const;
export type CampusDepartment = (typeof CAMPUS_DEPARTMENTS)[number];

export function normalizeDepartmentName(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'computer science & engineering' || lower === 'cse' || lower === 'cs') {
    return 'cse';
  }
  if (lower === 'cse (ai)' || lower === 'data science & ai' || lower === 'ai & ds') {
    return 'cse (ai)';
  }
  if (lower === 'ece' || lower === 'electronics & communication engineering') {
    return 'ece';
  }
  if (lower.includes('vlsi')) {
    return 'electronics (vlsi design & technology)';
  }
  if (lower === 'eee' || lower === 'electrical engineering' || lower === 'electrical & electronics engineering') {
    return 'eee';
  }
  if (lower === 'mechanical' || lower === 'mechanical engineering' || lower === 'me') {
    return 'mechanical';
  }
  if (lower.includes('automation') || lower.includes('robotics')) {
    return 'automation & robotics';
  }
  if (lower === 'civil' || lower === 'civil engineering') {
    return 'civil';
  }
  if (lower === 'biotechnology' || lower === 'biotech') {
    return 'biotechnology';
  }
  if (lower === 'architecture' || lower === 'b.arch') {
    return 'architecture';
  }
  return lower;
}

export function departmentMatches(
  studentDepartment: string,
  allowedDepartments: readonly string[],
): boolean {
  if (allowedDepartments.length === 0) {
    return true;
  }
  const normalizedStudent = normalizeDepartmentName(studentDepartment);
  return allowedDepartments.some((dept) => {
    const normalizedAllowed = normalizeDepartmentName(dept);
    return normalizedAllowed === normalizedStudent;
  });
}

export const APPLICATION_STATUSES = [
  'submitted',
  'under_review',
  'shortlisted',
  'interviewing',
  'offer_extended',
  'accepted',
  'rejected',
  'withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const OFFER_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'expired',
] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const DRIVE_STATUSES = [
  'open',
  'closing_soon',
  'closed',
  'archived',
] as const;
export type DriveStatus = (typeof DRIVE_STATUSES)[number];

export const WORK_MODES = ['onsite', 'hybrid', 'remote'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const INTERVIEW_MODES = ['virtual', 'in_person', 'phone'] as const;
export type InterviewMode = (typeof INTERVIEW_MODES)[number];

export const INTERVIEW_STATUSES = [
  'scheduled',
  'confirmed',
  'completed',
  'reschedule_requested',
  'cancelled',
] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const SCORECARD_RECOMMENDATIONS = [
  'strong_hire',
  'hire',
  'hold',
  'no_hire',
] as const;
export type ScorecardRecommendation = (typeof SCORECARD_RECOMMENDATIONS)[number];

export const FEEDBACK_APPEAL_STATUSES = [
  'pending',
  'resolved_accepted',
  'resolved_dismissed',
] as const;
export type FeedbackAppealStatus = (typeof FEEDBACK_APPEAL_STATUSES)[number];

export const INVITE_STATUSES = ['pending', 'accepted', 'declined'] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export const ANNOUNCEMENT_SCOPES = ['all', 'department', 'drive'] as const;
export type AnnouncementScope = (typeof ANNOUNCEMENT_SCOPES)[number];

export const ANNOUNCEMENT_PRIORITIES = ['normal', 'important', 'urgent'] as const;
export type AnnouncementPriority = (typeof ANNOUNCEMENT_PRIORITIES)[number];

export const DOCUMENT_TYPES = ['resume', 'transcript'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const NOTIFICATION_CATEGORIES = [
  'application',
  'offer',
  'drive',
  'interview',
  'announcement',
  'privacy',
  'system',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const DELETION_REQUEST_STATUSES = [
  'pending',
  'in_review',
  'completed',
  'cancelled',
] as const;
export type DeletionRequestStatus = (typeof DELETION_REQUEST_STATUSES)[number];

export const VERIFICATION_STATUSES = ['pending', 'verified', 'needs_revision'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const UX_FEEDBACK_CATEGORIES = ['bug', 'ux_improvement', 'feature_request'] as const;
export type UxFeedbackCategory = (typeof UX_FEEDBACK_CATEGORIES)[number];

export const UX_FEEDBACK_STATUSES = ['open', 'planned', 'shipped', 'closed'] as const;
export type UxFeedbackStatus = (typeof UX_FEEDBACK_STATUSES)[number];

export const ACHIEVEMENT_CATEGORIES = [
  'hackathon',
  'certification',
  'publication',
  'competition',
  'leadership',
] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];

export const ACHIEVEMENT_AFFILIATIONS = ['kle_tech_affiliated', 'external'] as const;
export type AchievementAffiliation = (typeof ACHIEVEMENT_AFFILIATIONS)[number];

export const KLE_TECH_AFFILIATION_BODIES = [
  'VIKAS Training Cell',
  'CTIE (Centre for Technology Innovation & Entrepreneurship)',
  'IEEE KLE Tech Student Chapter',
  'NPTEL KLE Tech Local Chapter',
  'KLE Tech Minor / Honors Track',
  'Center for Applied AI & Robotics (KLE Tech)',
  'School of Computer Science & Engineering Society',
] as const;

export const OUTREACH_STAGES = [
  'prospecting',
  'contacted',
  'jd_received',
  'drive_scheduled',
  'onboarded',
  'deferred',
] as const;
export type OutreachStage = (typeof OUTREACH_STAGES)[number];

export const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard'] as const;
export type DifficultyLevel = (typeof DIFFICULTY_LEVELS)[number];

export const GUIDANCE_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
export type GuidanceModel = (typeof GUIDANCE_MODELS)[number];

export const GUIDANCE_FOCUS_MODES = [
  'gap_analysis',
  'interview_prep',
  'resume_pitch',
  'eligibility_check',
] as const;
export type GuidanceFocusMode = (typeof GUIDANCE_FOCUS_MODES)[number];

export const PLACEMENT_TIERS = ['standard', 'dream', 'super_dream'] as const;
export type PlacementTier = (typeof PLACEMENT_TIERS)[number];

export const STUDENT_PLACEMENT_TIERS = ['unplaced', 'standard', 'dream', 'super_dream'] as const;
export type StudentPlacementTier = (typeof STUDENT_PLACEMENT_TIERS)[number];

export const PERMISSIONS = [
  'drive:read',
  'drive:write',
  'company:read',
  'company:manage',
  'application:read_own',
  'application:read_all',
  'application:create',
  'application:update_status',
  'application:bulk_manage',
  'application:withdraw',
  'interview:read_own',
  'interview:manage',
  'offer:read_own',
  'offer:read_all',
  'offer:issue',
  'offer:bulk_issue',
  'offer:respond',
  'student:read_own',
  'student:update_own',
  'portfolio:manage_own',
  'portfolio:verify',
  'portfolio:bulk_verify',
  'verification:ledger_sync',
  'roster:signoff',
  'talent:read',
  'roster:read',
  'outreach:read',
  'outreach:manage',
  'analytics:read',
  'audit:read',
  'csv:import',
  'csv:export',
  'privacy:manage_own',
  'privacy:review_deletions',
  'policy:read',
  'policy:manage',
  'user:manage',
  'platform:manage',
  'announcement:read',
  'announcement:create',
  'notification:read',
  'feedback:submit',
  'roadmap:verify',
  'dashboard:student',
  'dashboard:staff',
  'dashboard:admin',
  'dashboard:recruiter',
  'guidance:use',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const LEDGER_SOURCE_TYPES = ['mock_erp', 'registrar_csv', 'erp_api'] as const;
export type LedgerSourceType = (typeof LEDGER_SOURCE_TYPES)[number];

export const SYNC_RUN_STATUSES = ['running', 'completed', 'failed'] as const;
export type SyncRunStatus = (typeof SYNC_RUN_STATUSES)[number];

export const DISCREPANCY_SEVERITIES = ['blocking', 'warning'] as const;
export type DiscrepancySeverity = (typeof DISCREPANCY_SEVERITIES)[number];

export const DISCREPANCY_STATUSES = [
  'open',
  'student_submitted_fix',
  'resolved_synced_to_ledger',
  'resolved_officer_override',
  'dismissed',
] as const;
export type DiscrepancyStatus = (typeof DISCREPANCY_STATUSES)[number];

export const DISCREPANCY_REASON_CODES = [
  'CGPA_MISMATCH',
  'UNDISCLOSED_BACKLOG',
  'BRANCH_CODE_MISMATCH',
  'BOARD_MARKS_MISMATCH',
  'GRADUATION_YEAR_MISMATCH',
  'MISSING_LEDGER_RECORD',
] as const;
export type DiscrepancyReasonCode = (typeof DISCREPANCY_REASON_CODES)[number];

export const ROLE_PERMISSIONS: Readonly<Record<UserRole, readonly Permission[]>> = {
  student: [
    'drive:read',
    'application:read_own',
    'application:create',
    'application:withdraw',
    'interview:read_own',
    'offer:read_own',
    'offer:respond',
    'student:read_own',
    'student:update_own',
    'portfolio:manage_own',
    'analytics:read',
    'privacy:manage_own',
    'policy:read',
    'notification:read',
    'announcement:read',
    'feedback:submit',
    'dashboard:student',
    'guidance:use',
  ],
  recruiter: [
    'drive:read',
    'drive:write',
    'company:read',
    'company:manage',
    'application:read_all',
    'application:update_status',
    'application:bulk_manage',
    'interview:read_own',
    'interview:manage',
    'offer:read_all',
    'offer:issue',
    'offer:bulk_issue',
    'talent:read',
    'analytics:read',
    'csv:export',
    'policy:read',
    'notification:read',
    'announcement:read',
    'announcement:create',
    'feedback:submit',
    'dashboard:recruiter',
  ],
  staff: [
    'drive:read',
    'drive:write',
    'company:read',
    'company:manage',
    'application:read_all',
    'application:update_status',
    'application:bulk_manage',
    'interview:read_own',
    'interview:manage',
    'offer:read_all',
    'outreach:read',
    'outreach:manage',
    'portfolio:verify',
    'portfolio:bulk_verify',
    'roadmap:verify',
    'verification:ledger_sync',
    'roster:signoff',
    'talent:read',
    'roster:read',
    'analytics:read',
    'csv:import',
    'csv:export',
    'policy:read',
    'notification:read',
    'announcement:read',
    'announcement:create',
    'feedback:submit',
    'dashboard:staff',
  ],
  admin: [
    'drive:read',
    'drive:write',
    'company:read',
    'company:manage',
    'application:read_all',
    'application:update_status',
    'application:bulk_manage',
    'interview:read_own',
    'interview:manage',
    'offer:read_all',
    'offer:issue',
    'offer:bulk_issue',
    'outreach:read',
    'outreach:manage',
    'portfolio:verify',
    'portfolio:bulk_verify',
    'roadmap:verify',
    'verification:ledger_sync',
    'roster:signoff',
    'talent:read',
    'roster:read',
    'analytics:read',
    'audit:read',
    'csv:import',
    'csv:export',
    'privacy:manage_own',
    'privacy:review_deletions',
    'policy:read',
    'policy:manage',
    'user:manage',
    'platform:manage',
    'notification:read',
    'announcement:read',
    'announcement:create',
    'feedback:submit',
    'dashboard:admin',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function isCampusPlacementOfficer(
  user?: { role: UserRole; assignedDepartment?: string | null } | null,
): boolean {
  if (!user) return false;
  return user.role === 'admin' || (user.role === 'staff' && !user.assignedDepartment);
}

export function isDepartmentCoordinator(
  user?: { role: UserRole; assignedDepartment?: string | null } | null,
): boolean {
  if (!user) return false;
  return user.role === 'staff' && Boolean(user.assignedDepartment);
}
