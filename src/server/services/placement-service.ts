import type {
  AdminDashboardSummary,
  AdminPolicyOverviewResponse,
  AdminUserRecord,
  AnnouncementRecord,
  ApplicationEligibilitySnapshot,
  ApplicationListQuery,
  ApplicationRecord,
  AuditLogListQuery,
  AuditLogRecord,
  BulkIssueOffersInput,
  BulkOperationResult,
  BulkOperationSkippedItem,
  BulkScheduleInterviewsInput,
  BulkUpdateApplicationsInput,
  BulkVerifyPortfolioInput,
  CandidateInviteRecord,
  CandidateShortlistRecord,
  ChangePasswordInput,
  CompanyOutreachRecord,
  CompanyProfile,
  ConvertOutreachToDriveInput,
  CreateAnnouncementInput,
  CreateApplicationInput,
  CreateCandidateInviteInput,
  CreateCompanyInput,
  CreateCompanyOutreachInput,
  CreateDeletionRequestInput,
  CreateDriveInput,
  CreateFeedbackAppealInput,
  CreateInterviewExperienceInput,
  CreateInterviewInput,
  CreateInterviewScorecardInput,
  CreateOfferInput,
  CreateStudentAchievementInput,
  CreateStudentProjectInput,
  CreateStudentWaiverInput,
  CreateUxFeedbackInput,
  CsvImportResult,
  CsvImportStudentsInput,
  DeletionRequestRecord,
  DocumentType,
  DriveDossier,
  ExtendOfferValidityInput,
  FeedbackAppealRecord,
  InterviewExperienceRecord,
  InterviewRecord,
  InterviewScorecardRecord,
  NotificationRecord,
  OfferRecord,
  PaginatedResponse,
  PastAnalyticsSummary,
  PlacementDrive,
  PlacementPolicyConfig,
  PlacementRosterResponse,
  PlatformPublicConfig,
  PlatformSettingsRecord,
  PlatformStudioOverviewResponse,
  PrivacyConsent,
  RecruiterDashboardSummary,
  ReleasedInterviewFeedback,
  ReleaseInterviewFeedbackInput,
  ResolveFeedbackAppealInput,
  RespondCandidateInviteInput,
  StaffDashboardSummary,
  StudentAcademicClaimRecord,
  StudentAchievementRecord,
  StudentDashboardSummary,
  StudentDocumentMeta,
  StudentPolicyWaiverRecord,
  StudentProfile,
  StudentProjectRecord,
  ToggleShortlistInput,
  UpdateApplicationStatusInput,
  UpdateCompanyInput,
  UpdateCompanyOutreachInput,
  UpdateDeletionRequestInput,
  UpdateDriveInput,
  UpdateInterviewStatusInput,
  UpdateOfferStatusInput,
  UpdatePlacementPolicyInput,
  UpdatePlatformSettingsInput,
  UpdatePrivacyConsentInput,
  UpdateStudentProfileInput,
  UpdateUserGovernanceInput,
  UpdateUxFeedbackInput,
  UploadStudentDocumentInput,
  UserSummary,
  UxFeedbackRecord,
  VerificationQueueResponse,
  VerifiedStudentDossier,
  VerifyPortfolioItemInput,
} from '../../contracts/index.ts';
import {
  hasPermission,
  isDepartmentCoordinator,
  type ApplicationStatus,
} from '../../contracts/enums.ts';
import {
  computeOfferUpgradeDelta,
  computeStudentPolicySnapshot,
  createStudentWaiverRecord,
  evaluateDrivePolicyEligibility,
  formatTierLabel,
  getActivePlacementPolicy,
  getAdminPolicyOverview,
  getStudentPolicyContextMap,
  revokeStudentWaiverRecord,
  updatePlacementPolicyRecord,
} from './policy-engine.ts';
import { CACHE_KEYS, serverCache } from '../cache.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../errors.ts';
import { broadcastDriveEvent } from '../realtime/drive-events.ts';
import {
  createAnnouncementWithNotifications,
  createCandidateInviteRecord,
  createFeedbackAppealRecord,
  deleteStudentDocumentRecord,
  findInterviewConflicts,
  getStudentDocumentAccessContext,
  getStudentDocumentBinary,
  listAdminUsers,
  listCandidateInvites,
  listRecruiterShortlists,
  listVisibleAnnouncements,
  notifyAdminsPendingAccount,
  releaseInterviewFeedbackRecord,
  resolveFeedbackAppealRecord,
  respondCandidateInviteRecord,
  toggleRecruiterShortlistRecord,
  updateUserGovernanceRecord,
  upsertInterviewScorecardRecord,
  upsertStudentDocumentRecord,
} from '../repositories/enhancements-repository.ts';
import {
  bulkImportStudentsFromCsv,
  convertOutreachToDriveRecord,
  createCompanyOutreachRecord,
  createCompanyRecord,
  evaluateStudentDriveEligibility,
  exportApplicationsCsvData,
  getInterviewById,
  insertInterviewRecord,
  listAuditLogs,
  listCompaniesWithMetrics,
  listCompanyOutreachRecords,
  listInterviews,
  recordAuditLog,
  updateCompanyOutreachRecord,
  updateCompanyRecord,
  updateInterviewStatusRecord,
} from '../repositories/operations-repository.ts';
import {
  bookmarkDriveRecord,
  changeUserPassword,
  createDeletionRequestRecord,
  createDriveRecord,
  createInterviewExperienceRecord,
  createNotificationRecord,
  createStudentAchievementRecord,
  createStudentProjectRecord,
  deleteStudentAchievementRecord,
  deleteStudentProjectRecord,
  exportPlacementRosterCsvData,
  extendOfferValidityRecord,
  findActiveApplicationForStudentDrive,
  findDriveById,
  findRecruiterProfileByUserId,
  findStudentUserId,
  getAchievementProofBinary,
  getAdminDashboardData,
  getApplicationById,
  getDriveDossierRecord,
  getOfferById,
  getPastAnalyticsSummary,
  getPlacementRoster,
  getPrivacyConsentRecord,
  getRecruiterDashboardData,
  getStaffDashboardData,
  getStudentDashboardData,
  getStudentPortfolioByStudentId,
  getStudentProfileByUserId,
  getVerificationItemMeta,
  insertApplication,
  insertOffer,
  listApplications,
  listDeletionRequests,
  listDrives,
  listNotificationsForUser,
  listOffers,
  listVerificationQueue,
  listVerifiedTalentDossiers,
  markAllNotificationsReadRecord,
  markNotificationReadRecord,
  removeDriveBookmarkRecord,
  softDeleteApplicationRecord,
  updateApplicationStatusRecord,
  updateDeletionRequestStatusRecord,
  updateDriveRecord,
  updateOfferStatusRecord,
  updateStudentAchievementRecord,
  updateStudentProfile,
  updateStudentProjectRecord,
  upsertPrivacyConsentRecord,
  verifyPortfolioItemRecord,
} from '../repositories/placement-repository.ts';
import {
  createUxFeedbackRecord,
  getPlatformDiagnostics,
  getPlatformSettingsRecord,
  getPublicPlatformConfig,
  listUxFeedbackRecords,
  updatePlatformSettingsRecord,
  updateUxFeedbackRecord,
} from '../repositories/platform-repository.ts';

async function resolveRecruiterCompanyScope(user: UserSummary): Promise<string | undefined> {
  if (user.role !== 'recruiter') {
    return undefined;
  }
  const rp = await findRecruiterProfileByUserId(user.id);
  if (!rp) {
    throw new ForbiddenError('Recruiter account is not linked to a partner company');
  }
  return rp.companyName;
}

function resolveStaffDepartmentScope(user: UserSummary): string | null {
  if (user.role === 'staff' && user.assignedDepartment) {
    return user.assignedDepartment;
  }
  return null;
}

export async function getStudentProfileService(user: UserSummary): Promise<StudentProfile> {
  const profile = await getStudentProfileByUserId(user.id);
  if (!profile) {
    throw new NotFoundError('No student profile associated with the active account');
  }
  return profile;
}

export async function updateStudentProfileService(
  user: UserSummary,
  input: UpdateStudentProfileInput,
): Promise<StudentProfile> {
  return updateStudentProfile(user.id, input);
}

export async function getMyPortfolioService(user: UserSummary): Promise<{
  profile: StudentProfile;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
}> {
  const profile = await getStudentProfileService(user);
  const portfolio = await getStudentPortfolioByStudentId(profile.id);
  return {
    profile,
    projects: portfolio.projects,
    achievements: portfolio.achievements,
  };
}

export async function createStudentProjectService(
  user: UserSummary,
  input: CreateStudentProjectInput,
): Promise<StudentProjectRecord> {
  const profile = await getStudentProfileService(user);
  return createStudentProjectRecord(profile.id, input);
}

export async function updateStudentProjectService(
  user: UserSummary,
  projectId: number,
  input: CreateStudentProjectInput,
): Promise<StudentProjectRecord> {
  const profile = await getStudentProfileService(user);
  return updateStudentProjectRecord(profile.id, projectId, input);
}

export async function deleteStudentProjectService(
  user: UserSummary,
  projectId: number,
): Promise<void> {
  const profile = await getStudentProfileService(user);
  await deleteStudentProjectRecord(profile.id, projectId);
}

export async function createStudentAchievementService(
  user: UserSummary,
  input: CreateStudentAchievementInput,
): Promise<StudentAchievementRecord> {
  const profile = await getStudentProfileService(user);
  return createStudentAchievementRecord(profile.id, input);
}

export async function updateStudentAchievementService(
  user: UserSummary,
  achievementId: number,
  input: CreateStudentAchievementInput,
): Promise<StudentAchievementRecord> {
  const profile = await getStudentProfileService(user);
  return updateStudentAchievementRecord(profile.id, achievementId, input);
}

export async function deleteStudentAchievementService(
  user: UserSummary,
  achievementId: number,
): Promise<void> {
  const profile = await getStudentProfileService(user);
  await deleteStudentAchievementRecord(profile.id, achievementId);
}

export async function listVerificationQueueService(
  user: UserSummary,
): Promise<VerificationQueueResponse> {
  const deptScope = resolveStaffDepartmentScope(user);
  return listVerificationQueue(deptScope);
}

export async function verifyPortfolioItemService(params: {
  verifier: UserSummary;
  itemType: 'project' | 'achievement' | 'document' | 'academic';
  itemId: number;
  input: VerifyPortfolioItemInput;
}): Promise<
  | StudentProjectRecord
  | StudentAchievementRecord
  | StudentDocumentMeta
  | StudentAcademicClaimRecord
