import { z } from 'zod';

export const ROADMAP_STATUSES = ['active', 'archived'] as const;
export type RoadmapStatus = (typeof ROADMAP_STATUSES)[number];

export const ROADMAP_GENERATORS = ['rules', 'ai'] as const;
export type RoadmapGenerator = (typeof ROADMAP_GENERATORS)[number];

export const MILESTONE_PHASES = ['foundations', 'build', 'prove', 'apply'] as const;
export type MilestonePhase = (typeof MILESTONE_PHASES)[number];

export const MILESTONE_STATUSES = [
  'not_started',
  'in_progress',
  'done',
  'blocked',
  'skipped',
] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const MILESTONE_SOURCE_TYPES = [
  'skill_gap',
  'drive_requirement',
  'feedback_tag',
  'event',
] as const;
export type MilestoneSourceType = (typeof MILESTONE_SOURCE_TYPES)[number];

export const MILESTONE_EVIDENCE_KINDS = ['link', 'certificate', 'note'] as const;
export type MilestoneEvidenceKind = (typeof MILESTONE_EVIDENCE_KINDS)[number];

export const MILESTONE_EVIDENCE_TRUST_LEVELS = [
  'self_claimed',
  'pending_verification',
  'verified',
  'unverified',
] as const;
export type MilestoneEvidenceTrust = (typeof MILESTONE_EVIDENCE_TRUST_LEVELS)[number];

export const TARGET_ROLES = [
  'full_stack',
  'backend_swe',
  'data_ml',
  'cloud_devops',
  'embedded_core',
  'product_analytics',
] as const;
export type TargetRole = (typeof TARGET_ROLES)[number];

export const TARGET_ROLE_LABELS: Readonly<Record<TargetRole, string>> = {
  full_stack: 'Full-Stack Software Engineer',
  backend_swe: 'Backend & Distributed Systems',
  data_ml: 'Data & ML Engineer',
  cloud_devops: 'Cloud & DevOps Engineer',
  embedded_core: 'Embedded & Core Systems',
  product_analytics: 'Product & Business Analytics',
};

export const PRACTICE_LEVELS = ['beginner', 'intermediate', 'interview_ready'] as const;
export type PracticeLevel = (typeof PRACTICE_LEVELS)[number];

export const PRACTICE_LEVEL_LABELS: Readonly<Record<PracticeLevel, string>> = {
  beginner: 'Beginner (Concept Foundations)',
  intermediate: 'Intermediate (Standard Drive Prep)',
  interview_ready: 'Interview-Ready (Timed Mocks & Depth)',
};

export const MILESTONE_RESOURCE_TYPES = [
  'youtube_course',
  'youtube_channel',
  'docs',
] as const;
export type MilestoneResourceType = (typeof MILESTONE_RESOURCE_TYPES)[number];

export const MILESTONE_RESOURCE_ORIGINS = ['curated', 'search_grounded'] as const;
export type MilestoneResourceOrigin = (typeof MILESTONE_RESOURCE_ORIGINS)[number];

export const ROADMAP_ACTIVITY_EVENT_TYPES = [
  'task_completed',
  'task_reopened',
  'milestone_completed',
  'milestone_status_changed',
  'proof_added',
  'videos_grounded',
] as const;
export type RoadmapActivityEventType = (typeof ROADMAP_ACTIVITY_EVENT_TYPES)[number];

export const MAX_ACTIVE_MILESTONES = 12;

export const generateRoadmapSchema = z.object({
  targetDriveId: z.number().int().positive().nullable().optional(),
  targetLabel: z.string().trim().min(2).max(160).optional(),
  targetRole: z.enum(TARGET_ROLES).optional().default('full_stack'),
  practiceLevel: z.enum(PRACTICE_LEVELS).optional().default('intermediate'),
  hoursPerWeek: z.number().int().min(1).max(60).optional().default(10),
  useAi: z.boolean().optional().default(true),
});
export type GenerateRoadmapInput = z.infer<typeof generateRoadmapSchema>;

