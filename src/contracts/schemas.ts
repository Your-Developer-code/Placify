import { z } from 'zod';
import {
  ACCOUNT_STATUSES,
  ACHIEVEMENT_AFFILIATIONS,
  ACHIEVEMENT_CATEGORIES,
  ANNOUNCEMENT_PRIORITIES,
  ANNOUNCEMENT_SCOPES,
  APPLICATION_STATUSES,
  DELETION_REQUEST_STATUSES,
  DIFFICULTY_LEVELS,
  DISCREPANCY_REASON_CODES,
  DISCREPANCY_SEVERITIES,
  DISCREPANCY_STATUSES,
  DOCUMENT_TYPES,
  DRIVE_STATUSES,
  GUIDANCE_FOCUS_MODES,
  GUIDANCE_MODELS,
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  INVITE_STATUSES,
  LEDGER_SOURCE_TYPES,
  NOTIFICATION_CATEGORIES,
  OFFER_STATUSES,
  OUTREACH_STAGES,
  PLACEMENT_TIERS,
  SCORECARD_RECOMMENDATIONS,
  SYNC_RUN_STATUSES,
  USER_ROLES,
  UX_FEEDBACK_CATEGORIES,
  UX_FEEDBACK_STATUSES,
  VERIFICATION_STATUSES,
  WORK_MODES,
  type ApplicationStatus,
  type InterviewMode,
  type InterviewStatus,
  type OfferStatus,
  type OutreachStage,
  type PlacementTier,
  type StudentPlacementTier,
} from './enums.ts';
import { normalizeLoginIdentifier } from '../lib/usn.ts';

export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  message: z.string(),
  error: z.string(),
  timestamp: z.string(),
  path: z.string(),
});
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

export const userSummarySchema = z.object({
  id: z.number().int(),
  uid: z.string(),
  email: z.string().email(),
  fullName: z.string().min(2).max(120),
  role: z.enum(USER_ROLES),
  accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
  avatarUrl: z.string().nullable(),
  companyName: z.string().nullable().optional(),
  assignedDepartment: z.string().nullable().optional(),
  staffTitle: z.string().nullable().optional(),
});
export type UserSummary = z.infer<typeof userSummarySchema>;

export const adminUserRecordSchema = z.object({
  id: z.number().int(),
  uid: z.string(),
  email: z.string().email(),
  fullName: z.string(),
  role: z.enum(USER_ROLES),
  accountStatus: z.enum(ACCOUNT_STATUSES),
  assignedDepartment: z.string().nullable(),
  staffTitle: z.string().nullable(),
  companyName: z.string().nullable(),
  designation: z.string().nullable(),
  reviewedByName: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminUserRecord = z.infer<typeof adminUserRecordSchema>;

export const updateUserGovernanceSchema = z.object({
  accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
  role: z.enum(USER_ROLES).optional(),
  assignedDepartment: z.string().max(100).nullable().optional(),
  staffTitle: z.string().max(120).nullable().optional(),
  rejectionReason: z.string().max(500).nullable().optional(),
  resetPassword: z.string().min(8).max(128).optional(),
});
export type UpdateUserGovernanceInput = z.infer<typeof updateUserGovernanceSchema>;

export const loginRequestSchema = z.union([
  z.object({
    idToken: z.string().min(1),
  }),
  z.object({
    email: z
      .string()
      .trim()
      .transform((val) => normalizeLoginIdentifier(val))
      .pipe(
        z
          .string()
          .email('Enter a valid synthetic USN (e.g. SYN27CSE001) or institutional email'),
      ),
    password: z.string().min(6, 'Password must be at least 6 characters'),
  }),
]);
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const registerRequestSchema = z
  .object({
    email: z
      .string()
      .trim()
      .transform((val) => normalizeLoginIdentifier(val))
      .pipe(
        z
          .string()
          .email('Enter a valid synthetic USN (e.g. SYN27CSE001) or email address'),
      ),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    fullName: z.string().min(2, 'Full name is required').max(120),
    role: z.enum(USER_ROLES).default('student'),
    department: z.string().min(2).max(80).default('CSE'),
    rollNumber: z.string().min(3).max(40).optional(),
    companyName: z.string().min(2).max(120).optional(),
    designation: z.string().min(2).max(120).optional(),
  })
  .refine((d) => d.role !== 'admin', {
    message: 'Administrator accounts cannot be self-registered; request provisioning from the Dean of Placements.',
    path: ['role'],
  });
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});
export type ChangePasswordRequest = z.infer<typeof changePasswordSchema>;
export type ChangePasswordInput = ChangePasswordRequest;

export const authSessionResponseSchema = z.object({
  user: userSummarySchema,
  sessionToken: z.string().optional(),
  pendingApproval: z.boolean().optional(),
  message: z.string().optional(),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const studentDocumentMetaSchema = z.object({
  id: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string().optional(),
  studentRollNumber: z.string().optional(),
  studentDepartment: z.string().optional(),
  docType: z.enum(DOCUMENT_TYPES),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
  downloadUrl: z.string(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).default('pending'),
  verifiedByName: z.string().nullable().optional(),
  verificationNote: z.string().nullable().optional(),
  verifiedAt: z.string().nullable().optional(),
  updatedAt: z.string(),
});
export type StudentDocumentMeta = z.infer<typeof studentDocumentMetaSchema>;

export const uploadStudentDocumentSchema = z.object({
  docType: z.enum(DOCUMENT_TYPES),
  fileName: z.string().min(3, 'File name is required').max(180),
  mimeType: z.literal('application/pdf', {
    message: 'Only PDF documents are supported for resume and transcript uploads',
  }),
  contentBase64: z
    .string()
    .min(16, 'Document file cannot be empty')
    .max(7_200_000, 'PDF size exceeds 5 MB limit'),
});
export type UploadStudentDocumentInput = z.infer<typeof uploadStudentDocumentSchema>;

export const studentProfileSchema = z.object({
  id: z.number().int(),
  userId: z.number().int(),
  fullName: z.string(),
  email: z.string().email(),
  avatarUrl: z.string().nullable(),
  rollNumber: z.string(),
  department: z.string(),
  graduationYear: z.number().int(),
  cgpa: z.number().min(0).max(10),
  tenthPercentage: z.number().min(0).max(100).optional().default(85),
  twelfthPercentage: z.number().min(0).max(100).optional().default(84),
  activeBacklogs: z.number().int().min(0).default(0),
  skills: z.array(z.string()),
  resumeUrl: z.string().nullable(),
  transcriptUrl: z.string().nullable().optional(),
  resumeDocument: studentDocumentMetaSchema.nullable().optional(),
  transcriptDocument: studentDocumentMetaSchema.nullable().optional(),
  isEligible: z.boolean(),
  phone: z.string().nullable(),
  bio: z.string().nullable(),
  academicVerificationStatus: z.enum(VERIFICATION_STATUSES).default('pending'),
  academicVerifiedByName: z.string().nullable().optional(),
  academicVerificationNote: z.string().nullable().optional(),
  academicVerifiedAt: z.string().nullable().optional(),
  lastLedgerSyncedAt: z.string().nullable().optional(),
  openDiscrepancyCount: z.number().int().min(0).optional().default(0),
  verificationSource: z.string().optional().default('manual'),
  updatedAt: z.string(),
});
export type StudentProfile = z.infer<typeof studentProfileSchema>;

export interface StudentAcademicClaimRecord {
  studentId: number;
  userId: number;
  studentName: string;
  studentRollNumber: string;
  studentDepartment: string;
  graduationYear: number;
  cgpa: number;
  tenthPercentage: number;
  twelfthPercentage: number;
  activeBacklogs: number;
  academicVerificationStatus: (typeof VERIFICATION_STATUSES)[number];
  academicVerifiedByName: string | null;
  academicVerificationNote: string | null;
  academicVerifiedAt: string | null;
  updatedAt: string;
}

export const updateStudentProfileSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  department: z.string().min(2).max(80).optional(),
  graduationYear: z.number().int().min(2024).max(2032).optional(),
  cgpa: z.number().min(0).max(10).optional(),
  tenthPercentage: z.number().min(0).max(100).optional(),
  twelfthPercentage: z.number().min(0).max(100).optional(),
  activeBacklogs: z.number().int().min(0).max(15).optional(),
  skills: z.array(z.string().min(1).max(40)).max(25).optional(),
  resumeUrl: z.string().url().or(z.literal('')).nullable().optional(),
  transcriptUrl: z.string().url().or(z.literal('')).nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
  bio: z.string().max(600).nullable().optional(),
});
export type UpdateStudentProfileInput = z.infer<typeof updateStudentProfileSchema>;

export interface ProfileCompletionChecklistItem {
  id: string;
  label: string;
  completed: boolean;
  weight: number;
  actionUrl: string;
  actionLabel: string;
}