> {
  const deptScope = resolveStaffDepartmentScope(params.verifier);
  const meta = await getVerificationItemMeta(params.itemType, params.itemId);
  if (!meta) {
    throw new NotFoundError(`Verification ${params.itemType} record not found`);
  }
  if (deptScope && meta.studentDepartment !== deptScope) {
    throw new ForbiddenError(
      `Department faculty access is restricted to ${deptScope} submissions`,
    );
  }

  const result = await verifyPortfolioItemRecord({
    itemType: params.itemType,
    itemId: params.itemId,
    verifier: params.verifier,
    input: params.input,
  });

  if (result.studentUserId > 0) {
    const label =
      params.itemType === 'project'
        ? 'Project'
        : params.itemType === 'achievement'
          ? 'Achievement'
          : params.itemType === 'document'
            ? 'PDF Document'
            : 'Academic Credentials';
    const statusText =
      params.input.verificationStatus === 'verified'
        ? 'Verified by Faculty'
        : params.input.verificationStatus === 'needs_revision'
          ? 'Revision Requested'
          : 'Returned to Pending';
    await createNotificationRecord({
      userId: result.studentUserId,
      category: 'system',
      title: `${label} Verification Update: ${statusText}`,
      message: `"${result.itemTitle}" was reviewed by ${params.verifier.fullName}${
        params.input.verificationNote ? ` — "${params.input.verificationNote}"` : '.'
      }`,
      actionUrl: '/profile',
    });
  }

  await recordAuditLog({
    actor: params.verifier,
    action: 'PORTFOLIO_VERIFICATION_UPDATED',
    entityType: `student_${params.itemType}`,
    entityId: params.itemId,
    summary: `Marked ${params.itemType} "${result.itemTitle}" as ${params.input.verificationStatus}.`,
  });

  return result.item;
}

export async function listVerifiedTalentService(
  user: UserSummary,
  filters?: {
    department?: string;
    minCgpa?: number;
    search?: string;
    verifiedOnly?: boolean;
    eligibilityFilter?: 'all' | 'unplaced' | 'upgrade_eligible';
  },
): Promise<VerifiedStudentDossier[]> {
  const staffDeptScope = resolveStaffDepartmentScope(user);
  return listVerifiedTalentDossiers({
    respectEmployerConsent: user.role === 'recruiter',
    department: staffDeptScope ?? filters?.department,
    minCgpa: filters?.minCgpa,
    search: filters?.search,
    verifiedOnly: filters?.verifiedOnly,
    eligibilityFilter: filters?.eligibilityFilter,
  });
}

export async function listDrivesService(user?: UserSummary): Promise<PlacementDrive[]> {
  const all = await listDrives(user?.id);
  if (user?.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    if (companyScope) {
      return all.filter((d) => d.companyName.toLowerCase() === companyScope.toLowerCase());
    }
  }
  return all;
}

export async function getDriveDossierService(
  user: UserSummary,
  driveId: number,
): Promise<DriveDossier> {
  const dossier = await getDriveDossierRecord(driveId, user.id);
  if (user.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    if (companyScope && dossier.drive.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only inspect dossiers for their own company drives');
    }
  }
  return dossier;
}

export async function bookmarkDriveService(
  user: UserSummary,
  driveId: number,
): Promise<{ driveId: number; bookmarked: boolean }> {
  await bookmarkDriveRecord(user.id, driveId);
  return { driveId, bookmarked: true };
}

export async function unbookmarkDriveService(
  user: UserSummary,
  driveId: number,
): Promise<{ driveId: number; bookmarked: boolean }> {
  await removeDriveBookmarkRecord(user.id, driveId);
  return { driveId, bookmarked: false };
}

export async function createDriveService(
  actor: UserSummary,
  input: CreateDriveInput,
): Promise<PlacementDrive> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators may verify student records and rosters; only Campus Placement Officers, admins, or recruiters may publish drives.',
    );
  }
  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && input.companyName.trim().toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError(
        `Recruiters may only publish drives under their partner company (${companyScope})`,
      );
    }
  }
  if (input.packageMax < input.packageMin) {
    throw new BadRequestError('Maximum compensation cannot be lower than minimum compensation');
  }
  const created = await createDriveRecord(input);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);

  broadcastDriveEvent({
    type: 'drive:created',
    drive: created,
    timestamp: new Date().toISOString(),
  });

  await recordAuditLog({
    actor,
    action: 'DRIVE_PUBLISHED',
    entityType: 'drive',
    entityId: created.id,
    summary: `Published placement drive ${created.companyName} — ${created.roleTitle} (min CGPA ${created.minCgpa.toFixed(2)}).`,
  });

  return created;
}

export async function updateDriveService(
  actor: UserSummary,
  driveId: number,
  input: UpdateDriveInput,
): Promise<PlacementDrive> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot modify placement drives; contact a Campus Placement Officer.',
    );
  }
  const existing = await findDriveById(driveId);
  if (!existing) {
    throw new NotFoundError('Placement drive not found');
  }
  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && existing.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only edit drives for their own company');
    }
  }

  const nextMin = input.packageMin ?? existing.packageMin;
  const nextMax = input.packageMax ?? existing.packageMax;
  if (nextMax < nextMin) {
    throw new BadRequestError('Maximum compensation cannot be lower than minimum compensation');
  }

  const updated = await updateDriveRecord(driveId, input);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);

  broadcastDriveEvent({
    type: 'drive:updated',
    drive: updated,
    timestamp: new Date().toISOString(),
  });

  await recordAuditLog({
    actor,
    action: 'DRIVE_UPDATED',
    entityType: 'drive',
    entityId: updated.id,
    summary: `Updated placement drive ${updated.companyName} — ${updated.roleTitle} (status: ${updated.status}).`,
  });

  return updated;
}

export async function listCompaniesService(filters?: {
  search?: string;
  industry?: string;
}): Promise<CompanyProfile[]> {
  return listCompaniesWithMetrics(filters);
}

export async function createCompanyService(
  actor: UserSummary,
  input: CreateCompanyInput,
): Promise<CompanyProfile> {
  if (actor.role === 'recruiter') {
    throw new ForbiddenError('Only Placement Cell officers or admins may register new partner companies');
  }
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot register partner companies; use Campus Placement Officers or T&P leadership.',
    );
  }
  const created = await createCompanyRecord(input);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);
  await recordAuditLog({
    actor,
    action: 'COMPANY_CREATED',
    entityType: 'company',
    entityId: created.id,
    summary: `Registered recruiting partner ${created.name} (${created.industry}).`,
  });
  return created;
}

export async function updateCompanyService(
  actor: UserSummary,
  companyId: number,
  input: UpdateCompanyInput,
): Promise<CompanyProfile> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot edit partner company profiles; contact a Campus Placement Officer.',
    );
  }
  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    const allCompanies = await listCompaniesWithMetrics();
    const target = allCompanies.find((c) => c.id === companyId);
    if (!target) {
      throw new NotFoundError('Partner company profile not found');
    }
    if (companyScope && target.name.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only edit their own partner company profile');
    }
  }
  const updated = await updateCompanyRecord(companyId, input);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);
  await recordAuditLog({
    actor,
    action: 'COMPANY_UPDATED',
    entityType: 'company',
    entityId: updated.id,
    summary: `Updated partner profile and HR contacts for ${updated.name}.`,
  });
  return updated;
}

export async function getPastAnalyticsService(): Promise<PastAnalyticsSummary> {
  return getPastAnalyticsSummary();
}

export async function createInterviewExperienceService(
  input: CreateInterviewExperienceInput,
): Promise<InterviewExperienceRecord> {
  const created = await createInterviewExperienceRecord(input);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);
  return created;
}

export async function listApplicationsService(
  user: UserSummary,
  query: ApplicationListQuery,
): Promise<PaginatedResponse<ApplicationRecord>> {
  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    return listApplications(query, profile.id);
  }
  if (isDepartmentCoordinator(user)) {
    throw new ForbiddenError(
      'Department faculty coordinators monitor progress via Dept Roster and Verify & Ledger; full application pipeline belongs to Campus Placement Officers and recruiters.',
    );
  }
  const companyScope = await resolveRecruiterCompanyScope(user);
  const staffDeptScope = resolveStaffDepartmentScope(user);
  const scopedQuery: ApplicationListQuery = staffDeptScope
    ? { ...query, department: staffDeptScope }
    : query;
  return listApplications(scopedQuery, undefined, companyScope);
}

export async function getApplicationDetailService(
  user: UserSummary,
  applicationId: number,
): Promise<ApplicationRecord> {
  if (isDepartmentCoordinator(user)) {
    throw new ForbiddenError('Department coordinators cannot inspect individual company hiring pipelines');
  }
  const app = await getApplicationById(applicationId);
  if (!app) {
    throw new NotFoundError('Application record not found');
  }
  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    if (app.studentId !== profile.id) {
      throw new ForbiddenError('Students may only inspect their own applications');
    }
  }
  if (user.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    if (companyScope && app.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only inspect applications to their own company drives');
    }
  }
  const staffDeptScope = resolveStaffDepartmentScope(user);
  if (staffDeptScope && app.studentDepartment !== staffDeptScope) {
    throw new ForbiddenError(
      `Department coordinator access is restricted to ${staffDeptScope} applications`,
    );
  }
  return app;
}

const ALLOWED_APPLICATION_TRANSITIONS: Readonly<
  Record<ApplicationStatus, readonly ApplicationStatus[]>
> = {
  submitted: ['under_review', 'shortlisted', 'interviewing', 'offer_extended', 'rejected', 'withdrawn'],
  under_review: ['shortlisted', 'interviewing', 'offer_extended', 'rejected', 'withdrawn'],
  shortlisted: ['interviewing', 'offer_extended', 'rejected', 'withdrawn'],
  interviewing: ['offer_extended', 'rejected', 'withdrawn'],
  offer_extended: ['accepted', 'rejected', 'withdrawn'],
  accepted: [],
  rejected: [],
  withdrawn: [],
};