export const proposedTaskDraftSchema = z.object({
  text: z.string().trim().min(2).max(240),
  done: z.boolean().optional().default(false),
});

export const proposedSourceDraftSchema = z.object({
  sourceType: z.enum(MILESTONE_SOURCE_TYPES),
  sourceRef: z.string().trim().min(1).max(120),
  label: z.string().trim().min(1).max(200),
});

export const proposedResourceDraftSchema = z.object({
  title: z.string().trim().min(2).max(180),
  channelName: z.string().trim().min(1).max(120),
  url: z.string().trim().url().max(500),
  resourceType: z.enum(MILESTONE_RESOURCE_TYPES).default('youtube_course'),
  reviewHighlight: z.string().trim().min(3).max(320),
  origin: z.enum(MILESTONE_RESOURCE_ORIGINS).default('curated'),
});
export type ProposedMilestoneResourceDraft = z.infer<typeof proposedResourceDraftSchema>;

export const proposedMilestoneDraftSchema = z.object({
  phase: z.enum(MILESTONE_PHASES),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(800),
  effortHours: z.number().int().min(1).max(80),
  dueDate: z.string().datetime(),
  position: z.number().int().min(1).max(MAX_ACTIVE_MILESTONES),
  tasks: z.array(proposedTaskDraftSchema).min(1).max(10),
  sources: z.array(proposedSourceDraftSchema).min(1).max(10),
  resources: z.array(proposedResourceDraftSchema).max(6).optional(),
});
export type ProposedMilestoneDraft = z.infer<typeof proposedMilestoneDraftSchema>;

export const proposedRoadmapPlanSchema = z.object({
  targetLabel: z.string().trim().min(2).max(160),
  targetRole: z.enum(TARGET_ROLES).optional(),
  practiceLevel: z.enum(PRACTICE_LEVELS).optional(),
  profileSnapshotSummary: z.string().trim().max(400).nullable().optional(),
  targetDriveId: z.number().int().positive().nullable().optional(),
  hoursPerWeek: z.number().int().min(1).max(60),
  generatedBy: z.enum(ROADMAP_GENERATORS),
  summary: z.string().trim().min(5).max(800),
  milestones: z.array(proposedMilestoneDraftSchema).min(1).max(MAX_ACTIVE_MILESTONES),
});
export type ProposedRoadmapPlan = z.infer<typeof proposedRoadmapPlanSchema>;

export const acceptRoadmapDiffSchema = z
  .object({
    proposalToken: z.string().trim().min(16).optional(),
    proposedPlan: proposedRoadmapPlanSchema.optional(),
  })
  .refine((v) => Boolean(v.proposalToken) || Boolean(v.proposedPlan), {
    message: 'Either proposalToken or proposedPlan is required to accept a roadmap update',
  });
export type AcceptRoadmapDiffInput = z.infer<typeof acceptRoadmapDiffSchema>;

export const patchMilestoneSchema = z
  .object({
    status: z.enum(MILESTONE_STATUSES).optional(),
    dueDate: z.string().datetime().optional(),
    tasks: z
      .array(
        z.object({
          id: z.number().int().positive(),
          done: z.boolean(),
        }),
      )
      .max(20)
      .optional(),
  })
  .refine(
    (v) => v.status !== undefined || v.dueDate !== undefined || (v.tasks !== undefined && v.tasks.length > 0),
    {
      message: 'Provide at least one field to update (status, dueDate, or tasks)',
    },
  );
export type PatchMilestoneInput = z.infer<typeof patchMilestoneSchema>;

export const createMilestoneEvidenceSchema = z.object({
  kind: z.enum(MILESTONE_EVIDENCE_KINDS),
  urlOrText: z.string().trim().min(2).max(1000),
});
export type CreateMilestoneEvidenceInput = z.infer<typeof createMilestoneEvidenceSchema>;

export const refreshMilestoneVideosSchema = z.object({
  topicHint: z.string().trim().min(2).max(120).optional(),
});
export type RefreshMilestoneVideosInput = z.infer<typeof refreshMilestoneVideosSchema>;