export interface ProfileCompletionBreakdown {
  percentage: number;
  completedCount: number;
  totalCount: number;
  nextStep: string;
  checklist: ProfileCompletionChecklistItem[];
}

export const studentProjectSchema = z.object({
  id: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string().optional(),
  studentRollNumber: z.string().optional(),
  studentDepartment: z.string().optional(),
  title: z.string(),
  role: z.string(),
  techStack: z.array(z.string()),
  summary: z.string(),
  impactMetric: z.string().nullable(),
  repoUrl: z.string().nullable(),
  liveUrl: z.string().nullable(),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  verifiedByName: z.string().nullable(),
  verificationNote: z.string().nullable(),
  verifiedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type StudentProjectRecord = z.infer<typeof studentProjectSchema>;

export const createStudentProjectSchema = z.object({
  title: z.string().min(3, 'Project title must be at least 3 characters').max(140),
  role: z.string().min(2, 'Role in project is required').max(100),
  techStack: z.array(z.string().min(1).max(40)).min(1, 'List at least one technology').max(12),
  summary: z.string().min(15, 'Summarize architecture and outcome (min 15 chars)').max(1200),
  impactMetric: z.string().max(160).nullable().optional(),
  repoUrl: z.string().url('Enter a valid URL').or(z.literal('')).nullable().optional(),
  liveUrl: z.string().url('Enter a valid URL').or(z.literal('')).nullable().optional(),
});
export type CreateStudentProjectInput = z.infer<typeof createStudentProjectSchema>;

export const studentAchievementSchema = z.object({
  id: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string().optional(),
  studentRollNumber: z.string().optional(),
  studentDepartment: z.string().optional(),
  title: z.string(),
  category: z.enum(ACHIEVEMENT_CATEGORIES),
  issuer: z.string(),
  issuerAffiliation: z.enum(ACHIEVEMENT_AFFILIATIONS).default('external'),
  affiliationBody: z.string().nullable().optional(),
  credentialId: z.string().nullable().optional(),
  achievedDate: z.string(),
  credentialUrl: z.string().nullable(),
  proofFileName: z.string().nullable().optional(),
  proofMimeType: z.string().nullable().optional(),
  proofDownloadUrl: z.string().nullable().optional(),
  description: z.string(),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  verifiedByName: z.string().nullable(),
  verificationNote: z.string().nullable(),
  verifiedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type StudentAchievementRecord = z.infer<typeof studentAchievementSchema>;

export const createStudentAchievementSchema = z.object({
  title: z.string().min(3, 'Achievement title is required').max(160),
  category: z.enum(ACHIEVEMENT_CATEGORIES),
  issuer: z.string().min(2, 'Issuing organization is required').max(120),
  issuerAffiliation: z.enum(ACHIEVEMENT_AFFILIATIONS).default('external'),
  affiliationBody: z.string().max(160).nullable().optional(),
  credentialId: z.string().max(120).nullable().optional(),
  achievedDate: z.string().min(4, 'Achievement date is required').max(40),
  credentialUrl: z.string().url('Enter a valid credential URL').or(z.literal('')).nullable().optional(),
  proofFileName: z.string().max(180).nullable().optional(),
  proofMimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg']).nullable().optional(),
  proofContentBase64: z.string().max(7_200_000).nullable().optional(),
  description: z.string().min(10, 'Add brief verification details (min 10 chars)').max(800),
});
export type CreateStudentAchievementInput = z.infer<typeof createStudentAchievementSchema>;

export const verifyPortfolioItemSchema = z.object({
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  verificationNote: z.string().max(500).optional(),
});
export type VerifyPortfolioItemInput = z.infer<typeof verifyPortfolioItemSchema>;

export interface TalentPlacementFlag {
  tierStatus: 'unplaced' | 'standard_placed' | 'dream_placed' | 'capped';
  eligibleForUpgrade: boolean;
  label: string;
}

export interface VerifiedStudentDossier {
  profile: StudentProfile;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
  verifiedProjectCount: number;
  verifiedAchievementCount: number;
  profileCompletion: ProfileCompletionBreakdown;
  placementEligibilityFlag?: TalentPlacementFlag;
  verifiedPrepSkills?: Array<{
    skill: string;
    milestoneTitle: string;
    evidenceKind: 'link' | 'certificate' | 'note';
    verifiedAt: string;
    verificationNote: string | null;
  }>;
}

export const ctcBreakdownSchema = z.object({
  baseInr: z.number().int().nonnegative(),
  variableInr: z.number().int().nonnegative().default(0),
  joiningBonusInr: z.number().int().nonnegative().default(0),
  equityOrEsopInr: z.number().int().nonnegative().default(0),
  relocationInr: z.number().int().nonnegative().default(0),
  notes: z.string().max(300).optional(),
});
export type CtcBreakdown = z.infer<typeof ctcBreakdownSchema>;

export const selectionRoundSchema = z.object({
  roundNumber: z.number().int().min(1),
  title: z.string().min(2).max(120),
  format: z.string().min(2).max(120),
  durationMinutes: z.number().int().min(10).max(480),
  topics: z.array(z.string().min(1)).min(1),
  eliminationNote: z.string().max(240).optional(),
});
export type SelectionRound = z.infer<typeof selectionRoundSchema>;

export const eligibilityRulesSchema = z.object({
  minCgpa: z.number().min(0).max(10),
  minTenthPercent: z.number().min(0).max(100).optional().default(60),
  minTwelfthPercent: z.number().min(0).max(100).optional().default(60),
  maxBacklogs: z.number().int().min(0).max(10).default(0),
  allowedDepartments: z.array(z.string().min(1)),
  allowedGraduationYears: z.array(z.number().int()).default([2027]),
  minVerifiedProjects: z.number().int().min(0).max(10).default(0),
  requiredSkills: z.array(z.string().min(1)).default([]),
});
export type EligibilityRules = z.infer<typeof eligibilityRulesSchema>;

export const companyProfileSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  industry: z.string(),
  headquarters: z.string(),
  website: z.string().nullable(),
  tier: z.string(),
  overview: z.string(),
  engineeringCulture: z.string(),
  benefitsSummary: z.string(),
  contactName: z.string().nullable().optional(),
  contactEmail: z.string().nullable().optional(),
  contactPhone: z.string().nullable().optional(),
  isSyntheticEstimate: z.boolean().optional(),
  driveCount: z.number().int().optional(),
  activeDriveCount: z.number().int().optional(),
});
export type CompanyProfile = z.infer<typeof companyProfileSchema>;

export const createCompanySchema = z.object({
  name: z.string().min(2, 'Company name is required').max(120),
  industry: z.string().min(2, 'Industry sector is required').max(100),
  headquarters: z.string().min(2, 'Headquarters city is required').max(120),
  website: z.string().url('Enter a valid URL').or(z.literal('')).nullable().optional(),
  tier: z.string().min(2).max(60).default('Tier 1 Product'),
  overview: z.string().min(10, 'Provide a company overview').max(1500),
  engineeringCulture: z.string().min(10, 'Describe engineering culture').max(1000),
  benefitsSummary: z.string().min(6, 'Summarize compensation benefits').max(800),
  contactName: z.string().max(120).nullable().optional(),
  contactEmail: z.string().email('Enter a valid HR email').or(z.literal('')).nullable().optional(),
  contactPhone: z.string().max(40).nullable().optional(),
});
export type CreateCompanyInput = z.infer<typeof createCompanySchema>;

export const updateCompanySchema = createCompanySchema.partial();
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export interface StudentDriveEvaluation {
  eligible: boolean;
  matchScore: number;
  failedRules: string[];
  matchedSkills: string[];
  missingSkills: string[];
}

export interface DrivePolicyCheck {
  allowed: boolean;
  reasons: string[];
  driveTier: PlacementTier;
  activeApplicationsCount: number;
  effectiveApplicationCap: number;
  acceptedCtcInr: number | null;
  requiredMinCtcForUpgrade: number | null;
  hasActiveWaiver: boolean;
}

export const placementDriveSchema = z.object({
  id: z.number().int(),
  companyId: z.number().int().nullable(),
  companyName: z.string(),
  industry: z.string().optional(),
  roleTitle: z.string(),
  location: z.string(),
  workMode: z.enum(WORK_MODES),
  packageMin: z.number().int(),
  packageMax: z.number().int(),
  currency: z.string(),
  minCgpa: z.number(),
  eligibleDepartments: z.array(z.string()),
  deadline: z.string(),
  status: z.enum(DRIVE_STATUSES),
  description: z.string(),
  ctcBreakdown: ctcBreakdownSchema.nullable(),
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  selectionRounds: z.array(selectionRoundSchema),
  eligibilityRules: eligibilityRulesSchema.nullable().optional(),
  backlogPolicy: z.string(),
  bondDetails: z.string(),
  applicationCount: z.number().int().optional(),
  isBookmarked: z.boolean().optional(),
  isSyntheticEstimate: z.boolean().optional(),
  compensationTier: z.enum(PLACEMENT_TIERS).optional(),
  policyCheck: z
    .object({
      allowed: z.boolean(),
      reasons: z.array(z.string()),
      driveTier: z.enum(PLACEMENT_TIERS),
      activeApplicationsCount: z.number().int(),
      effectiveApplicationCap: z.number().int(),
      acceptedCtcInr: z.number().int().nullable(),
      requiredMinCtcForUpgrade: z.number().int().nullable(),
      hasActiveWaiver: z.boolean(),
    })
    .nullable()
    .optional(),
  studentEvaluation: z
    .object({
      eligible: z.boolean(),
      matchScore: z.number().int().min(0).max(100),
      failedRules: z.array(z.string()),
      matchedSkills: z.array(z.string()),
      missingSkills: z.array(z.string()),
    })
    .nullable()
    .optional(),
  createdAt: z.string(),
});
export type PlacementDrive = z.infer<typeof placementDriveSchema>;

export interface DriveBookmarkResponse {
  driveId: number;
  bookmarked: boolean;
}

export const createDriveSchema = z.object({
  companyName: z.string().min(2).max(120),
  roleTitle: z.string().min(2).max(120),
  location: z.string().min(2).max(120),
  workMode: z.enum(WORK_MODES),
  packageMin: z.number().int().nonnegative(),
  packageMax: z.number().int().nonnegative(),
  currency: z.string().min(3).max(6).default('INR'),
  minCgpa: z.number().min(0).max(10),
  eligibleDepartments: z.array(z.string().min(1)).default([]),
  deadline: z.string().min(8),
  description: z.string().min(10).max(2000),
  requiredSkills: z.array(z.string().min(1)).default([]),
  preferredSkills: z.array(z.string().min(1)).default([]),
  ctcBreakdown: ctcBreakdownSchema.nullable().optional(),
  selectionRounds: z.array(selectionRoundSchema).optional(),
  eligibilityRules: eligibilityRulesSchema.nullable().optional(),
  backlogPolicy: z.string().max(240).default('No active backlogs'),
  bondDetails: z.string().max(240).default('No service bond'),
});
export type CreateDriveInput = z.infer<typeof createDriveSchema>;

export const updateDriveSchema = z.object({
  roleTitle: z.string().min(2).max(120).optional(),
  location: z.string().min(2).max(120).optional(),
  workMode: z.enum(WORK_MODES).optional(),
  packageMin: z.number().int().nonnegative().optional(),
  packageMax: z.number().int().nonnegative().optional(),
  minCgpa: z.number().min(0).max(10).optional(),
  eligibleDepartments: z.array(z.string().min(1)).optional(),
  deadline: z.string().min(8).optional(),
  status: z.enum(DRIVE_STATUSES).optional(),
  description: z.string().min(10).max(2000).optional(),
  requiredSkills: z.array(z.string().min(1)).optional(),
  preferredSkills: z.array(z.string().min(1)).optional(),
  ctcBreakdown: ctcBreakdownSchema.nullable().optional(),
  selectionRounds: z.array(selectionRoundSchema).optional(),
  eligibilityRules: eligibilityRulesSchema.nullable().optional(),
  backlogPolicy: z.string().max(240).optional(),
  bondDetails: z.string().max(240).optional(),
});
export type UpdateDriveInput = z.infer<typeof updateDriveSchema>;

export interface HistoricalHireRecord {
  id: number;
  companyId: number;
  companyName: string;
  academicYear: number;
  department: string;
  hiresCount: number;
  avgCtcInr: number;
  highestCtcInr: number;
  minCgpaCutoff: number;
}

export interface InterviewExperienceRecord {
  id: number;
  companyId: number;
  companyName: string;
  alumniName: string;
  graduationYear: number;
  roleTitle: string;
  difficulty: (typeof DIFFICULTY_LEVELS)[number];
  outcome: string;
  roundsSummary: string;
  questionsAsked: string[];
  prepTips: string;
  isSyntheticEstimate?: boolean;
  createdAt: string;
}

export const createInterviewExperienceSchema = z.object({
  companyId: z.number().int().positive(),
  alumniName: z.string().min(2).max(120),
  graduationYear: z.number().int().min(2020).max(2028),
  roleTitle: z.string().min(2).max(120),
  difficulty: z.enum(DIFFICULTY_LEVELS),
  outcome: z.string().min(2).max(80),
  roundsSummary: z.string().min(10).max(600),
  questionsAsked: z.array(z.string().min(3)).min(1).max(10),
  prepTips: z.string().min(10).max(1000),
});
export type CreateInterviewExperienceInput = z.infer<typeof createInterviewExperienceSchema>;

export interface SkillGapAnalysis {
  cgpaEligible: boolean;
  cgpaDelta: number;
  tenthEligible: boolean;
  twelfthEligible: boolean;
  departmentEligible: boolean;
  backlogsEligible: boolean;
  graduationYearEligible: boolean;
  verifiedProjectsEligible: boolean;
  overallEligible: boolean;
  failedRules: string[];
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  matchedPreferredSkills: string[];
  missingPreferredSkills: string[];
  verifiedProjectsCount: number;
  verifiedAchievementsCount: number;
  readinessPercent: number;
  recommendations: string[];
}

export interface DriveDossier {
  drive: PlacementDrive;
  company: CompanyProfile | null;
  historicalHires: HistoricalHireRecord[];
  interviewExperiences: InterviewExperienceRecord[];
  skillGap: SkillGapAnalysis | null;
}

export interface CompanyFunnelMetric {
  companyId: number | null;
  companyName: string;
  industry: string;
  tier: string;
  roleTitles: string[];
  drivesCount: number;
  applicants: number;
  underReview: number;
  shortlisted: number;
  interviewing: number;
  offersExtended: number;
  offersAccepted: number;
  rejected: number;
  conversionRatePercent: number;
  avgOfferedCtcInr: number;
}

export interface NirfUg4BenchmarkRow {
  ay: string;
  placed: number;
  graduated: number | null;
  medianLpa: number;
}

export interface StudentCampusTrendYear {
  academicYear: number;
  drivesCount: number;
  totalSelections: number;
  publishedAvgLpa: number | null;
  publishedPeakLpa: number | null;
  companiesVisited: number;
  hasUnpublishedPackages: boolean;
}

export interface StudentCampusRecruitmentRow {
  driveId: string;
  batch: number;
  company: string;
  type: 'full_time' | 'internship';
  selectionsCount: number;
  packageLpa: number | null;
  stipendInrPerMonth: number | null;
  roles: Array<{ role: string; packageLpa: number | null; students: number | null }>;
  departmentsPublished: string[];
  deptSource: 'public_data' | 'synthetic';
  sources: string[];
  status: string;
  linkedinPostedRelative: string | null;
  notes: string | null;
}

export interface StudentCampusTrendsSummary {
  institutionName: string;
  formerName: string;
  established: number;
  address: string;
  website: string;
  trainingVikas: string;
  projectLadder: string;
  branchesBe: string[];
  totalTrackedOffers: number;
  totalDrivesTracked: number;
  distinctRecruitersCount: number;
  publishedPeakLpa: number | null;
  latestMedianLpa: number | null;
  batch2027OffersSoFar: number;
  batch2027DrivesCount: number;
  yearlyTrends: StudentCampusTrendYear[];
  nirfBenchmarks: NirfUg4BenchmarkRow[];
  previousRecruitments: StudentCampusRecruitmentRow[];
  knownConflicts: string[];
  notPublished: string[];
}

export interface PastAnalyticsSummary {
  yearlyTrends: Array<{
    academicYear: number;
    totalHires: number;
    avgCtcInr: number;
    highestCtcInr: number;
    companiesVisited: number;
    drivesCount?: number;
  }>;
  companyRankings: Array<{
    companyId: number;
    companyName: string;
    industry: string;
    tier: string;
    totalHires: number;
    avgCtcInr: number;
    highestCtcInr: number;
    minCgpaCutoff: number;
  }>;
  departmentOutcomes: Array<{
    department: string;
    totalHires: number;
    avgCtcInr: number;
  }>;
  companySelectionFunnel: CompanyFunnelMetric[];
  interviewExperiences: InterviewExperienceRecord[];
  companies: CompanyProfile[];
  nirfBenchmarks?: NirfUg4BenchmarkRow[];
  knownConflicts?: string[];
  notPublished?: string[];
  institutionInfo?: {
    name: string;
    formerName: string;
    established: number;
    address: string;
    website: string;
    trainingVikas: string;
    projectLadder: string;
  };
  unpublishedPackageDrivesCount?: number;
}

export const applicationEligibilitySnapshotSchema = z.object({
  evaluatedAt: z.string(),
  cgpa: z.number(),
  tenthPercentage: z.number(),
  twelfthPercentage: z.number(),
  activeBacklogs: z.number().int(),
  academicVerificationStatus: z.string(),
  openDiscrepancyCount: z.number().int(),
  minCgpaRequired: z.number(),
  maxBacklogsAllowed: z.number().int(),
  eligible: z.boolean(),
});
export type ApplicationEligibilitySnapshot = z.infer<typeof applicationEligibilitySnapshotSchema>;

export const applicationRecordSchema = z.object({
  id: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string(),
  studentEmail: z.string(),
  studentDepartment: z.string(),
  studentCgpa: z.number(),
  driveId: z.number().int(),
  companyName: z.string(),
  roleTitle: z.string(),
  location: z.string(),
  status: z.enum(APPLICATION_STATUSES),
  coverNote: z.string().nullable(),
  resumeSnapshot: z.string().nullable(),
  staffNotes: z.string().nullable(),
  eligibilitySnapshot: applicationEligibilitySnapshotSchema.nullable().optional(),
  appliedAt: z.string(),
  updatedAt: z.string(),
});
export type ApplicationRecord = z.infer<typeof applicationRecordSchema>;

export const applicationListQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  department: z.string().optional(),
  driveId: z.coerce.number().int().positive().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});