export async function submitApplicationService(
  user: UserSummary,
  input: CreateApplicationInput,
): Promise<ApplicationRecord> {
  const profile = await getStudentProfileService(user);
  const drive = await findDriveById(input.driveId);
  if (!drive) {
    throw new NotFoundError('Placement drive not found');
  }
  if (drive.status === 'closed' || drive.status === 'archived') {
    throw new BadRequestError('This placement drive is no longer accepting applications');
  }
  if (!profile.isEligible) {
    throw new ForbiddenError('Your account is currently marked ineligible for campus drives');
  }
  if (profile.academicVerificationStatus === 'needs_revision') {
    throw new BadRequestError(
      'Placement applications are paused because your academic verification requires revision. Resolve faculty feedback in My Dossier (/profile) before applying.',
    );
  }
  if ((profile.openDiscrepancyCount ?? 0) > 0) {
    throw new BadRequestError(
      `Placement applications are blocked: you have ${profile.openDiscrepancyCount} unresolved academic discrepancy(s) against the college ledger. Correct them in My Dossier (/profile) before applying.`,
    );
  }

  const portfolio = await getStudentPortfolioByStudentId(profile.id);
  const verifiedProjectsCount = portfolio.projects.filter(
    (p) => p.verificationStatus === 'verified',
  ).length;

  const evaluation = evaluateStudentDriveEligibility({
    profile,
    studentSkillsAndStack: [
      ...profile.skills,
      ...portfolio.projects.flatMap((p) => p.techStack),
    ],
    verifiedProjectsCount,
    drive,
  });

  if (!evaluation.eligible) {
    throw new BadRequestError(
      evaluation.failedRules[0] ?? 'You do not meet the eligibility rules for this drive',
    );
  }

  const policy = await getActivePlacementPolicy();
  const policyMap = await getStudentPolicyContextMap(policy, [profile.id]);
  const snapshot =
    policyMap.get(profile.id)?.snapshot ??
    computeStudentPolicySnapshot({
      policy,
      acceptedOffer: null,
      activeApplicationsCount: 0,
      activeWaivers: [],
    });

  const policyCheck = evaluateDrivePolicyEligibility({
    policy,
    snapshot,
    drivePackageMax: drive.packageMax,
  });
  if (!policyCheck.allowed) {
    throw new BadRequestError(
      policyCheck.reasons[0] ?? 'Blocked by campus placement tier or application cap policy',
    );
  }

  const existingId = await findActiveApplicationForStudentDrive(profile.id, drive.id);
  if (existingId !== null) {
    throw new ConflictError('You have already submitted an active application to this drive');
  }

  const eligibilitySnapshot: ApplicationEligibilitySnapshot = {
    evaluatedAt: new Date().toISOString(),
    cgpa: profile.cgpa,
    tenthPercentage: profile.tenthPercentage ?? 85,
    twelfthPercentage: profile.twelfthPercentage ?? 84,
    activeBacklogs: profile.activeBacklogs,
    academicVerificationStatus: profile.academicVerificationStatus ?? 'pending',
    openDiscrepancyCount: profile.openDiscrepancyCount ?? 0,
    minCgpaRequired: drive.eligibilityRules?.minCgpa ?? drive.minCgpa,
    maxBacklogsAllowed: drive.eligibilityRules?.maxBacklogs ?? 0,
    eligible: evaluation.eligible,
  };

  const created = await insertApplication(profile.id, input, profile.resumeUrl, eligibilitySnapshot);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);

  await createNotificationRecord({
    userId: user.id,
    category: 'application',
    title: `Application Submitted: ${drive.companyName}`,
    message: `Your application for ${drive.roleTitle} has been received by the placement office.`,
    actionUrl: '/applications',
  });

  return created;
}

export async function updateApplicationStatusService(
  user: UserSummary,
  applicationId: number,
  input: UpdateApplicationStatusInput,
): Promise<ApplicationRecord> {
  if (isDepartmentCoordinator(user)) {
    throw new ForbiddenError(
      'Department coordinators cannot transition hiring stages; only Campus Placement Officers and recruiters can update application status.',
    );
  }
  const existing = await getApplicationById(applicationId);
  if (!existing) {
    throw new NotFoundError('Application record not found');
  }
  if (user.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    if (companyScope && existing.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only advance candidates in their own company drives');
    }
  }
  const staffDeptScope = resolveStaffDepartmentScope(user);
  if (staffDeptScope && existing.studentDepartment !== staffDeptScope) {
    throw new ForbiddenError(
      `Department coordinator access is restricted to ${staffDeptScope} candidates`,
    );
  }
  if (existing.status === 'withdrawn') {
    throw new BadRequestError('Withdrawn applications cannot transition to a new stage');
  }
  if (existing.status !== input.status) {
    const allowedNext = ALLOWED_APPLICATION_TRANSITIONS[existing.status] ?? [];
    if (!allowedNext.includes(input.status)) {
      throw new BadRequestError(
        `Invalid application stage transition from "${existing.status}" to "${input.status}"`,
      );
    }
  }

  const updated = await updateApplicationStatusRecord(
    applicationId,
    input.status,
    input.staffNotes,
  );
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);

  const studentUserId = await findStudentUserId(existing.studentId);
  if (studentUserId !== null) {
    await createNotificationRecord({
      userId: studentUserId,
      category: 'application',
      title: `Application Stage Updated: ${existing.companyName}`,
      message: `Your application status for ${existing.roleTitle} is now "${input.status.replace(/_/g, ' ')}".`,
      actionUrl: '/applications',
    });
  }

  await recordAuditLog({
    actor: user,
    action: 'APPLICATION_STAGE_UPDATED',
    entityType: 'application',
    entityId: applicationId,
    summary: `Moved ${existing.studentName} (${existing.companyName} — ${existing.roleTitle}) from ${existing.status} to ${input.status}.`,
  });

  return updated;
}

export async function withdrawApplicationService(
  user: UserSummary,
  applicationId: number,
): Promise<void> {
  const existing = await getApplicationById(applicationId);
  if (!existing) {
    throw new NotFoundError('Application record not found');
  }
  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    if (existing.studentId !== profile.id) {
      throw new ForbiddenError('Students may only withdraw their own applications');
    }
  }
  if (existing.status === 'accepted') {
    throw new BadRequestError('Accepted offers cannot be withdrawn directly; contact placement staff');
  }

  await softDeleteApplicationRecord(applicationId);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);

  await recordAuditLog({
    actor: user,
    action: 'APPLICATION_WITHDRAWN',
    entityType: 'application',
    entityId: applicationId,
    summary: `Withdrew application #${applicationId} (${existing.studentName} — ${existing.companyName} ${existing.roleTitle}).`,
  });
}

export async function listInterviewsService(
  user: UserSummary,
  applicationId?: number,
): Promise<InterviewRecord[]> {
  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    return listInterviews({
      restrictStudentId: profile.id,
      applicationId,
      hideScorecard: true,
    });
  }
  if (user.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    return listInterviews({
      restrictCompanyName: companyScope,
      applicationId,
      hideScorecard: false,
    });
  }
  const deptScope = resolveStaffDepartmentScope(user);
  return listInterviews({
    departmentScope: deptScope,
    applicationId,
    hideScorecard: false,
  });
}

export async function createInterviewService(
  actor: UserSummary,
  input: CreateInterviewInput,
): Promise<InterviewRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot schedule interviews; contact a Campus Placement Officer or recruiter.',
    );
  }
  const application = await getApplicationById(input.applicationId);
  if (!application) {
    throw new NotFoundError('Referenced application not found');
  }
  if (application.status === 'withdrawn' || application.status === 'rejected') {
    throw new BadRequestError('Cannot schedule an interview for a withdrawn or rejected application');
  }
  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && application.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only schedule interviews for their own drives');
    }
  }
  const deptScope = resolveStaffDepartmentScope(actor);
  if (deptScope && application.studentDepartment !== deptScope) {
    throw new ForbiddenError(
      `Department coordinator access is restricted to ${deptScope} candidates`,
    );
  }

  const scheduledDate = new Date(input.scheduledAt);
  if (Number.isNaN(scheduledDate.getTime())) {
    throw new BadRequestError('Invalid interview date and time');
  }

  if (!input.allowConflictOverride) {
    const conflicts = await findInterviewConflicts({
      studentId: application.studentId,
      interviewerName: input.interviewerName,
      scheduledAt: scheduledDate,
      durationMinutes: input.durationMinutes,
    });
    if (conflicts.length > 0) {
      const first = conflicts[0]!;
      throw new ConflictError(
        `Time conflict detected: ${
          first.conflictType === 'student'
            ? `${first.studentName} already has a ${first.companyName} interview`
            : `${first.interviewerName} is already booked with ${first.studentName}`
        } at ${new Date(first.scheduledAt).toLocaleString('en-IN')}. Enable conflict override to force scheduling.`,
        { details: { conflicts } },
      );
    }
  }

  const created = await insertInterviewRecord({
    applicationId: application.id,
    studentId: application.studentId,
    driveId: application.driveId,
    creatorUserId: actor.id,
    input,
  });

  const studentUserId = await findStudentUserId(application.studentId);
  if (studentUserId !== null) {
    await createNotificationRecord({
      userId: studentUserId,
      category: 'interview',
      title: `Interview Scheduled: ${created.companyName}`,
      message: `Round ${created.roundNumber} (${created.roundTitle}) with ${created.interviewerName}. Please confirm your attendance.`,
      actionUrl: '/interviews',
    });
  }

  await recordAuditLog({
    actor,
    action: 'INTERVIEW_SCHEDULED',
    entityType: 'interview',
    entityId: created.id,
    summary: `Scheduled Round ${created.roundNumber} (${created.roundTitle}) for ${created.studentName} at ${created.companyName}.`,
  });

  return created;
}