export const aiRoadmapMilestoneOutputSchema = z
  .object({
    skill: z.string().trim().min(1).max(80),
    phase: z.enum(MILESTONE_PHASES),
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().min(8).max(500),
    effortHours: z.number().int().min(1).max(40),
    tasks: z.array(z.string().trim().min(3).max(200)).min(1).max(6),
  })
  .strict();

export const aiRoadmapOutputSchema = z
  .object({
    summary: z.string().trim().min(8).max(500),
    milestones: z.array(aiRoadmapMilestoneOutputSchema).min(1).max(MAX_ACTIVE_MILESTONES),
  })
  .strict();
export type AiRoadmapOutput = z.infer<typeof aiRoadmapOutputSchema>;

export interface MilestoneTaskRecord {
  id: number;
  milestoneId: number;
  text: string;
  done: boolean;
  completedAt?: string | null;
}

export interface MilestoneSourceRecord {
  id: number;
  milestoneId: number;
  sourceType: MilestoneSourceType;
  sourceRef: string;
  label: string;
}

export interface MilestoneEvidenceRecord {
  id: number;
  milestoneId: number;
  kind: MilestoneEvidenceKind;
  urlOrText: string;
  trust: MilestoneEvidenceTrust;
  verifiedByName?: string | null;
  verificationNote?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
}

export interface MilestoneResourceRecord {
  id: number;
  milestoneId: number;
  title: string;
  channelName: string;
  url: string;
  resourceType: MilestoneResourceType;
  reviewHighlight: string;
  origin: MilestoneResourceOrigin;
  createdAt: string;
}

export interface MilestoneRecord {
  id: number;
  roadmapVersionId: number;
  phase: MilestonePhase;
  title: string;
  description: string;
  effortHours: number;
  dueDate: string;
  status: MilestoneStatus;
  completedAt?: string | null;
  position: number;
  tasks: MilestoneTaskRecord[];
  sources: MilestoneSourceRecord[];
  evidence: MilestoneEvidenceRecord[];
  resources?: MilestoneResourceRecord[];
}

export interface RoadmapRecord {
  id: number;
  studentId: number;
  targetLabel: string;
  targetRole?: TargetRole;
  practiceLevel?: PracticeLevel;
  profileSnapshotSummary?: string | null;
  targetDriveId: number | null;
  hoursPerWeek: number;
  status: RoadmapStatus;
  createdAt: string;
}

export interface RoadmapVersionRecord {
  id: number;
  roadmapId: number;
  version: number;
  generatedBy: RoadmapGenerator;
  createdAt: string;
  summary: string;
}

export interface RoadmapActivityLogRecord {
  id: number;
  roadmapId: number;
  milestoneId: number | null;
  milestoneTitle: string;
  taskId: number | null;
  eventType: RoadmapActivityEventType;
  summary: string;
  createdAt: string;
}

export interface NextUpTaskItem {
  milestoneId: number;
  milestoneTitle: string;
  phase: MilestonePhase;
  dueDate: string;
  effortHours: number;
  taskId: number;
  taskText: string;
}

export interface StudentProfileSignalsSnapshot {
  department: string;
  graduationYear: number;
  cgpa: number;
  tenthPercentage: number;
  twelfthPercentage: number;
  activeBacklogs: number;
  academicVerificationStatus: string;
  verifiedProjectsCount: number;
  verifiedAchievementsCount: number;
  totalAchievementsCount: number;
  completedInterviewsCount: number;
  skillCount: number;
  targetRole: TargetRole;
  practiceLevel: PracticeLevel;
}

export interface GapPriorityItem {
  skill: string;
  normalizedSkill: string;
  priorityScore: number;
  priorityRank: number;
  kind: 'required_skill' | 'preferred_skill' | 'proof_of_work' | 'application_readiness';
  phase: MilestonePhase;
  sourceType: MilestoneSourceType;
  nearestDeadline: string | null;
  drives: Array<{
    driveId: number;
    companyName: string;
    roleTitle: string;
    deadline: string;
  }>;
}