export type ApplicationListQuery = z.infer<typeof applicationListQuerySchema>;

export const createApplicationSchema = z.object({
  driveId: z.number().int().positive(),
  coverNote: z.string().min(10, 'Cover note must be at least 10 characters').max(1500),
  resumeSnapshot: z.string().max(300).optional(),
});
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;

export const updateApplicationStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  staffNotes: z.string().max(1000).optional(),
});
export type UpdateApplicationStatusInput = z.infer<typeof updateApplicationStatusSchema>;

export const interviewScorecardSchema = z.object({
  id: z.number().int(),
  interviewId: z.number().int(),
  evaluatorUserId: z.number().int(),
  evaluatorName: z.string(),
  technicalScore: z.number().int().min(1).max(5),
  problemSolvingScore: z.number().int().min(1).max(5),
  communicationScore: z.number().int().min(1).max(5),
  overallRecommendation: z.enum(SCORECARD_RECOMMENDATIONS),
  feedbackSummary: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type InterviewScorecardRecord = z.infer<typeof interviewScorecardSchema>;

export const createInterviewScorecardSchema = z.object({
  technicalScore: z.number().int().min(1).max(5),
  problemSolvingScore: z.number().int().min(1).max(5),
  communicationScore: z.number().int().min(1).max(5),
  overallRecommendation: z.enum(SCORECARD_RECOMMENDATIONS),
  feedbackSummary: z.string().trim().min(10, 'Provide structured interview evaluation feedback (min 10 chars)').max(1200),
  markCompleted: z.boolean().optional().default(true),
});
export type CreateInterviewScorecardInput = z.infer<typeof createInterviewScorecardSchema>;

export interface InterviewConflictDetail {
  interviewId: number;
  conflictType: 'student' | 'interviewer';
  companyName: string;
  studentName: string;
  interviewerName: string;
  scheduledAt: string;
  durationMinutes: number;
}

export const releasedInterviewFeedbackSchema = z.object({
  releasedTags: z.array(z.string()),
  studentVisibleSummary: z.string().nullable(),
  releasedAt: z.string(),
});
export type ReleasedInterviewFeedback = z.infer<typeof releasedInterviewFeedbackSchema>;

export const feedbackAppealRecordSchema = z.object({
  id: z.number().int(),
  interviewId: z.number().int(),
  studentId: z.number().int(),
  reason: z.string(),
  status: z.enum(['pending', 'resolved_accepted', 'resolved_dismissed']),
  officerNote: z.string().nullable(),
  resolvedByName: z.string().nullable(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type FeedbackAppealRecord = z.infer<typeof feedbackAppealRecordSchema>;

export const releaseInterviewFeedbackSchema = z.object({
  releasedTags: z.array(z.string().trim().min(1).max(60)).min(1, 'Select at least one skill focus tag').max(8),
  studentVisibleSummary: z.string().trim().min(10, 'Provide constructive student-visible feedback (min 10 chars)').max(800),
});
export type ReleaseInterviewFeedbackInput = z.infer<typeof releaseInterviewFeedbackSchema>;

export const createFeedbackAppealSchema = z.object({
  reason: z.string().trim().min(12, 'Explain what should be reviewed (minimum 12 characters)').max(1000),
});
export type CreateFeedbackAppealInput = z.infer<typeof createFeedbackAppealSchema>;

export const resolveFeedbackAppealSchema = z.object({
  status: z.enum(['resolved_accepted', 'resolved_dismissed']),
  officerNote: z.string().trim().min(8, 'Provide a clear placement cell resolution note (min 8 chars)').max(600),
});
export type ResolveFeedbackAppealInput = z.infer<typeof resolveFeedbackAppealSchema>;

export const interviewRecordSchema = z.object({
  id: z.number().int(),
  applicationId: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string(),
  studentDepartment: z.string(),
  driveId: z.number().int(),
  companyName: z.string(),
  roleTitle: z.string(),
  roundNumber: z.number().int(),
  roundTitle: z.string(),
  scheduledAt: z.string(),
  durationMinutes: z.number().int(),
  mode: z.enum(INTERVIEW_MODES),
  locationOrLink: z.string(),
  interviewerName: z.string(),
  status: z.enum(INTERVIEW_STATUSES),
  rescheduleCount: z.number().int().optional(),
  notes: z.string().nullable(),
  scorecard: interviewScorecardSchema.nullable().optional(),
  releasedFeedback: releasedInterviewFeedbackSchema.nullable().optional(),
  appeal: feedbackAppealRecordSchema.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type InterviewRecord = z.infer<typeof interviewRecordSchema>;

export const createInterviewSchema = z.object({
  applicationId: z.number().int().positive(),
  roundNumber: z.number().int().min(1).max(10).default(1),
  roundTitle: z.string().min(2, 'Round title is required').max(120),
  scheduledAt: z.string().min(8, 'Interview date & time is required'),
  durationMinutes: z.number().int().min(15).max(240).default(45),
  mode: z.enum(INTERVIEW_MODES).default('virtual'),
  locationOrLink: z.string().min(3, 'Provide room number or meeting URL').max(300),
  interviewerName: z.string().min(2, 'Interviewer / panel name is required').max(120),
  notes: z.string().max(600).optional(),
  allowConflictOverride: z.boolean().optional().default(false),
});
export type CreateInterviewInput = z.infer<typeof createInterviewSchema>;

export const updateInterviewStatusSchema = z.object({
  status: z.enum(INTERVIEW_STATUSES),
  notes: z.string().max(600).optional(),
  scheduledAt: z.string().min(8).optional(),
  durationMinutes: z.number().int().min(15).max(240).optional(),
  mode: z.enum(INTERVIEW_MODES).optional(),
  locationOrLink: z.string().min(3).max(300).optional(),
  interviewerName: z.string().min(2).max(120).optional(),
  allowConflictOverride: z.boolean().optional().default(false),
});
export type UpdateInterviewStatusInput = z.infer<typeof updateInterviewStatusSchema>;

export interface OfferUpgradeDelta {
  existingAcceptedCompany: string;
  existingAcceptedInr: number;
  deltaInr: number;
  multiplier: number;
  meetsUpgradeRule: boolean;
  blocksFutureApplications: boolean;
}

export const offerRecordSchema = z.object({
  id: z.number().int(),
  applicationId: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string(),
  studentDepartment: z.string(),
  studentRollNumber: z.string().optional(),
  studentEmail: z.string().optional(),
  companyName: z.string(),
  companyHeadquarters: z.string().optional(),
  companyWebsite: z.string().nullable().optional(),
  roleTitle: z.string(),
  packageAmount: z.number().int(),
  currency: z.string(),
  joiningDate: z.string(),
  location: z.string(),
  status: z.enum(OFFER_STATUSES),
  issuedAt: z.string(),
  expiresAt: z.string().nullable().optional(),
  extensionCount: z.number().int().optional(),
  lastExtensionReason: z.string().nullable().optional(),
  respondedAt: z.string().nullable(),
  letterReference: z.string().optional(),
  ctcBreakdownSnapshot: ctcBreakdownSchema.nullable().optional(),
  compensationTier: z.enum(PLACEMENT_TIERS).optional(),
  upgradeDelta: z
    .object({
      existingAcceptedCompany: z.string(),
      existingAcceptedInr: z.number().int(),
      deltaInr: z.number().int(),
      multiplier: z.number(),
      meetsUpgradeRule: z.boolean(),
      blocksFutureApplications: z.boolean(),
    })
    .nullable()
    .optional(),
});
export type OfferRecord = z.infer<typeof offerRecordSchema>;

export const createOfferSchema = z.object({
  applicationId: z.number().int().positive(),
  packageAmount: z.number().int().nonnegative(),
  currency: z.string().min(3).max(6).default('INR'),
  joiningDate: z.string().min(8),
  location: z.string().min(2).max(120),
});
export type CreateOfferInput = z.infer<typeof createOfferSchema>;

export const updateOfferStatusSchema = z.object({
  status: z.enum(OFFER_STATUSES),
});
export type UpdateOfferStatusInput = z.infer<typeof updateOfferStatusSchema>;

export const extendOfferValiditySchema = z.object({
  extendDays: z.coerce.number().int().min(1).max(30),
  reason: z.string().trim().min(8, 'Provide a reason for extending offer validity (min 8 chars)').max(400),
});
export type ExtendOfferValidityInput = z.infer<typeof extendOfferValiditySchema>;

export const candidateShortlistSchema = z.object({
  id: z.number().int(),
  recruiterUserId: z.number().int(),
  companyName: z.string(),
  studentId: z.number().int(),
  note: z.string().nullable(),
  createdAt: z.string(),
});
export type CandidateShortlistRecord = z.infer<typeof candidateShortlistSchema>;

export const toggleShortlistSchema = z.object({
  studentId: z.number().int().positive(),
  note: z.string().max(400).optional(),
});
export type ToggleShortlistInput = z.infer<typeof toggleShortlistSchema>;

export const candidateInviteSchema = z.object({
  id: z.number().int(),
  recruiterUserId: z.number().int(),
  recruiterName: z.string(),
  companyName: z.string(),
  driveId: z.number().int(),
  driveRoleTitle: z.string(),
  drivePackageMax: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string(),
  studentRollNumber: z.string(),
  studentDepartment: z.string(),
  message: z.string(),
  status: z.enum(INVITE_STATUSES),
  createdAt: z.string(),
  respondedAt: z.string().nullable(),
});
export type CandidateInviteRecord = z.infer<typeof candidateInviteSchema>;

export const createCandidateInviteSchema = z.object({
  studentId: z.number().int().positive(),
  driveId: z.number().int().positive(),
  message: z.string().trim().min(10, 'Include a concise invite note for the student (min 10 chars)').max(800),
});
export type CreateCandidateInviteInput = z.infer<typeof createCandidateInviteSchema>;

export const respondCandidateInviteSchema = z.object({
  status: z.enum(['accepted', 'declined']),
});
export type RespondCandidateInviteInput = z.infer<typeof respondCandidateInviteSchema>;

export const announcementRecordSchema = z.object({
  id: z.number().int(),
  authorUserId: z.number().int(),
  authorName: z.string(),
  authorRole: z.enum(USER_ROLES),
  companyName: z.string().nullable(),
  title: z.string(),
  message: z.string(),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES),
  targetScope: z.enum(ANNOUNCEMENT_SCOPES),
  targetDepartment: z.string().nullable(),
  targetDriveId: z.number().int().nullable(),
  targetDriveLabel: z.string().nullable(),
  actionUrl: z.string().nullable(),
  pinned: z.boolean(),
  createdAt: z.string(),
});
export type AnnouncementRecord = z.infer<typeof announcementRecordSchema>;

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(4, 'Announcement headline is required').max(160),
  message: z.string().trim().min(10, 'Announcement body must be at least 10 characters').max(2000),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES).default('normal'),
  targetScope: z.enum(ANNOUNCEMENT_SCOPES).default('all'),
  targetDepartment: z.string().max(100).nullable().optional(),
  targetDriveId: z.number().int().positive().nullable().optional(),
  actionUrl: z.string().max(240).nullable().optional(),
  pinned: z.boolean().optional().default(false),
});
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;

export const notificationRecordSchema = z.object({
  id: z.number().int(),
  userId: z.number().int(),
  category: z.enum(NOTIFICATION_CATEGORIES),
  title: z.string(),
  message: z.string(),
  actionUrl: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type NotificationRecord = z.infer<typeof notificationRecordSchema>;

export const auditLogRecordSchema = z.object({
  id: z.number().int(),
  actorUserId: z.number().int(),
  actorName: z.string(),
  actorEmail: z.string(),
  actorRole: z.enum(USER_ROLES),
  actorDepartment: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  summary: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  createdAt: z.string(),
});
export type AuditLogRecord = z.infer<typeof auditLogRecordSchema>;

export const auditLogListQuerySchema = z.object({
  action: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type AuditLogListQuery = z.infer<typeof auditLogListQuerySchema>;

export const csvImportStudentsSchema = z.object({
  csvText: z.string().min(10, 'Provide valid CSV content with header row'),
});
export type CsvImportStudentsInput = z.infer<typeof csvImportStudentsSchema>;

export interface CsvImportResult {
  importedCount: number;
  skippedCount: number;
  errors: Array<{ row: number; email: string; reason: string }>;
}

export const privacyConsentSchema = z.object({
  analyticsOptIn: z.boolean(),
  employerSharingOptIn: z.boolean(),
  communicationsOptIn: z.boolean(),
  aiProcessingOptIn: z.boolean(),
  policyVersion: z.string(),
  updatedAt: z.string(),
});
export type PrivacyConsent = z.infer<typeof privacyConsentSchema>;

export const updatePrivacyConsentSchema = z.object({
  analyticsOptIn: z.boolean(),
  employerSharingOptIn: z.boolean(),
  communicationsOptIn: z.boolean(),
  aiProcessingOptIn: z.boolean().optional(),
});
export type UpdatePrivacyConsentInput = z.infer<typeof updatePrivacyConsentSchema>;

export const deletionRequestSchema = z.object({
  id: z.number().int(),
  userId: z.number().int(),
  userEmail: z.string(),
  reason: z.string(),
  status: z.enum(DELETION_REQUEST_STATUSES),
  requestedAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type DeletionRequestRecord = z.infer<typeof deletionRequestSchema>;

export const createDeletionRequestSchema = z.object({
  reason: z.string().min(10, 'Please explain your deletion request (minimum 10 characters)').max(1000),
});
export type CreateDeletionRequestInput = z.infer<typeof createDeletionRequestSchema>;

export const updateDeletionRequestSchema = z.object({
  status: z.enum(DELETION_REQUEST_STATUSES),
});
export type UpdateDeletionRequestInput = z.infer<typeof updateDeletionRequestSchema>;

export interface PaginatedResponse<TItem> {
  items: TItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const placementPolicyConfigSchema = z.object({
  id: z.number().int(),
  standardMaxInr: z.number().int().positive(),
  dreamMinInr: z.number().int().positive(),
  superDreamMinInr: z.number().int().positive(),
  maxActiveApplications: z.number().int().min(1).max(30),
  upgradeMultiplier: z.number().min(1.0).max(5.0),
  allowDreamUpgradeFromStandard: z.boolean(),
  allowSuperDreamUpgradeFromDream: z.boolean(),
  lockOnSuperDream: z.boolean(),
  updatedByName: z.string().nullable(),
  updatedAt: z.string(),
});
export type PlacementPolicyConfig = z.infer<typeof placementPolicyConfigSchema>;

export const updatePlacementPolicySchema = z
  .object({
    standardMaxInr: z.number().int().min(100_000).max(10_000_000),
    dreamMinInr: z.number().int().min(200_000).max(20_000_000),
    superDreamMinInr: z.number().int().min(500_000).max(50_000_000),
    maxActiveApplications: z.number().int().min(1).max(25),
    upgradeMultiplier: z.number().min(1.0).max(3.0),
    allowDreamUpgradeFromStandard: z.boolean(),
    allowSuperDreamUpgradeFromDream: z.boolean(),
    lockOnSuperDream: z.boolean(),
  })
  .refine((d) => d.dreamMinInr > d.standardMaxInr, {
    message: 'Dream tier threshold must be greater than Standard tier max CTC',
    path: ['dreamMinInr'],
  })
  .refine((d) => d.superDreamMinInr > d.dreamMinInr, {
    message: 'Super-Dream threshold must be greater than Dream tier threshold',
    path: ['superDreamMinInr'],
  });
export type UpdatePlacementPolicyInput = z.infer<typeof updatePlacementPolicySchema>;

export const studentPolicyWaiverSchema = z.object({
  id: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string(),
  studentRollNumber: z.string(),
  studentDepartment: z.string(),
  extraApplicationsAllowed: z.number().int().min(0).max(15),
  allowUpgradeBypass: z.boolean(),
  reason: z.string(),
  grantedByName: z.string(),
  isActive: z.boolean(),
  createdAt: z.string(),
  revokedAt: z.string().nullable(),
});
export type StudentPolicyWaiverRecord = z.infer<typeof studentPolicyWaiverSchema>;

export const createStudentWaiverSchema = z.object({
  studentId: z.number().int().positive('Select a valid student'),
  extraApplicationsAllowed: z.number().int().min(0).max(10).default(2),
  allowUpgradeBypass: z.boolean().default(false),
  reason: z
    .string()
    .trim()
    .min(10, 'Provide a clear placement cell justification (min 10 characters)')
    .max(500),
});
export type CreateStudentWaiverInput = z.infer<typeof createStudentWaiverSchema>;

export interface StudentPolicySnapshot {
  currentTier: StudentPlacementTier;
  acceptedOfferCompany: string | null;
  acceptedOfferPackageInr: number | null;
  activeApplicationsCount: number;
  baseApplicationCap: number;
  extraWaiverSlots: number;
  effectiveApplicationCap: number;
  remainingApplicationSlots: number;
  eligibleTargetTiers: PlacementTier[];
  requiredMinCtcForUpgrade: number | null;
  isLockedBySuperDream: boolean;
  hasUpgradeBypassWaiver: boolean;
  activeWaiverReason: string | null;
  policySummaryText: string;
}

export interface AdminPolicyOverviewResponse {
  policy: PlacementPolicyConfig;
  waivers: StudentPolicyWaiverRecord[];
  impactStats: {
    totalStudents: number;
    unplacedCount: number;
    standardPlacedCount: number;
    dreamPlacedCount: number;
    superDreamPlacedCount: number;
    upgradeEligibleCount: number;
    applicationCappedCount: number;
    activeWaiversCount: number;
  };
  students: Array<{
    id: number;
    rollNumber: string;
    fullName: string;
    department: string;
    cgpa: number;
    currentTier: StudentPlacementTier;
    activeApplicationsCount: number;
    acceptedCtcInr: number | null;
  }>;
}

export interface BulkOperationSkippedItem {
  id: number;
  label: string;
  reason: string;
}

export interface BulkOperationResult {
  action: string;
  totalRequested: number;
  succeededCount: number;
  skippedCount: number;
  succeededIds: number[];
  skipped: BulkOperationSkippedItem[];
  summary: string;
}

export const bulkUpdateApplicationsSchema = z.object({
  applicationIds: z
    .array(z.number().int().positive())
    .min(1, 'Select at least one application')
    .max(100, 'Bulk update supports at most 100 applications per batch'),
  status: z.enum(APPLICATION_STATUSES),
  staffNotes: z.string().max(1000).optional(),
  overrideNote: z.string().max(400).optional(),
});
export type BulkUpdateApplicationsInput = z.infer<typeof bulkUpdateApplicationsSchema>;

export const bulkScheduleInterviewsSchema = z.object({
  applicationIds: z
    .array(z.number().int().positive())
    .min(1, 'Select at least one application')
    .max(50, 'Schedule at most 50 candidates per batch'),
  roundNumber: z.number().int().min(1).max(10).default(2),
  roundTitle: z.string().min(2, 'Round title is required').max(120),
  firstSlotAt: z.string().min(8, 'Start date & time is required'),
  durationMinutes: z.number().int().min(15).max(180).default(45),
  gapMinutes: z.number().int().min(0).max(120).default(15),
  mode: z.enum(INTERVIEW_MODES).default('virtual'),
  locationOrLink: z.string().min(3, 'Provide room or meeting URL').max(300),
  interviewerName: z.string().min(2, 'Interviewer or panel name is required').max(120),
  notes: z.string().max(600).optional(),
  allowConflictOverride: z.boolean().optional().default(false),
});
export type BulkScheduleInterviewsInput = z.infer<typeof bulkScheduleInterviewsSchema>;

export const bulkIssueOffersSchema = z.object({
  applicationIds: z
    .array(z.number().int().positive())
    .min(1, 'Select at least one application')
    .max(50, 'Bulk issue supports at most 50 offers per batch'),
  packageAmount: z.number().int().nonnegative('Package amount cannot be negative'),
  currency: z.string().min(3).max(6).default('INR'),
  joiningDate: z.string().min(8, 'Joining date is required'),
  location: z.string().min(2, 'Location is required').max(120),
});
export type BulkIssueOffersInput = z.infer<typeof bulkIssueOffersSchema>;

export const bulkVerifyPortfolioSchema = z.object({
  items: z
    .array(
      z.object({
        itemType: z.enum(['project', 'achievement', 'document', 'academic']),
        itemId: z.number().int().positive(),
      }),
    )
    .min(1, 'Select at least one verification item')
    .max(100, 'Bulk verification supports at most 100 items per batch'),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  verificationNote: z.string().max(500).optional(),
});
export type BulkVerifyPortfolioInput = z.infer<typeof bulkVerifyPortfolioSchema>;

export interface VerificationQueueResponse {
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
  documents: StudentDocumentMeta[];
  academicClaims: StudentAcademicClaimRecord[];
}

export interface StudentDashboardSummary {
  profile: StudentProfile;
  profileCompletion: ProfileCompletionBreakdown;
  metrics: {
    openDrives: number;
    eligibleDrives: number;
    activeApplications: number;
    upcomingInterviews: number;
    shortlistedOrInterviewing: number;
    pendingOffers: number;
    verifiedProjects: number;
    verifiedAchievements: number;
  };
  applicationStageBreakdown: Array<{ status: string; count: number }>;
  recentApplications: ApplicationRecord[];
  upcomingDrives: PlacementDrive[];
  bookmarkedDrives?: PlacementDrive[];
  upcomingInterviewList: InterviewRecord[];
  unreadNotifications: number;
  policySnapshot?: StudentPolicySnapshot;
  policyConfig?: PlacementPolicyConfig;
  pendingInvites?: CandidateInviteRecord[];
  recentAnnouncements?: AnnouncementRecord[];
  campusTrends?: StudentCampusTrendsSummary;
}

export interface StaffDashboardSummary {
  assignedDepartment: string | null;
  metrics: {
    totalApplications: number;
    pendingReview: number;
    interviewsScheduled: number;
    offersIssued: number;
    openDrives: number;
    pendingVerifications: number;
    pendingDocuments?: number;
    pendingAcademicClaims?: number;
    verifiedStudentsCount?: number;
    totalDepartmentStudents?: number;
  };
  pipelineBreakdown: Array<{ status: string; count: number }>;
  departmentBreakdown: Array<{
    department: string;
    applications: number;
    verifiedItems: number;
  }>;
  recentApplications: ApplicationRecord[];
  activeDrives: PlacementDrive[];
  upcomingInterviews: InterviewRecord[];
  policyConfig?: PlacementPolicyConfig;
  recentAnnouncements?: AnnouncementRecord[];
}

export interface AdminDashboardSummary {
  metrics: {
    totalStudents: number;
    placedStudents: number;
    placementRatePercent: number;
    medianPackageInr: number;
    totalOffersAccepted: number;
    pendingDeletionRequests: number;
    verifiedPortfolioItems: number;
    auditEventsCount: number;
    pendingUserApprovals?: number;
  };
  departmentBreakdown: Array<{
    department: string;
    totalStudents: number;
    placedCount: number;
    averagePackage: number;
  }>;
  offerStatusBreakdown: Array<{
    status: string;
    count: number;
    avgPackage: number;
  }>;
  recentOffers: OfferRecord[];
  deletionRequests: DeletionRequestRecord[];
  policyConfig?: PlacementPolicyConfig;
  tierDistribution?: {
    standard: number;
    dream: number;
    superDream: number;
  };
}

export interface RecruiterDashboardSummary {
  companyName: string;
  designation: string;
  companyProfile: CompanyProfile | null;
  metrics: {
    activeDrives: number;
    totalApplicants: number;
    shortlistedOrInterviewing: number;
    verifiedTalentPool: number;
    upcomingInterviews: number;
    shortlistedCount?: number;
    invitesSentCount?: number;
    companyOffersCount?: number;
  };
  pipelineBreakdown: Array<{ status: string; count: number }>;
  departmentBreakdown: Array<{
    department: string;
    count: number;
    avgCgpa: number;
  }>;
  companyDrives: PlacementDrive[];
  recentApplications: ApplicationRecord[];
  topVerifiedCandidates: VerifiedStudentDossier[];
  upcomingInterviews: InterviewRecord[];
  talentPolicyBreakdown?: {
    unplacedCount: number;
    upgradeEligibleCount: number;
    totalConsenting: number;
  };
  policyConfig?: PlacementPolicyConfig;
}

export const guidanceHistoryMessageSchema = z.object({
  role: z.enum(['user', 'model']),
  text: z.string().min(1).max(12000),
});
export type GuidanceHistoryMessage = z.infer<typeof guidanceHistoryMessageSchema>;

export const guidanceChatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Enter a placement question').max(4000),
  history: z.array(guidanceHistoryMessageSchema).max(40).default([]),
  model: z.enum(GUIDANCE_MODELS).default('gemini-4-hydrogen'),
  focusMode: z.enum(GUIDANCE_FOCUS_MODES).default('gap_analysis'),
  driveId: z.number().int().positive().nullable().optional(),
  customJobDescription: z.string().max(8000).optional(),
  studentId: z.number().int().positive().optional(),
  sessionId: z.number().int().positive().nullable().optional(),
});
export type GuidanceChatRequest = z.infer<typeof guidanceChatRequestSchema>;

export interface GuidanceDriveOption {
  id: number;
  companyName: string;
  roleTitle: string;
  location: string;
  workMode: string;
  packageMin: number;
  packageMax: number;
  minCgpa: number;
  status: string;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  eligibilityPassed: boolean;
  eligibilityFailures: string[];
}

export interface GuidanceStudentSnapshot {
  id: number;
  fullName: string;
  rollNumber: string;
  department: string;
  graduationYear: number;
  cgpa: number;
  activeBacklogs: number;
  skills: string[];
  bio: string | null;
  resumeUrl: string | null;
  verifiedProjectCount: number;
  verifiedAchievementCount: number;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
}

export interface GuidanceContextPayload {
  student: GuidanceStudentSnapshot | null;
  drives: GuidanceDriveOption[];
  cohortStudents: Array<{
    id: number;
    fullName: string;
    rollNumber: string;
    department: string;
    cgpa: number;
  }>;
}

export interface GuidanceChatResponse {
  reply: string;
  model: (typeof GUIDANCE_MODELS)[number];
  focusMode: (typeof GUIDANCE_FOCUS_MODES)[number];
  timestamp: string;
  studentName: string;
  driveLabel: string | null;
  sessionId?: number;
  sessionTitle?: string;
}

export interface GuidanceSessionMessageRecord {
  id: number;
  sessionId: number;
  role: 'user' | 'model';
  content: string;
  createdAt: string;
}

export interface GuidanceSessionRecord {
  id: number;
  ownerUserId: number;
  studentId: number;
  driveId: number | null;
  title: string;
  focusMode: (typeof GUIDANCE_FOCUS_MODES)[number];
  model: (typeof GUIDANCE_MODELS)[number];
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GuidanceSessionDetail {
  session: GuidanceSessionRecord;
  messages: GuidanceSessionMessageRecord[];
}

export const STUDENT_PLACEMENT_OUTCOMES = [
  'placed',
  'offer_pending',
  'interviewing',
  'in_review',
  'unplaced',
] as const;
export type StudentPlacementOutcome = (typeof STUDENT_PLACEMENT_OUTCOMES)[number];

export interface StudentRosterApplicationDetail {
  applicationId: number;
  driveId: number;
  companyName: string;
  roleTitle: string;
  packageMin: number;
  packageMax: number;
  status: ApplicationStatus;
  appliedAt: string;
  staffNotes: string | null;
}

export interface StudentRosterInterviewDetail {
  interviewId: number;
  companyName: string;
  roundNumber: number;
  roundTitle: string;
  scheduledAt: string;
  mode: InterviewMode;
  status: InterviewStatus;
}

export interface StudentRosterOfferDetail {
  offerId: number;
  companyName: string;
  roleTitle: string;
  packageAmount: number;
  status: OfferStatus;
  location: string;
  joiningDate: string;
}

export interface StudentPlacementRosterItem {
  studentId: number;
  userId: number;
  rollNumber: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  department: string;
  graduationYear: number;
  cgpa: number;
  activeBacklogs: number;
  isEligible: boolean;
  openDiscrepancyCount?: number;
  academicVerificationStatus?: 'pending' | 'verified' | 'needs_revision';
  verifiedProjectsCount: number;
  verifiedAchievementsCount: number;
  outcome: StudentPlacementOutcome;
  applicationsCount: number;
  activeInterviewsCount: number;
  placedCompanyName: string | null;
  placedRoleTitle: string | null;
  placedPackageInr: number | null;
  applications: StudentRosterApplicationDetail[];
  interviews: StudentRosterInterviewDetail[];
  offers: StudentRosterOfferDetail[];
}

export interface PlacementRosterSummary {
  totalStudents: number;
  placedCount: number;
  offerPendingCount: number;
  interviewingCount: number;
  inReviewCount: number;
  unplacedCount: number;
  placementRatePercent: number;
  averageAcceptedCtcInr: number;
  highestAcceptedCtcInr: number;
  totalApplications: number;
}

export interface PlacementRosterResponse {
  assignedDepartment: string | null;
  summary: PlacementRosterSummary;
  items: StudentPlacementRosterItem[];
}

export const platformSettingsSchema = z.object({
  id: z.number().int(),
  enableGuidanceBot: z.boolean(),
  enableStudentSelfSignup: z.boolean(),
  enableRecruiterInvites: z.boolean(),
  maintenanceBanner: z.string().nullable(),
  interviewRescheduleCutoffHours: z.number().int().optional(),
  offerValidityDays: z.number().int().optional(),
  updatedByName: z.string().nullable(),
  updatedAt: z.string(),
});
export type PlatformSettingsRecord = z.infer<typeof platformSettingsSchema>;

export interface PlatformPublicConfig {
  enableGuidanceBot: boolean;
  enableStudentSelfSignup: boolean;
  enableRecruiterInvites: boolean;
  maintenanceBanner: string | null;
  interviewRescheduleCutoffHours?: number;
  offerValidityDays?: number;
}

export const updatePlatformSettingsSchema = z.object({
  enableGuidanceBot: z.boolean().optional(),
  enableStudentSelfSignup: z.boolean().optional(),
  enableRecruiterInvites: z.boolean().optional(),
  maintenanceBanner: z.string().max(320).nullable().optional(),
  interviewRescheduleCutoffHours: z.coerce.number().int().min(0).max(168).optional(),
  offerValidityDays: z.coerce.number().int().min(1).max(60).optional(),
});
export type UpdatePlatformSettingsInput = z.infer<typeof updatePlatformSettingsSchema>;

export const uxFeedbackSchema = z.object({
  id: z.number().int(),
  userId: z.number().int(),
  userName: z.string(),
  userRole: z.enum(USER_ROLES),
  routePath: z.string(),
  category: z.enum(UX_FEEDBACK_CATEGORIES),
  message: z.string(),
  status: z.enum(UX_FEEDBACK_STATUSES),
  adminNotes: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type UxFeedbackRecord = z.infer<typeof uxFeedbackSchema>;

export const createUxFeedbackSchema = z.object({
  routePath: z.string().trim().min(1).max(160),
  category: z.enum(UX_FEEDBACK_CATEGORIES).default('ux_improvement'),
  message: z
    .string()
    .trim()
    .min(10, 'Describe what worked well or needs improvement (min 10 chars)')
    .max(1500),
});
export type CreateUxFeedbackInput = z.infer<typeof createUxFeedbackSchema>;

export const updateUxFeedbackSchema = z.object({
  status: z.enum(UX_FEEDBACK_STATUSES),
  adminNotes: z.string().max(600).nullable().optional(),
});
export type UpdateUxFeedbackInput = z.infer<typeof updateUxFeedbackSchema>;

export interface PlatformDiagnosticsPayload {
  uptimeSeconds: number;
  nodeVersion: string;
  dbEngine: string;
  connectedSseClients: number;
  aiConfigured: boolean;
  counts: {
    users: number;
    students: number;
    drives: number;
    applications: number;
    offers: number;
    pendingApprovals: number;
    openFeedback: number;
  };
}

export interface PlatformStudioOverviewResponse {
  settings: PlatformSettingsRecord;
  feedback: UxFeedbackRecord[];
  diagnostics: PlatformDiagnosticsPayload;
}

// Automated College-Ledger Verification, Discrepancy Queue, Student Correction & HR Roster Sign-Off Contracts

export const ledgerSyncRequestSchema = z.object({
  adapter: z.enum(['mock_erp', 'registrar_csv']).default('mock_erp'),
  batchYear: z.coerce.number().int().min(2019).max(2032).default(2027),
  csvText: z.string().max(1_500_000).optional(),
  dryRun: z.boolean().optional().default(false),
});
export type LedgerSyncRequestInput = z.infer<typeof ledgerSyncRequestSchema>;

export const verificationSyncRunSchema = z.object({
  id: z.number().int(),
  triggeredByUserId: z.number().int(),
  triggeredByName: z.string(),
  adapterType: z.enum(LEDGER_SOURCE_TYPES),
  batchYear: z.number().int(),
  totalRecords: z.number().int(),
  autoVerifiedCount: z.number().int(),
  discrepancyCount: z.number().int(),
  unmatchedRollCount: z.number().int(),
  status: z.enum(SYNC_RUN_STATUSES),
  summaryNote: z.string().nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
});
export type VerificationSyncRunRecord = z.infer<typeof verificationSyncRunSchema>;

export const verificationDiscrepancySchema = z.object({
  id: z.number().int(),
  studentId: z.number().int(),
  studentName: z.string(),
  studentRollNumber: z.string(),
  studentDepartment: z.string(),
  graduationYear: z.number().int(),
  syncRunId: z.number().int().nullable(),
  fieldName: z.string(),
  studentClaimedValue: z.string(),
  ledgerOfficialValue: z.string(),
  severity: z.enum(DISCREPANCY_SEVERITIES),
  status: z.enum(DISCREPANCY_STATUSES),
  reasonCode: z.enum(DISCREPANCY_REASON_CODES),
  studentExplanation: z.string().nullable(),
  evidenceDocumentId: z.number().int().nullable(),
  resolvedByName: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type VerificationDiscrepancyRecord = z.infer<typeof verificationDiscrepancySchema>;

export interface VerificationDiscrepancyQueueResponse {
  summary: {
    openCount: number;
    studentFixCount: number;
    resolvedCount: number;
    blockingStudentsCount: number;
    verifiedStudentsCount: number;
    totalCohortStudentsCount: number;
  };
  latestSyncRun: VerificationSyncRunRecord | null;
  syncRuns: VerificationSyncRunRecord[];
  discrepancies: VerificationDiscrepancyRecord[];
}

export const resolveDiscrepancySchema = z
  .object({
    action: z.enum(['sync_to_ledger', 'approve_override', 'request_student_correction', 'dismiss']),
    resolutionNote: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.action === 'approve_override' && (!val.resolutionNote || val.resolutionNote.length < 10)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Officer overrides require a written audit reason (minimum 10 characters).',
        path: ['resolutionNote'],
      });
    }
  });
export type ResolveDiscrepancyInput = z.infer<typeof resolveDiscrepancySchema>;

export const bulkResolveDiscrepanciesSchema = z.object({
  discrepancyIds: z
    .array(z.number().int().positive())
    .min(1, 'Select at least one discrepancy')
    .max(100),
  action: z.enum(['sync_to_ledger', 'request_student_correction']),
  resolutionNote: z.string().trim().max(500).optional(),
});
export type BulkResolveDiscrepanciesInput = z.infer<typeof bulkResolveDiscrepanciesSchema>;

export const studentDiscrepancyResponseSchema = z
  .object({
    action: z.enum(['accept_ledger', 'submit_correction']),
    correctedValue: z.string().trim().max(80).optional(),
    explanation: z.string().trim().max(600).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.action === 'submit_correction') {
      if (!val.correctedValue || val.correctedValue.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter your corrected academic value before submitting.',
          path: ['correctedValue'],
        });
      }
      if (!val.explanation || val.explanation.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Provide a short explanation or grade-card reference (min 8 chars).',
          path: ['explanation'],
        });
      }
    }
  });
export type StudentDiscrepancyResponseInput = z.infer<typeof studentDiscrepancyResponseSchema>;

export interface DriveHrRosterCandidate {
  applicationId: number;
  studentId: number;
  studentName: string;
  rollNumber: string;
  department: string;
  graduationYear: number;
  cgpa: number;
  tenthPercentage: number;
  twelfthPercentage: number;
  activeBacklogs: number;
  academicVerificationStatus: 'pending' | 'verified' | 'needs_revision';
  openDiscrepancyCount: number;
  employerSharingOptIn: boolean;
  applicationStatus: string;
  partition: 'ready' | 'excluded' | 'blocked';
  reasons: string[];
}

export interface DriveRosterSignoffRecord {
  id: number;
  driveId: number;
  signedOffByName: string;
  eligibleCount: number;
  excludedCount: number;
  blockedPendingCount: number;
  exclusionBreakdown: Array<{
    studentId: number;
    rollNumber: string;
    studentName: string;
    reason: string;
  }>;
  rosterChecksum: string;
  lockedForHr: boolean;
  note: string | null;
  exportedAt: string | null;
  createdAt: string;
}

export interface DriveHrRosterResponse {
  drive: {
    id: number;
    companyName: string;
    roleTitle: string;
    minCgpa: number;
    deadline: string;
  };
  readyCandidates: DriveHrRosterCandidate[];
  excludedCandidates: DriveHrRosterCandidate[];
  blockedCandidates: DriveHrRosterCandidate[];
  canExportHr: boolean;
  blockReason: string | null;
  latestSignoff: DriveRosterSignoffRecord | null;
}

export const driveHrSignoffSchema = z.object({
  excludeBlockedWithReason: z.boolean().default(false),
  note: z.string().trim().max(500).optional(),
});
export type DriveHrSignoffInput = z.infer<typeof driveHrSignoffSchema>;

export interface DocumentOcrExtractResponse {
  documentId: number;
  fileName: string;
  piiRedactedCount: number;
  redactedPreview: string;
  aiUsed: boolean;
  model: string | null;
  extractedClaims: {
    cgpa: number | null;
    tenthPercentage: number | null;
    twelfthPercentage: number | null;
    activeBacklogs: number | null;
    note: string;
  };
}

export interface MassDiscrepancyStudentSummary {
  studentId: number;
  userId: number;
  studentName: string;
  studentEmail: string;
  rollNumber: string;
  department: string;
  discrepancyCount: number;
  discrepancyIds: number[];
  fields: Array<{
    fieldName: string;
    claimedValue: string;
    officialValue: string;
    status: string;
  }>;
}

export interface MassDiscrepancyPreviewResponse {
  totalStudents: number;
  totalDiscrepancies: number;
  students: MassDiscrepancyStudentSummary[];
  defaultSubject: string;
  defaultMessage: string;
  mailtoHref: string;
  digestText: string;
}

export const massDiscrepancyNotifySchema = z.object({
  studentIds: z.array(z.number().int().positive()).max(500).optional(),
  includeStudentFixSubmitted: z.boolean().optional().default(true),
  subject: z
    .string()
    .trim()
    .min(5, 'Notification subject is required (min 5 chars)')
    .max(180)
    .optional(),
  customMessage: z.string().trim().max(2000).optional(),
});
export type MassDiscrepancyNotifyInput = z.infer<typeof massDiscrepancyNotifySchema>;

export interface MassDiscrepancyNotifyResult {
  notifiedStudentsCount: number;
  discrepanciesMarkedCount: number;
  recipientEmails: string[];
  subject: string;
  digestText: string;
  mailtoHref: string;
  summary: string;
}

export interface CompanyOutreachRecord {
  id: number;
  companyId: number | null;
  companyName: string;
  industry: string;
  hrContactName: string;
  hrEmail: string | null;
  hrPhone: string | null;
  stage: OutreachStage;
  targetRoles: string[];
  expectedCtcMinInr: number | null;
  expectedCtcMaxInr: number | null;
  assignedOfficerUserId: number;
  assignedOfficerName: string;
  nextFollowUpDate: string | null;
  notes: string;
  driveId: number | null;
  isSyntheticEstimate: boolean;
  createdAt: string;
  updatedAt: string;
}

export const createCompanyOutreachSchema = z.object({
  companyName: z.string().trim().min(2, 'Company name is required').max(120),
  industry: z.string().trim().min(2, 'Industry sector is required').max(100),
  hrContactName: z.string().trim().min(2, 'HR contact name is required').max(120),
  hrEmail: z.string().email('Enter a valid HR email').or(z.literal('')).nullable().optional(),
  hrPhone: z.string().trim().max(40).nullable().optional(),
  stage: z.enum(OUTREACH_STAGES).default('prospecting'),
  targetRoles: z.array(z.string().trim().min(1).max(80)).min(1, 'List at least one target role').max(10),
  expectedCtcMinInr: z.coerce.number().int().nonnegative().nullable().optional(),
  expectedCtcMaxInr: z.coerce.number().int().nonnegative().nullable().optional(),
  nextFollowUpDate: z.string().max(40).nullable().optional(),
  notes: z.string().trim().min(5, 'Add outreach status notes (min 5 chars)').max(1500),
});
export type CreateCompanyOutreachInput = z.infer<typeof createCompanyOutreachSchema>;

export const updateCompanyOutreachSchema = createCompanyOutreachSchema.partial();
export type UpdateCompanyOutreachInput = z.infer<typeof updateCompanyOutreachSchema>;

export const convertOutreachToDriveSchema = z.object({
  roleTitle: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(120).default('Bengaluru'),
  workMode: z.enum(WORK_MODES).default('hybrid'),
  packageMin: z.coerce.number().int().nonnegative(),
  packageMax: z.coerce.number().int().nonnegative(),
  minCgpa: z.coerce.number().min(0).max(10).default(7.0),
  eligibleDepartments: z.array(z.string().min(1)).default(['CSE', 'CSE (AI)', 'ECE']),
  deadline: z.string().min(8),
  description: z.string().trim().min(10).max(2000),
  requiredSkills: z.array(z.string().min(1)).default([]),
  preferredSkills: z.array(z.string().min(1)).default([]),
  backlogPolicy: z.string().max(240).default('No active backlogs'),
  bondDetails: z.string().max(240).default('No service bond'),
});
export type ConvertOutreachToDriveInput = z.infer<typeof convertOutreachToDriveSchema>;