export async function updateInterviewStatusService(
  user: UserSummary,
  interviewId: number,
  input: UpdateInterviewStatusInput,
): Promise<InterviewRecord> {
  const existing = await getInterviewById(interviewId, {
    hideScorecard: user.role === 'student',
  });
  if (!existing) {
    throw new NotFoundError('Interview slot not found');
  }

  if (existing.status === 'completed' || existing.status === 'cancelled') {
    throw new BadRequestError('Completed or cancelled interviews cannot be modified');
  }

  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    if (existing.studentId !== profile.id) {
      throw new ForbiddenError('Students may only respond to their own interview slots');
    }
    if (input.status !== 'confirmed' && input.status !== 'reschedule_requested') {
      throw new ForbiddenError('Students may only confirm a slot or request rescheduling');
    }
    if (
      input.scheduledAt !== undefined ||
      input.durationMinutes !== undefined ||
      input.mode !== undefined ||
      input.locationOrLink !== undefined ||
      input.interviewerName !== undefined
    ) {
      throw new ForbiddenError('Students cannot directly modify slot timing or panel details');
    }
    if (input.status === 'reschedule_requested') {
      if ((existing.rescheduleCount ?? 0) >= 1) {
        throw new BadRequestError(
          'Reschedule request limit (1 per interview round) has already been used',
        );
      }
      const settings = await getPlatformSettingsRecord();
      const cutoffHours = settings.interviewRescheduleCutoffHours ?? 24;
      const hoursUntilSlot =
        (new Date(existing.scheduledAt).getTime() - Date.now()) / 3_600_000;
      if (hoursUntilSlot < cutoffHours) {
        throw new BadRequestError(
          `Reschedule requests must be submitted at least ${cutoffHours} hours before the scheduled slot`,
        );
      }
    }
  } else if (user.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    if (companyScope && existing.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only manage interviews for their own company');
    }
  } else {
    if (isDepartmentCoordinator(user)) {
      throw new ForbiddenError(
        'Department coordinators cannot alter interview schedules; contact a Campus Placement Officer.',
      );
    }
    const deptScope = resolveStaffDepartmentScope(user);
    if (deptScope && existing.studentDepartment !== deptScope) {
      throw new ForbiddenError(
        `Department coordinator access is restricted to ${deptScope} interviews`,
      );
    }
  }

  if (user.role !== 'student' && input.scheduledAt !== undefined && !input.allowConflictOverride) {
    const nextDate = new Date(input.scheduledAt);
    if (Number.isNaN(nextDate.getTime())) {
      throw new BadRequestError('Invalid rescheduled interview date and time');
    }
    const conflicts = await findInterviewConflicts({
      studentId: existing.studentId,
      interviewerName: input.interviewerName ?? existing.interviewerName,
      scheduledAt: nextDate,
      durationMinutes: input.durationMinutes ?? existing.durationMinutes,
      excludeInterviewId: interviewId,
    });
    if (conflicts.length > 0) {
      const first = conflicts[0]!;
      throw new ConflictError(
        `Reschedule conflict detected: ${
          first.conflictType === 'student'
            ? `${first.studentName} already has a ${first.companyName} interview`
            : `${first.interviewerName} is already booked with ${first.studentName}`
        } at ${new Date(first.scheduledAt).toLocaleString('en-IN')}.`,
        { details: { conflicts } },
      );
    }
  }

  const updated = await updateInterviewStatusRecord(interviewId, input, {
    incrementRescheduleCount: user.role === 'student' && input.status === 'reschedule_requested',
    hideScorecard: user.role === 'student',
  });

  if (user.role !== 'student') {
    const studentUserId = await findStudentUserId(existing.studentId);
    if (studentUserId !== null) {
      const timeNote =
        input.scheduledAt !== undefined
          ? ` New slot: ${new Date(updated.scheduledAt).toLocaleString('en-IN')}.`
          : '';
      await createNotificationRecord({
        userId: studentUserId,
        category: 'interview',
        title: `Interview ${input.scheduledAt ? 'Rescheduled' : 'Status Updated'}: ${existing.companyName}`,
        message: `${existing.roundTitle} is now marked as ${input.status.replace(/_/g, ' ')}.${timeNote}`,
        actionUrl: '/interviews',
      });
    }
    await recordAuditLog({
      actor: user,
      action: input.scheduledAt ? 'INTERVIEW_RESCHEDULED' : 'INTERVIEW_UPDATED',
      entityType: 'interview',
      entityId: interviewId,
      summary: `Updated interview "${existing.roundTitle}" for ${existing.studentName} (${existing.companyName}) to ${input.status}.`,
    });
  }

  return updated;
}

export async function listOffersService(user: UserSummary): Promise<OfferRecord[]> {
  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    return listOffers(profile.id);
  }
  if (user.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    return listOffers(undefined, companyScope);
  }
  const allOffers = await listOffers();
  const deptScope = resolveStaffDepartmentScope(user);
  return deptScope ? allOffers.filter((o) => o.studentDepartment === deptScope) : allOffers;
}

export async function getOfferDetailService(
  user: UserSummary,
  offerId: number,
): Promise<OfferRecord> {
  const offer = await getOfferById(offerId);
  if (!offer) {
    throw new NotFoundError('Offer record not found');
  }
  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    if (offer.studentId !== profile.id) {
      throw new ForbiddenError('Students may only view their own offers');
    }
  }
  if (user.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(user);
    if (companyScope && offer.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only view offers from their own company');
    }
  }
  const deptScope = resolveStaffDepartmentScope(user);
  if (deptScope && offer.studentDepartment !== deptScope) {
    throw new ForbiddenError(`Department coordinator access is restricted to ${deptScope} offers`);
  }
  return offer;
}

export async function issueOfferService(
  actor: UserSummary,
  input: CreateOfferInput,
): Promise<OfferRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot issue placement offers; only recruiters, Campus Placement Officers, and admins may issue offers.',
    );
  }
  const application = await getApplicationById(input.applicationId);
  if (!application) {
    throw new NotFoundError('Referenced application does not exist');
  }
  if (
    application.status === 'withdrawn' ||
    application.status === 'rejected' ||
    application.status === 'accepted'
  ) {
    throw new BadRequestError(
      `Cannot issue a new offer for an application in "${application.status}" state`,
    );
  }
  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && application.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only issue offers for their own company drives');
    }
  }
  const deptScope = resolveStaffDepartmentScope(actor);
  if (deptScope && application.studentDepartment !== deptScope) {
    throw new ForbiddenError(`Department coordinator access is restricted to ${deptScope} students`);
  }

  const existingOffers = await listOffers(application.studentId);
  if (existingOffers.some((o) => o.applicationId === application.id)) {
    throw new ConflictError('An offer has already been issued for this application');
  }

  const created = await insertOffer(application, input);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);
  const studentUserId = await findStudentUserId(application.studentId);
  if (studentUserId !== null) {
    const lpa = (created.packageAmount / 100_000).toFixed(2);
    await createNotificationRecord({
      userId: studentUserId,
      category: 'offer',
      title: `Offer Extended: ${created.companyName}`,
      message: `${created.roleTitle} (₹${created.packageAmount.toLocaleString('en-IN')} / ₹${lpa} LPA) is ready for review.`,
      actionUrl: '/offers',
    });
  }

  await recordAuditLog({
    actor,
    action: 'OFFER_ISSUED',
    entityType: 'offer',
    entityId: created.id,
    summary: `Issued formal offer from ${created.companyName} (${created.roleTitle}) to ${created.studentName}.`,
  });

  return created;
}

export async function respondOfferService(
  user: UserSummary,
  offerId: number,
  input: UpdateOfferStatusInput,
): Promise<OfferRecord> {
  if (user.role !== 'student') {
    throw new ForbiddenError('Only students may accept or decline placement offers');
  }
  const offer = await getOfferById(offerId);
  if (!offer) {
    throw new NotFoundError('Offer record not found');
  }
  const profile = await getStudentProfileService(user);
  if (offer.studentId !== profile.id) {
    throw new ForbiddenError('Students may only respond to their own offers');
  }
  if (offer.status !== 'pending') {
    throw new BadRequestError('Only pending offers can be responded to');
  }
  if (offer.expiresAt && new Date(offer.expiresAt).getTime() <= Date.now()) {
    throw new BadRequestError(
      'This offer validity window has expired; ask the placement officer or recruiter to extend it',
    );
  }
  if (input.status !== 'accepted' && input.status !== 'declined') {
    throw new BadRequestError('Students may only accept or decline a pending offer');
  }
  const isInternshipOffer =
    offer.packageAmount <= 0 || /type=internship/i.test(offer.letterReference ?? '');
  if (input.status === 'accepted' && !isInternshipOffer) {
    const policy = await getActivePlacementPolicy();
    const policyMap = await getStudentPolicyContextMap(policy, [profile.id]);
    const bundle = policyMap.get(profile.id);
    if (bundle?.acceptedOffer && bundle.acceptedOffer.offerId !== offer.id) {
      const upgradeDelta = computeOfferUpgradeDelta({
        policy,
        offerId: offer.id,
        offerPackageAmount: offer.packageAmount,
        acceptedOffer: bundle.acceptedOffer,
        hasUpgradeBypassWaiver: bundle.snapshot.hasUpgradeBypassWaiver,
      });
      if (upgradeDelta && !upgradeDelta.meetsUpgradeRule) {
        throw new BadRequestError(
          `Campus upgrade policy prevents accepting this offer over ${upgradeDelta.existingAcceptedCompany} (requires ${formatTierLabel('dream')}/${formatTierLabel('super_dream')} upgrade ≥ ${policy.upgradeMultiplier.toFixed(2)}x CTC).`,
        );
      }
    }
  }

  const updated = await updateOfferStatusRecord(offerId, input.status);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);
  return updated;
}

export async function extendOfferValidityService(
  actor: UserSummary,
  offerId: number,
  input: ExtendOfferValidityInput,
): Promise<OfferRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot extend offer validity; contact a Campus Placement Officer or recruiter.',
    );
  }
  const offer = await getOfferById(offerId);
  if (!offer) {
    throw new NotFoundError('Offer record not found');
  }
  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && offer.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only extend offers from their own company');
    }
  }

  const updated = await extendOfferValidityRecord(offerId, input.extendDays, input.reason);

  const studentUserId = await findStudentUserId(offer.studentId);
  if (studentUserId !== null) {
    await createNotificationRecord({
      userId: studentUserId,
      category: 'offer',
      title: `Offer Validity Extended: ${offer.companyName}`,
      message: `Decision window for ${offer.roleTitle} extended by ${input.extendDays} day(s): "${input.reason.trim()}".`,
      actionUrl: '/offers',
    });
  }

  await recordAuditLog({
    actor,
    action: 'OFFER_VALIDITY_EXTENDED',
    entityType: 'offer',
    entityId: offerId,
    summary: `Extended offer #${offerId} (${offer.companyName} — ${offer.studentName}) by ${input.extendDays} day(s): ${input.reason.trim()}.`,
  });

  return updated;
}

export async function listAuditLogsService(
  user: UserSummary,
  query: AuditLogListQuery,
): Promise<PaginatedResponse<AuditLogRecord>> {
  const deptScope = resolveStaffDepartmentScope(user);
  return listAuditLogs(query, deptScope);
}

export async function bulkImportStudentsCsvService(
  actor: UserSummary,
  input: CsvImportStudentsInput,
): Promise<CsvImportResult> {
  const deptScope = resolveStaffDepartmentScope(actor);
  const result = await bulkImportStudentsFromCsv({
    csvText: input.csvText,
    departmentScope: deptScope,
  });

  await recordAuditLog({
    actor,
    action: 'STUDENTS_CSV_IMPORTED',
    entityType: 'student_cohort',
    entityId: null,
    summary: `Bulk CSV import processed: ${result.importedCount} student(s) imported, ${result.skippedCount} skipped.`,
  });

  return result;
}

export async function exportApplicationsCsvService(
  user: UserSummary,
  filters?: { department?: string; status?: string; applicationIds?: number[] },
): Promise<string> {
  const companyScope = await resolveRecruiterCompanyScope(user);
  const staffDeptScope = resolveStaffDepartmentScope(user);
  return exportApplicationsCsvData({
    restrictCompanyName: companyScope,
    departmentScope: staffDeptScope ?? filters?.department,
    status: filters?.status,
    applicationIds: filters?.applicationIds,
  });
}

export async function listNotificationsService(user: UserSummary): Promise<NotificationRecord[]> {
  return listNotificationsForUser(user.id);
}

export async function markNotificationReadService(
  user: UserSummary,
  notificationId: number,
): Promise<NotificationRecord> {
  return markNotificationReadRecord(user.id, notificationId);
}