export interface RoadmapDiffMilestoneChange {
  title: string;
  phase: MilestonePhase;
  effortHours: number;
  dueDate: string;
  reason?: string;
}

export interface RoadmapDiffPayload {
  baseVersion: number;
  added: RoadmapDiffMilestoneChange[];
  updated: Array<{
    title: string;
    previousEffortHours: number;
    newEffortHours: number;
    previousDueDate: string;
    newDueDate: string;
    previousPhase: MilestonePhase;
    newPhase: MilestonePhase;
  }>;
  removed: RoadmapDiffMilestoneChange[];
  unchangedCount: number;
}

export interface GetRoadmapResponse {
  roadmap: RoadmapRecord | null;
  currentVersion: RoadmapVersionRecord | null;
  milestones: MilestoneRecord[];
  versions: RoadmapVersionRecord[];
  activityLogs?: RoadmapActivityLogRecord[];
  nextUpTasks?: NextUpTaskItem[];
  profileSignals?: StudentProfileSignalsSnapshot | null;
}

export interface GenerateRoadmapCreatedResponse {
  mode: 'created';
  roadmap: RoadmapRecord;
  currentVersion: RoadmapVersionRecord;
  milestones: MilestoneRecord[];
  gaps: GapPriorityItem[];
  activityLogs?: RoadmapActivityLogRecord[];
  nextUpTasks?: NextUpTaskItem[];
  profileSignals?: StudentProfileSignalsSnapshot | null;
}

export interface GenerateRoadmapDiffResponse {
  mode: 'diff';
  roadmapId: number;
  baseVersion: number;
  targetLabel: string;
  targetRole?: TargetRole;
  practiceLevel?: PracticeLevel;
  targetDriveId: number | null;
  hoursPerWeek: number;
  generatedBy: RoadmapGenerator;
  summary: string;
  diff: RoadmapDiffPayload;
  proposedPlan: ProposedRoadmapPlan;
  proposalToken: string;
  gaps: GapPriorityItem[];
}

export type GenerateRoadmapResponse =
  | GenerateRoadmapCreatedResponse
  | GenerateRoadmapDiffResponse;

export interface RefreshMilestoneVideosResponse {
  milestoneId: number;
  resources: MilestoneResourceRecord[];
  groundedWithSearch: boolean;
}

export const verifyMilestoneEvidenceSchema = z.object({
  trust: z.enum(['verified', 'unverified']),
  verificationNote: z.string().trim().max(500).optional(),
  promoteSkill: z.string().trim().min(1).max(60).optional(),
});
export type VerifyMilestoneEvidenceInput = z.infer<typeof verifyMilestoneEvidenceSchema>;

export interface OfficerMilestoneEvidenceItem {
  evidenceId: number;
  milestoneId: number;
  milestoneTitle: string;
  milestonePhase: MilestonePhase;
  roadmapId: number;
  targetRole: TargetRole;
  studentId: number;
  studentName: string;
  studentRollNumber: string;
  studentDepartment: string;
  graduationYear: number;
  kind: MilestoneEvidenceKind;
  urlOrText: string;
  trust: MilestoneEvidenceTrust;
  verifiedByName: string | null;
  verificationNote: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface OfficerCohortReadinessSummary {
  assignedDepartment: string | null;
  totalStudentsInScope: number;
  studentsWithActiveRoadmap: number;
  verifiedEvidenceCount: number;
  pendingEvidenceCount: number;
  topSkillGaps: Array<{
    skill: string;
    studentCount: number;
    percentOfCohortWithRoadmap: number;
  }>;
  departmentReadiness: Array<{
    department: string;
    totalStudents: number;
    activeRoadmaps: number;
    verifiedProofs: number;
    pendingProofs: number;
  }>;
  roleBreakdown: Array<{
    targetRole: TargetRole;
    roleLabel: string;
    studentCount: number;
  }>;
}

export interface RecruiterVerifiedSkillGrowthItem {
  skill: string;
  milestoneTitle: string;
  evidenceKind: MilestoneEvidenceKind;
  verifiedAt: string;
  verificationNote: string | null;
}