export async function markAllNotificationsReadService(
  user: UserSummary,
): Promise<{ updated: number }> {
  const updated = await markAllNotificationsReadRecord(user.id);
  return { updated };
}

export async function getPrivacyConsentService(user: UserSummary): Promise<PrivacyConsent> {
  return getPrivacyConsentRecord(user.id);
}

export async function updatePrivacyConsentService(
  user: UserSummary,
  input: UpdatePrivacyConsentInput,
): Promise<PrivacyConsent> {
  return upsertPrivacyConsentRecord(user.id, input);
}

export async function exportMyDataService(user: UserSummary): Promise<{
  exportedAt: string;
  account: UserSummary;
  studentProfile: StudentProfile | null;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
  applications: ApplicationRecord[];
  offers: OfferRecord[];
  privacyConsent: PrivacyConsent;
  notifications: NotificationRecord[];
  deletionRequests: DeletionRequestRecord[];
}> {
  const [studentProfile, consent, userNotifications, deletions] = await Promise.all([
    user.role === 'student' ? getStudentProfileByUserId(user.id) : Promise.resolve(null),
    getPrivacyConsentRecord(user.id),
    listNotificationsForUser(user.id),
    listDeletionRequests(user.id),
  ]);

  const [apps, userOffers, portfolio] = studentProfile
    ? await Promise.all([
        listApplications({ page: 1, pageSize: 100 }, studentProfile.id),
        listOffers(studentProfile.id),
        getStudentPortfolioByStudentId(studentProfile.id),
      ])
    : [
        { items: [] as ApplicationRecord[] },
        [] as OfferRecord[],
        { projects: [] as StudentProjectRecord[], achievements: [] as StudentAchievementRecord[] },
      ];

  return {
    exportedAt: new Date().toISOString(),
    account: user,
    studentProfile,
    projects: portfolio.projects,
    achievements: portfolio.achievements,
    applications: apps.items,
    offers: userOffers,
    privacyConsent: consent,
    notifications: userNotifications,
    deletionRequests: deletions,
  };
}

export async function createDeletionRequestService(
  user: UserSummary,
  input: CreateDeletionRequestInput,
): Promise<DeletionRequestRecord> {
  return createDeletionRequestRecord(user.id, input);
}

export async function listDeletionRequestsService(
  user: UserSummary,
): Promise<DeletionRequestRecord[]> {
  if (user.role === 'admin') {
    return listDeletionRequests();
  }
  return listDeletionRequests(user.id);
}

export async function updateDeletionRequestService(
  actor: UserSummary,
  requestId: number,
  input: UpdateDeletionRequestInput,
): Promise<DeletionRequestRecord> {
  const updated = await updateDeletionRequestStatusRecord(requestId, input.status);
  await recordAuditLog({
    actor,
    action: 'DELETION_REQUEST_REVIEWED',
    entityType: 'deletion_request',
    entityId: requestId,
    summary: `Updated data erasure request #${requestId} (${updated.userEmail}) to ${input.status}.`,
  });
  return updated;
}

export async function getStudentDashboardService(
  user: UserSummary,
): Promise<StudentDashboardSummary> {
  return getStudentDashboardData(user.id);
}

export async function getStaffDashboardService(user: UserSummary): Promise<StaffDashboardSummary> {
  const deptScope = resolveStaffDepartmentScope(user);
  const [summary, recentAnnouncements] = await Promise.all([
    getStaffDashboardData(deptScope),
    listVisibleAnnouncements({ user }),
  ]);
  return {
    ...summary,
    recentAnnouncements: recentAnnouncements.slice(0, 4),
  };
}

export async function getAdminDashboardService(): Promise<AdminDashboardSummary> {
  return getAdminDashboardData();
}

export async function getRecruiterDashboardService(
  user: UserSummary,
): Promise<RecruiterDashboardSummary> {
  return getRecruiterDashboardData(user.id);
}

export async function changePasswordService(
  user: UserSummary,
  input: ChangePasswordInput,
): Promise<void> {
  await changeUserPassword(user.id, input.currentPassword, input.newPassword);
  await recordAuditLog({
    actor: user,
    action: 'PASSWORD_UPDATED',
    entityType: 'user',
    entityId: user.id,
    summary: `Updated account password for ${user.email}.`,
  });
}

export async function getPlacementRosterService(
  user: UserSummary,
  filters?: {
    department?: string;
    search?: string;
    outcome?: string;
    company?: string;
    page?: number;
    pageSize?: number;
  },
): Promise<PlacementRosterResponse> {
  const departmentScope = resolveStaffDepartmentScope(user);
  return getPlacementRoster({
    departmentScope,
    department: filters?.department,
    search: filters?.search,
    outcome: filters?.outcome,
    company: filters?.company,
    page: filters?.page,
    pageSize: filters?.pageSize,
  });
}

export async function exportPlacementRosterCsvService(
  user: UserSummary,
  filters?: {
    department?: string;
    search?: string;
    outcome?: string;
    company?: string;
  },
): Promise<string> {
  const departmentScope = resolveStaffDepartmentScope(user);
  return exportPlacementRosterCsvData({
    departmentScope,
    department: filters?.department,
    search: filters?.search,
    outcome: filters?.outcome,
    company: filters?.company,
  });
}

export async function getPlacementPolicyService(): Promise<PlacementPolicyConfig> {
  return getActivePlacementPolicy();
}

export async function getAdminPolicyOverviewService(): Promise<AdminPolicyOverviewResponse> {
  return getAdminPolicyOverview();
}

export async function updatePlacementPolicyService(
  actor: UserSummary,
  input: UpdatePlacementPolicyInput,
): Promise<PlacementPolicyConfig> {
  return updatePlacementPolicyRecord(actor, input);
}

export async function createStudentWaiverService(
  actor: UserSummary,
  input: CreateStudentWaiverInput,
): Promise<StudentPolicyWaiverRecord> {
  const created = await createStudentWaiverRecord(actor, input);
  const studentUserId = await findStudentUserId(created.studentId);
  if (studentUserId !== null) {
    await createNotificationRecord({
      userId: studentUserId,
      category: 'system',
      title: 'Placement Policy Waiver Granted',
      message: `Training & Placement Cell granted +${created.extraApplicationsAllowed} application slot(s)${created.allowUpgradeBypass ? ' and tier upgrade bypass' : ''}.`,
      actionUrl: '/drives',
    });
  }
  return created;
}

export async function revokeStudentWaiverService(
  actor: UserSummary,
  waiverId: number,
): Promise<StudentPolicyWaiverRecord> {
  const revoked = await revokeStudentWaiverRecord(actor, waiverId);
  const studentUserId = await findStudentUserId(revoked.studentId);
  if (studentUserId !== null) {
    await createNotificationRecord({
      userId: studentUserId,
      category: 'system',
      title: 'Placement Policy Waiver Revoked',
      message: `Your earlier campus policy waiver (#${revoked.id}) has been closed by ${actor.fullName}.`,
      actionUrl: '/drives',
    });
  }
  return revoked;
}

export async function bulkUpdateApplicationStatusService(
  actor: UserSummary,
  input: BulkUpdateApplicationsInput,
): Promise<BulkOperationResult> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot perform bulk application stage transitions; only Campus Placement Officers and recruiters can.',
    );
  }
  const uniqueIds = Array.from(new Set(input.applicationIds));
  const companyScope = await resolveRecruiterCompanyScope(actor);
  const deptScope = resolveStaffDepartmentScope(actor);

  const succeededIds: number[] = [];
  const skipped: BulkOperationSkippedItem[] = [];
  const combinedNotes = [input.staffNotes?.trim(), input.overrideNote?.trim() ? `Policy note: ${input.overrideNote.trim()}` : '']
    .filter(Boolean)
    .join(' · ');

  for (const appId of uniqueIds) {
    const existing = await getApplicationById(appId);
    if (!existing) {
      skipped.push({ id: appId, label: `Application #${appId}`, reason: 'Application not found' });
      continue;
    }
    const label = `${existing.studentName} (${existing.companyName})`;
    if (companyScope && existing.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      skipped.push({ id: appId, label, reason: `Out of recruiter company scope (${companyScope} only)` });
      continue;
    }
    if (deptScope && existing.studentDepartment !== deptScope) {
      skipped.push({ id: appId, label, reason: `Out of department scope (${deptScope} only)` });
      continue;
    }
    if (existing.status === 'withdrawn') {
      skipped.push({ id: appId, label, reason: 'Withdrawn applications cannot change stage' });
      continue;
    }
    if (existing.status !== input.status) {
      const allowedNext = ALLOWED_APPLICATION_TRANSITIONS[existing.status] ?? [];
      if (!allowedNext.includes(input.status)) {
        skipped.push({
          id: appId,
          label,
          reason: `Cannot transition from "${existing.status}" to "${input.status}"`,
        });
        continue;
      }
    }

    await updateApplicationStatusRecord(
      appId,
      input.status,
      combinedNotes.length > 0 ? combinedNotes : undefined,
    );

    const studentUserId = await findStudentUserId(existing.studentId);
    if (studentUserId !== null) {
      await createNotificationRecord({
        userId: studentUserId,
        category: 'application',
        title: `Application Stage Updated: ${existing.companyName}`,
        message: `Your application status for ${existing.roleTitle} is now "${input.status.replace(/_/g, ' ')}".`,
        actionUrl: '/applications',
      });
    }
    succeededIds.push(appId);
  }

  if (succeededIds.length > 0) {
    serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);
    await recordAuditLog({
      actor,
      action: 'APPLICATIONS_BULK_UPDATED',
      entityType: 'application_batch',
      entityId: succeededIds.join(','),
      summary: `Bulk transitioned ${succeededIds.length} application(s) to "${input.status}" (${skipped.length} skipped)${input.overrideNote ? ` — Note: ${input.overrideNote.trim()}` : ''}.`,
    });
  }

  return {
    action: 'bulk_status_update',
    totalRequested: uniqueIds.length,
    succeededCount: succeededIds.length,
    skippedCount: skipped.length,
    succeededIds,
    skipped,
    summary: `Moved ${succeededIds.length} application(s) to ${input.status.replace(/_/g, ' ')}; skipped ${skipped.length}.`,
  };
}

export async function bulkScheduleInterviewsService(
  actor: UserSummary,
  input: BulkScheduleInterviewsInput,
): Promise<BulkOperationResult> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot bulk schedule interviews; only Campus Placement Officers and recruiters can.',
    );
  }
  const baseDate = new Date(input.firstSlotAt);
  if (Number.isNaN(baseDate.getTime())) {
    throw new BadRequestError('Invalid first slot date and time');
  }

  const uniqueIds = Array.from(new Set(input.applicationIds));
  const companyScope = await resolveRecruiterCompanyScope(actor);
  const deptScope = resolveStaffDepartmentScope(actor);

  const succeededIds: number[] = [];
  const skipped: BulkOperationSkippedItem[] = [];
  const stepMs = (input.durationMinutes + input.gapMinutes) * 60_000;
  let slotOffsetIndex = 0;

  for (const appId of uniqueIds) {
    const application = await getApplicationById(appId);
    if (!application) {
      skipped.push({ id: appId, label: `Application #${appId}`, reason: 'Application not found' });
      continue;
    }
    const label = `${application.studentName} (${application.companyName})`;
    if (companyScope && application.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      skipped.push({ id: appId, label, reason: `Out of recruiter company scope (${companyScope} only)` });
      continue;
    }
    if (deptScope && application.studentDepartment !== deptScope) {
      skipped.push({ id: appId, label, reason: `Out of department scope (${deptScope} only)` });
      continue;
    }
    if (application.status === 'withdrawn' || application.status === 'rejected') {
      skipped.push({
        id: appId,
        label,
        reason: `Cannot schedule interview for ${application.status} application`,
      });
      continue;
    }

    const slotDate = new Date(baseDate.getTime() + slotOffsetIndex * stepMs);

    if (!input.allowConflictOverride) {
      const conflicts = await findInterviewConflicts({
        studentId: application.studentId,
        interviewerName: input.interviewerName,
        scheduledAt: slotDate,
        durationMinutes: input.durationMinutes,
      });
      if (conflicts.length > 0) {
        const first = conflicts[0]!;
        skipped.push({
          id: appId,
          label,
          reason: `Scheduling conflict (${first.conflictType} busy with ${first.companyName} at ${slotDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})`,
        });
        continue;
      }
    }

    slotOffsetIndex += 1;

    const created = await insertInterviewRecord({
      applicationId: application.id,
      studentId: application.studentId,
      driveId: application.driveId,
      creatorUserId: actor.id,
      input: {
        applicationId: application.id,
        roundNumber: input.roundNumber,
        roundTitle: input.roundTitle,
        scheduledAt: slotDate.toISOString(),
        durationMinutes: input.durationMinutes,
        mode: input.mode,
        locationOrLink: input.locationOrLink,
        interviewerName: input.interviewerName,
        notes: input.notes,
        allowConflictOverride: Boolean(input.allowConflictOverride),
      },
    });

    const studentUserId = await findStudentUserId(application.studentId);
    if (studentUserId !== null) {
      await createNotificationRecord({
        userId: studentUserId,
        category: 'interview',
        title: `Interview Scheduled: ${created.companyName}`,
        message: `Round ${created.roundNumber} (${created.roundTitle}) scheduled at ${slotDate.toLocaleString('en-IN')}. Confirm your slot.`,
        actionUrl: '/interviews',
      });
    }

    succeededIds.push(appId);
  }

  if (succeededIds.length > 0) {
    await recordAuditLog({
      actor,
      action: 'INTERVIEWS_BULK_SCHEDULED',
      entityType: 'interview_batch',
      entityId: succeededIds.join(','),
      summary: `Scheduled staggered ${input.roundTitle} (Round ${input.roundNumber}) slots for ${succeededIds.length} candidate(s) (${input.durationMinutes}m + ${input.gapMinutes}m buffer).`,
    });
  }

  return {
    action: 'bulk_schedule_interviews',
    totalRequested: uniqueIds.length,
    succeededCount: succeededIds.length,
    skippedCount: skipped.length,
    succeededIds,
    skipped,
    summary: `Scheduled ${succeededIds.length} staggered interview slot(s); skipped ${skipped.length}.`,
  };
}

export async function bulkIssueOffersService(
  actor: UserSummary,
  input: BulkIssueOffersInput,
): Promise<BulkOperationResult> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot bulk issue placement offers; only recruiters, Campus Placement Officers, and admins may issue offers.',
    );
  }
  const uniqueIds = Array.from(new Set(input.applicationIds));
  const companyScope = await resolveRecruiterCompanyScope(actor);
  const deptScope = resolveStaffDepartmentScope(actor);

  const succeededIds: number[] = [];
  const skipped: BulkOperationSkippedItem[] = [];

  for (const appId of uniqueIds) {
    const application = await getApplicationById(appId);
    if (!application) {
      skipped.push({ id: appId, label: `Application #${appId}`, reason: 'Application not found' });
      continue;
    }
    const label = `${application.studentName} (${application.companyName})`;
    if (companyScope && application.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      skipped.push({ id: appId, label, reason: `Out of recruiter company scope (${companyScope} only)` });
      continue;
    }
    if (deptScope && application.studentDepartment !== deptScope) {
      skipped.push({ id: appId, label, reason: `Out of department scope (${deptScope} only)` });
      continue;
    }
    if (
      application.status === 'withdrawn' ||
      application.status === 'rejected' ||
      application.status === 'accepted'
    ) {
      skipped.push({
        id: appId,
        label,
        reason: `Cannot issue offer for ${application.status} application`,
      });
      continue;
    }

    const existingOffers = await listOffers(application.studentId);
    if (existingOffers.some((o) => o.applicationId === application.id)) {
      skipped.push({ id: appId, label, reason: 'An offer has already been issued for this application' });
      continue;
    }

    const created = await insertOffer(application, {
      applicationId: application.id,
      packageAmount: input.packageAmount,
      currency: input.currency,
      joiningDate: input.joiningDate,
      location: input.location,
    });

    const studentUserId = await findStudentUserId(application.studentId);
    if (studentUserId !== null) {
      const lpa = (created.packageAmount / 100_000).toFixed(2);
      await createNotificationRecord({
        userId: studentUserId,
        category: 'offer',
        title: `Offer Extended: ${created.companyName}`,
        message: `${created.roleTitle} (₹${created.packageAmount.toLocaleString('en-IN')} / ₹${lpa} LPA) is ready for your decision.`,
        actionUrl: '/offers',
      });
    }

    succeededIds.push(appId);
  }

  if (succeededIds.length > 0) {
    serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);
    const lpa = (input.packageAmount / 100_000).toFixed(2);
    await recordAuditLog({
      actor,
      action: 'OFFERS_BULK_ISSUED',
      entityType: 'offer_batch',
      entityId: succeededIds.join(','),
      summary: `Issued ${succeededIds.length} formal placement offer(s) at ₹${lpa} LPA (${skipped.length} skipped).`,
    });
  }

  return {
    action: 'bulk_issue_offers',
    totalRequested: uniqueIds.length,
    succeededCount: succeededIds.length,
    skippedCount: skipped.length,
    succeededIds,
    skipped,
    summary: `Issued ${succeededIds.length} offer(s); skipped ${skipped.length}.`,
  };
}

export async function bulkVerifyPortfolioService(
  verifier: UserSummary,
  input: BulkVerifyPortfolioInput,
): Promise<BulkOperationResult> {
  const deptScope = resolveStaffDepartmentScope(verifier);
  const fullQueue = await listVerificationQueue(null);
  const projectMap = new Map(fullQueue.projects.map((p) => [p.id, p]));
  const achievementMap = new Map(fullQueue.achievements.map((a) => [a.id, a]));
  const documentMap = new Map(fullQueue.documents.map((d) => [d.id, d]));
  const academicMap = new Map(fullQueue.academicClaims.map((c) => [c.studentId, c]));

  const seenKeys = new Set<string>();
  const uniqueItems: Array<{
    itemType: 'project' | 'achievement' | 'document' | 'academic';
    itemId: number;
  }> = [];
  for (const item of input.items) {
    const key = `${item.itemType}:${item.itemId}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueItems.push(item);
    }
  }

  const succeededIds: number[] = [];
  const skipped: BulkOperationSkippedItem[] = [];

  for (const target of uniqueItems) {
    let label = '';
    let itemDepartment: string | undefined;

    if (target.itemType === 'project') {
      const record = projectMap.get(target.itemId);
      if (!record) {
        skipped.push({
          id: target.itemId,
          label: `project #${target.itemId}`,
          reason: 'Project submission not found',
        });
        continue;
      }
      label = `${record.title} (${record.studentName ?? 'Student'})`;
      itemDepartment = record.studentDepartment;
    } else if (target.itemType === 'achievement') {
      const record = achievementMap.get(target.itemId);
      if (!record) {
        skipped.push({
          id: target.itemId,
          label: `achievement #${target.itemId}`,
          reason: 'Achievement submission not found',
        });
        continue;
      }
      label = `${record.title} (${record.studentName ?? 'Student'})`;
      itemDepartment = record.studentDepartment;
    } else if (target.itemType === 'document') {
      const record = documentMap.get(target.itemId);
      if (!record) {
        skipped.push({
          id: target.itemId,
          label: `document #${target.itemId}`,
          reason: 'PDF document not found',
        });
        continue;
      }
      label = `${record.docType.toUpperCase()} PDF (${record.studentName ?? 'Student'})`;
      itemDepartment = record.studentDepartment;
    } else {
      const record = academicMap.get(target.itemId);
      if (!record) {
        skipped.push({
          id: target.itemId,
          label: `academic #${target.itemId}`,
          reason: 'Student academic record not found',
        });
        continue;
      }
      label = `CGPA ${record.cgpa.toFixed(2)} (${record.studentName})`;
      itemDepartment = record.studentDepartment;
    }

    if (deptScope && itemDepartment !== deptScope) {
      skipped.push({
        id: target.itemId,
        label,
        reason: `Out of department scope (${deptScope} only)`,
      });
      continue;
    }

    const result = await verifyPortfolioItemRecord({
      itemType: target.itemType,
      itemId: target.itemId,
      verifier,
      input: {
        verificationStatus: input.verificationStatus,
        verificationNote: input.verificationNote,
      },
    });

    if (result.studentUserId > 0) {
      const typeLabel =
        target.itemType === 'project'
          ? 'Project'
          : target.itemType === 'achievement'
            ? 'Achievement'
            : target.itemType === 'document'
              ? 'PDF Document'
              : 'Academic Credentials';
      const statusText =
        input.verificationStatus === 'verified'
          ? 'Verified by Faculty'
          : input.verificationStatus === 'needs_revision'
            ? 'Revision Requested'
            : 'Returned to Pending';
      await createNotificationRecord({
        userId: result.studentUserId,
        category: 'system',
        title: `${typeLabel} Verification Update: ${statusText}`,
        message: `"${result.itemTitle}" was reviewed by ${verifier.fullName}${
          input.verificationNote ? ` — "${input.verificationNote}"` : '.'
        }`,
        actionUrl: '/profile',
      });
    }

    succeededIds.push(target.itemId);
  }

  if (succeededIds.length > 0) {
    await recordAuditLog({
      actor: verifier,
      action: 'PORTFOLIO_BULK_VERIFIED',
      entityType: 'portfolio_batch',
      entityId: succeededIds.join(','),
      summary: `Batch marked ${succeededIds.length} verification item(s) as "${input.verificationStatus}" (${skipped.length} skipped).`,
    });
  }

  return {
    action: 'bulk_verify_portfolio',
    totalRequested: uniqueItems.length,
    succeededCount: succeededIds.length,
    skippedCount: skipped.length,
    succeededIds,
    skipped,
    summary: `Updated ${succeededIds.length} claim(s) to ${input.verificationStatus.replace(/_/g, ' ')}; skipped ${skipped.length}.`,
  };
}

export async function uploadStudentDocumentService(
  user: UserSummary,
  input: UploadStudentDocumentInput,
): Promise<StudentDocumentMeta> {
  const profile = await getStudentProfileService(user);
  return upsertStudentDocumentRecord(profile.id, input);
}

export async function downloadStudentDocumentService(
  actor: UserSummary,
  studentId: number,
  docType: DocumentType,
): Promise<{ fileName: string; mimeType: string; buffer: Buffer }> {
  const companyScope = await resolveRecruiterCompanyScope(actor);
  const ctx = await getStudentDocumentAccessContext(studentId, companyScope);
  if (!ctx) {
    throw new NotFoundError('Student profile not found');
  }

  if (actor.role === 'student') {
    if (ctx.userId !== actor.id) {
      throw new ForbiddenError('Students may only download their own documents');
    }
  } else if (actor.role === 'staff') {
    const deptScope = resolveStaffDepartmentScope(actor);
    if (deptScope && ctx.department !== deptScope) {
      throw new ForbiddenError(
        `Department coordinator access is restricted to ${deptScope} student documents`,
      );
    }
  } else if (actor.role === 'recruiter') {
    if (!ctx.employerSharingOptIn && !ctx.appliedToCompany) {
      throw new ForbiddenError(
        'This student has restricted document sharing and has not applied to your company',
      );
    }
  }

  const doc = await getStudentDocumentBinary(studentId, docType);
  if (!doc) {
    throw new NotFoundError(`No uploaded ${docType} PDF found for this student`);
  }
  return doc;
}

export async function deleteStudentDocumentService(
  user: UserSummary,
  docType: DocumentType,
): Promise<{ deleted: boolean }> {
  const profile = await getStudentProfileService(user);
  const deleted = await deleteStudentDocumentRecord(profile.id, docType);
  if (!deleted) {
    throw new NotFoundError(`No ${docType} document uploaded`);
  }
  return { deleted: true };
}

export async function upsertInterviewScorecardService(
  actor: UserSummary,
  interviewId: number,
  input: CreateInterviewScorecardInput,
): Promise<InterviewScorecardRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot submit hiring scorecards; only interviewers and Campus Placement Officers can.',
    );
  }
  const existing = await getInterviewById(interviewId);
  if (!existing) {
    throw new NotFoundError('Interview slot not found');
  }

  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && existing.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only score interviews for their own company drives');
    }
  } else {
    const deptScope = resolveStaffDepartmentScope(actor);
    if (deptScope && existing.studentDepartment !== deptScope) {
      throw new ForbiddenError(
        `Department coordinator access is restricted to ${deptScope} interviews`,
      );
    }
  }

  const scorecard = await upsertInterviewScorecardRecord({
    interviewId,
    evaluator: actor,
    input,
  });

  await recordAuditLog({
    actor,
    action: 'INTERVIEW_SCORECARD_RECORDED',
    entityType: 'interview',
    entityId: interviewId,
    summary: `Submitted interview scorecard for ${existing.studentName} (${existing.companyName} — ${existing.roundTitle}): ${input.overallRecommendation.replace(/_/g, ' ')}.`,
  });

  return scorecard;
}

export async function releaseInterviewFeedbackService(
  actor: UserSummary,
  interviewId: number,
  input: ReleaseInterviewFeedbackInput,
): Promise<ReleasedInterviewFeedback> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot release recruiter interview feedback summaries.',
    );
  }
  const existing = await getInterviewById(interviewId, { hideScorecard: false });
  if (!existing) {
    throw new NotFoundError('Interview slot not found');
  }
  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && existing.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError(
        'Recruiters may only release interview feedback for their own company drives',
      );
    }
  }

  const released = await releaseInterviewFeedbackRecord({ interviewId, input });

  const studentUserId = await findStudentUserId(existing.studentId);
  if (studentUserId !== null) {
    await createNotificationRecord({
      userId: studentUserId,
      category: 'interview',
      title: `Interview Prep Tags Released: ${existing.companyName}`,
      message: `${existing.roundTitle} prep focus tags (${released.releasedTags.join(', ')}) are now available in Interviews and synced to your Roadmap.`,
      actionUrl: '/interviews',
    });
  }

  await recordAuditLog({
    actor,
    action: 'INTERVIEW_FEEDBACK_RELEASED',
    entityType: 'interview',
    entityId: interviewId,
    summary: `Released student-visible prep tags (${released.releasedTags.join(', ')}) for ${existing.studentName} (${existing.companyName}).`,
  });

  return released;
}

export async function createFeedbackAppealService(
  user: UserSummary,
  interviewId: number,
  input: CreateFeedbackAppealInput,
): Promise<FeedbackAppealRecord> {
  if (user.role !== 'student') {
    throw new ForbiddenError('Only students may file feedback appeals');
  }
  const profile = await getStudentProfileService(user);
  const appeal = await createFeedbackAppealRecord({
    interviewId,
    studentId: profile.id,
    input,
  });

  await recordAuditLog({
    actor: user,
    action: 'FEEDBACK_APPEAL_SUBMITTED',
    entityType: 'feedback_appeal',
    entityId: appeal.id,
    summary: `Filed feedback appeal for interview #${interviewId}.`,
  });

  return appeal;
}

export async function resolveFeedbackAppealService(
  actor: UserSummary,
  appealId: number,
  input: ResolveFeedbackAppealInput,
): Promise<FeedbackAppealRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot adjudicate placement interview feedback appeals; escalate to a Campus Placement Officer.',
    );
  }
  const resolved = await resolveFeedbackAppealRecord({
    appealId,
    officer: actor,
    input,
  });

  const studentUserId = await findStudentUserId(resolved.studentId);
  if (studentUserId !== null) {
    await createNotificationRecord({
      userId: studentUserId,
      category: 'interview',
      title: `Interview Appeal ${
        resolved.status === 'resolved_accepted' ? 'Accepted' : 'Reviewed'
      }`,
      message: `${actor.fullName} updated your feedback appeal: "${resolved.officerNote ?? ''}"`,
      actionUrl: '/interviews',
    });
  }

  await recordAuditLog({
    actor,
    action: 'FEEDBACK_APPEAL_RESOLVED',
    entityType: 'feedback_appeal',
    entityId: appealId,
    summary: `Resolved feedback appeal #${appealId} as ${resolved.status}.`,
  });

  return resolved;
}

export async function listShortlistsService(user: UserSummary): Promise<CandidateShortlistRecord[]> {
  return listRecruiterShortlists(user.id);
}

export async function toggleShortlistService(
  user: UserSummary,
  input: ToggleShortlistInput,
): Promise<{ shortlisted: boolean; item: CandidateShortlistRecord | null }> {
  const companyScope = await resolveRecruiterCompanyScope(user);
  const ctx = await getStudentDocumentAccessContext(input.studentId, companyScope);
  if (!ctx) {
    throw new NotFoundError('Student profile not found');
  }
  if (user.role === 'recruiter' && !ctx.employerSharingOptIn) {
    throw new ForbiddenError('Candidate has not opted into employer talent discovery');
  }
  const deptScope = resolveStaffDepartmentScope(user);
  if (deptScope && ctx.department !== deptScope) {
    throw new ForbiddenError(`Department coordinator access is restricted to ${deptScope} students`);
  }

  return toggleRecruiterShortlistRecord({
    recruiterUserId: user.id,
    companyName: companyScope ?? 'Placement Cell',
    studentId: input.studentId,
    note: input.note,
  });
}

export async function listInvitesService(user: UserSummary): Promise<CandidateInviteRecord[]> {
  if (user.role === 'student') {
    const profile = await getStudentProfileService(user);
    return listCandidateInvites({ studentId: profile.id });
  }
  if (user.role === 'recruiter') {
    return listCandidateInvites({ recruiterUserId: user.id });
  }
  return listCandidateInvites({});
}

export async function createInviteService(
  actor: UserSummary,
  input: CreateCandidateInviteInput,
): Promise<CandidateInviteRecord> {
  const platformCfg = await getPublicPlatformConfig();
  if (!platformCfg.enableRecruiterInvites) {
    throw new ForbiddenError(
      'Direct recruiter drive invitations are currently paused by the Platform Administrator.',
    );
  }
  const drive = await findDriveById(input.driveId);
  if (!drive) {
    throw new NotFoundError('Target placement drive not found');
  }
  if (drive.status === 'closed' || drive.status === 'archived') {
    throw new BadRequestError('Cannot send invitations for a closed or archived drive');
  }

  if (actor.role === 'recruiter') {
    const companyScope = await resolveRecruiterCompanyScope(actor);
    if (companyScope && drive.companyName.toLowerCase() !== companyScope.toLowerCase()) {
      throw new ForbiddenError('Recruiters may only invite candidates to their own company drives');
    }
  }

  const ctx = await getStudentDocumentAccessContext(input.studentId, drive.companyName);
  if (!ctx) {
    throw new NotFoundError('Candidate profile not found');
  }
  if (actor.role === 'recruiter' && !ctx.employerSharingOptIn) {
    throw new ForbiddenError('Candidate has disabled employer talent discovery invites');
  }

  const invite = await createCandidateInviteRecord({
    recruiter: actor,
    companyName: drive.companyName,
    driveId: drive.id,
    studentId: input.studentId,
    message: input.message,
  });

  await createNotificationRecord({
    userId: ctx.userId,
    category: 'drive',
    title: `Direct Drive Invitation: ${drive.companyName}`,
    message: `${actor.fullName} invited you to apply for ${drive.roleTitle}. Review and apply from Placement Drives.`,
    actionUrl: '/drives',
  });

  await recordAuditLog({
    actor,
    action: 'CANDIDATE_INVITED',
    entityType: 'candidate_invite',
    entityId: invite.id,
    summary: `Invited ${invite.studentName} (${invite.studentRollNumber}) to apply for ${drive.companyName} — ${drive.roleTitle}.`,
  });

  return invite;
}

export async function respondInviteService(
  user: UserSummary,
  inviteId: number,
  input: RespondCandidateInviteInput,
): Promise<CandidateInviteRecord> {
  const profile = await getStudentProfileService(user);
  return respondCandidateInviteRecord({
    inviteId,
    studentId: profile.id,
    status: input.status,
  });
}

export async function listAnnouncementsService(user: UserSummary): Promise<AnnouncementRecord[]> {
  let studentDepartment: string | null = null;
  let recruiterCompany: string | null = null;

  if (user.role === 'student') {
    const profile = await getStudentProfileByUserId(user.id);
    studentDepartment = profile?.department ?? null;
  } else if (user.role === 'recruiter') {
    recruiterCompany = (await resolveRecruiterCompanyScope(user)) ?? null;
  }

  return listVisibleAnnouncements({
    user,
    studentDepartment,
    recruiterCompany,
  });
}

export async function createAnnouncementService(
  actor: UserSummary,
  input: CreateAnnouncementInput,
): Promise<{ announcement: AnnouncementRecord; notifiedCount: number }> {
  const companyScope = await resolveRecruiterCompanyScope(actor);
  const deptScope = resolveStaffDepartmentScope(actor);

  const normalizedInput: CreateAnnouncementInput = { ...input };

  if (actor.role === 'recruiter') {
    if (normalizedInput.targetScope === 'department') {
      throw new ForbiddenError('Recruiters cannot broadcast department-scoped announcements');
    }
    if (normalizedInput.targetScope === 'drive') {
      if (!normalizedInput.targetDriveId) {
        throw new BadRequestError('Select a target drive for drive-scoped announcements');
      }
      const drive = await findDriveById(normalizedInput.targetDriveId);
      if (!drive) {
        throw new NotFoundError('Target drive not found');
      }
      if (companyScope && drive.companyName.toLowerCase() !== companyScope.toLowerCase()) {
        throw new ForbiddenError('Recruiters may only publish announcements for their own company drives');
      }
    }
  } else if (actor.role === 'staff' && deptScope) {
    if (normalizedInput.targetScope === 'department') {
      if (normalizedInput.targetDepartment && normalizedInput.targetDepartment !== deptScope) {
        throw new ForbiddenError(`Department coordinators may only announce to ${deptScope}`);
      }
      normalizedInput.targetDepartment = deptScope;
    }
  }

  if (normalizedInput.targetScope === 'department' && !normalizedInput.targetDepartment?.trim()) {
    throw new BadRequestError('Select a department for department-scoped announcements');
  }
  if (normalizedInput.targetScope === 'drive' && !normalizedInput.targetDriveId) {
    throw new BadRequestError('Select a placement drive for drive-scoped announcements');
  }

  const result = await createAnnouncementWithNotifications({
    actor,
    companyName: companyScope ?? null,
    input: normalizedInput,
  });

  await recordAuditLog({
    actor,
    action: 'ANNOUNCEMENT_PUBLISHED',
    entityType: 'announcement',
    entityId: result.announcement.id,
    summary: `Published ${normalizedInput.priority} campus announcement "${result.announcement.title}" (notified ${result.notifiedCount} active user(s)).`,
  });

  return result;
}

export async function listAdminUsersService(filters?: {
  status?: string;
  role?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminUserRecord[]> {
  return listAdminUsers(filters);
}

export async function updateUserGovernanceService(
  actor: UserSummary,
  targetUserId: number,
  input: UpdateUserGovernanceInput,
): Promise<AdminUserRecord> {
  if (actor.id === targetUserId) {
    if (input.accountStatus && input.accountStatus !== 'active') {
      throw new BadRequestError('Administrators cannot suspend or deactivate their own active account');
    }
    if (input.role && input.role !== 'admin') {
      throw new BadRequestError('Administrators cannot remove their own admin role');
    }
  }

  const updated = await updateUserGovernanceRecord({
    targetUserId,
    reviewer: actor,
    input,
  });

  if (input.accountStatus === 'active') {
    await createNotificationRecord({
      userId: updated.id,
      category: 'system',
      title: 'Placify Institutional Account Approved',
      message: `Your ${updated.role} account has been verified and activated by ${actor.fullName}.`,
      actionUrl: '/',
    });
  }

  await recordAuditLog({
    actor,
    action: 'USER_GOVERNANCE_UPDATED',
    entityType: 'user',
    entityId: updated.id,
    summary: `Updated account governance for ${updated.fullName} (${updated.email}): status=${updated.accountStatus}, role=${updated.role}${
      input.resetPassword ? ', temporary password issued' : ''
    }.`,
  });

  return updated;
}

export async function notifyPendingSignupService(newUser: UserSummary): Promise<void> {
  await notifyAdminsPendingAccount(newUser);
}

export async function getPublicPlatformConfigService(): Promise<PlatformPublicConfig> {
  return getPublicPlatformConfig();
}

export async function getPlatformStudioOverviewService(): Promise<PlatformStudioOverviewResponse> {
  const [settings, feedback, diagnostics] = await Promise.all([
    getPlatformSettingsRecord(),
    listUxFeedbackRecords(),
    getPlatformDiagnostics(),
  ]);
  return { settings, feedback, diagnostics };
}

export async function updatePlatformSettingsService(
  actor: UserSummary,
  input: UpdatePlatformSettingsInput,
): Promise<PlatformSettingsRecord> {
  const updated = await updatePlatformSettingsRecord(actor, input);
  await recordAuditLog({
    actor,
    action: 'PLATFORM_SETTINGS_UPDATED',
    entityType: 'platform_settings',
    entityId: updated.id,
    summary: `Updated Platform Studio flags (guidance=${String(updated.enableGuidanceBot)}, selfSignup=${String(updated.enableStudentSelfSignup)}, invites=${String(updated.enableRecruiterInvites)}, banner=${updated.maintenanceBanner ? 'active' : 'none'}).`,
  });
  return updated;
}

export async function createUxFeedbackService(
  actor: UserSummary,
  input: CreateUxFeedbackInput,
): Promise<UxFeedbackRecord> {
  return createUxFeedbackRecord(actor, input);
}

export async function updateUxFeedbackService(
  actor: UserSummary,
  feedbackId: number,
  input: UpdateUxFeedbackInput,
): Promise<UxFeedbackRecord> {
  const updated = await updateUxFeedbackRecord(feedbackId, input);
  await recordAuditLog({
    actor,
    action: 'UX_FEEDBACK_TRIAGED',
    entityType: 'ux_feedback',
    entityId: updated.id,
    summary: `Triaged UX feedback #${updated.id} (${updated.routePath}) as ${updated.status}.`,
  });
  return updated;
}

export async function getAchievementProofBinaryService(
  actor: UserSummary,
  achievementId: number,
): Promise<{
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}> {
  const proof = await getAchievementProofBinary(achievementId);
  if (!proof) {
    throw new NotFoundError('Certificate proof file not found for this achievement');
  }

  if (actor.id === proof.studentUserId) {
    return {
      fileName: proof.fileName,
      mimeType: proof.mimeType,
      buffer: proof.buffer,
    };
  }

  if (hasPermission(actor.role, 'portfolio:verify')) {
    const deptScope = resolveStaffDepartmentScope(actor);
    if (deptScope && proof.studentDepartment !== deptScope) {
      throw new ForbiddenError(
        `Department coordinator access is restricted to ${deptScope} student certificates`,
      );
    }
    return {
      fileName: proof.fileName,
      mimeType: proof.mimeType,
      buffer: proof.buffer,
    };
  }

  throw new ForbiddenError('You are not authorized to preview this certificate proof');
}

export async function listCompanyOutreachService(
  actor: UserSummary,
  filters?: { stage?: string; search?: string },
): Promise<CompanyOutreachRecord[]> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Corporate Outreach Tracker is managed by Campus Placement Officers and T&P leadership.',
    );
  }
  return listCompanyOutreachRecords(filters);
}

export async function createCompanyOutreachService(
  actor: UserSummary,
  input: CreateCompanyOutreachInput,
): Promise<CompanyOutreachRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Only Campus Placement Officers and T&P leadership may log corporate outreach.',
    );
  }
  if (
    input.expectedCtcMinInr !== null &&
    input.expectedCtcMinInr !== undefined &&
    input.expectedCtcMaxInr !== null &&
    input.expectedCtcMaxInr !== undefined &&
    input.expectedCtcMaxInr < input.expectedCtcMinInr
  ) {
    throw new BadRequestError('Expected max CTC cannot be lower than min CTC');
  }
  const created = await createCompanyOutreachRecord(actor, input);
  await recordAuditLog({
    actor,
    action: 'CORPORATE_OUTREACH_LOGGED',
    entityType: 'company_outreach',
    entityId: created.id,
    summary: `Logged corporate outreach for ${created.companyName} (${created.stage.replace(/_/g, ' ')}) with HR ${created.hrContactName}.`,
  });
  return created;
}

export async function updateCompanyOutreachService(
  actor: UserSummary,
  outreachId: number,
  input: UpdateCompanyOutreachInput,
): Promise<CompanyOutreachRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Only Campus Placement Officers and T&P leadership may update corporate outreach.',
    );
  }
  if (
    input.expectedCtcMinInr !== null &&
    input.expectedCtcMinInr !== undefined &&
    input.expectedCtcMaxInr !== null &&
    input.expectedCtcMaxInr !== undefined &&
    input.expectedCtcMaxInr < input.expectedCtcMinInr
  ) {
    throw new BadRequestError('Expected max CTC cannot be lower than min CTC');
  }
  const updated = await updateCompanyOutreachRecord(outreachId, input);
  await recordAuditLog({
    actor,
    action: 'CORPORATE_OUTREACH_UPDATED',
    entityType: 'company_outreach',
    entityId: updated.id,
    summary: `Updated corporate outreach for ${updated.companyName} (stage: ${updated.stage}).`,
  });
  return updated;
}

export async function convertOutreachToDriveService(
  actor: UserSummary,
  outreachId: number,
  input: ConvertOutreachToDriveInput,
): Promise<{
  outreach: CompanyOutreachRecord;
  drive: PlacementDrive;
}> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Only Campus Placement Officers and T&P leadership may convert outreach into a campus drive.',
    );
  }
  if (input.packageMax < input.packageMin) {
    throw new BadRequestError('Maximum compensation cannot be lower than minimum compensation');
  }
  const result = await convertOutreachToDriveRecord(outreachId, input);
  serverCache.invalidate(CACHE_KEYS.PAST_ANALYTICS);

  broadcastDriveEvent({
    type: 'drive:created',
    drive: result.drive,
    timestamp: new Date().toISOString(),
  });

  await recordAuditLog({
    actor,
    action: 'OUTREACH_CONVERTED_TO_DRIVE',
    entityType: 'drive',
    entityId: result.drive.id,
    summary: `Converted corporate outreach #${outreachId} (${result.outreach.companyName}) into campus drive "${result.drive.roleTitle}".`,
    metadata: {
      outreachId,
      driveId: result.drive.id,
      companyName: result.drive.companyName,
    },
  });

  return result;
}



