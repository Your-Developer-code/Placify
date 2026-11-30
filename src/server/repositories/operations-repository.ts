import crypto from 'node:crypto';
import { and, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  departmentMatches,
  type AuditLogListQuery,
  type AuditLogRecord,
  type CompanyOutreachRecord,
  type CompanyProfile,
  type ConvertOutreachToDriveInput,
  type CreateCompanyInput,
  type CreateCompanyOutreachInput,
  type CreateInterviewInput,
  type CsvImportResult,
  type InterviewRecord,
  type PaginatedResponse,
  type PlacementDrive,
  type ProfileCompletionBreakdown,
  type StudentDriveEvaluation,
  type StudentProfile,
  type UpdateCompanyInput,
  type UpdateCompanyOutreachInput,
  type UpdateInterviewStatusInput,
  type UserSummary,
} from '../../contracts/index.ts';
import { db } from '../../db/index.ts';
import { resolveGenderPortraitForName } from '../../db/kletech-enrichment.ts';
import {
  applications,
  auditLogs,
  companies,
  companyOutreach,
  drives,
  interviews,
  privacyConsents,
  students,
  users,
} from '../../db/schema.ts';
import { BadRequestError, ConflictError, InternalServerError, NotFoundError } from '../errors.ts';
import { logger } from '../logger.ts';
import { hashPassword } from '../password.ts';
import { getInterviewFeedbackArtifactsByIds } from './enhancements-repository.ts';

export function computeProfileCompletion(
  profile: StudentProfile,
  verifiedProjectsCount: number,
  verifiedAchievementsCount: number,
): ProfileCompletionBreakdown {
  const checklist = [
    {
      id: 'academic_contact',
      label: 'Academic contact & career summary completed',
      completed: Boolean(profile.fullName && profile.phone?.trim() && profile.bio?.trim()),
      weight: 20,
      actionUrl: '/profile',
      actionLabel: 'Complete contact & summary',
    },
    {
      id: 'skills_profile',
      label: 'At least 4 verified technical skills listed',
      completed: profile.skills.length >= 4,
      weight: 20,
      actionUrl: '/profile',
      actionLabel: 'Update technical skills',
    },
    {
      id: 'documents',
      label: 'Resume & university transcript PDFs or URLs attached',
      completed: Boolean(
        (profile.resumeUrl?.trim() || profile.resumeDocument) &&
          (profile.transcriptUrl?.trim() || profile.transcriptDocument),
      ),
      weight: 20,
      actionUrl: '/profile',
      actionLabel: 'Attach documents',
    },
    {
      id: 'verified_project',
      label: 'At least 1 college-verified engineering project',
      completed: verifiedProjectsCount >= 1,
      weight: 25,
      actionUrl: '/profile',
      actionLabel: 'Add project for verification',
    },
    {
      id: 'verified_achievement',
      label: 'At least 1 verified achievement or certification',
      completed: verifiedAchievementsCount >= 1,
      weight: 15,
      actionUrl: '/profile',
      actionLabel: 'Add credential',
    },
  ];

  const percentage = checklist.reduce((sum, item) => sum + (item.completed ? item.weight : 0), 0);
  const completedCount = checklist.filter((item) => item.completed).length;
  const firstPending = checklist.find((item) => !item.completed);

  return {
    percentage,
    completedCount,
    totalCount: checklist.length,
    nextStep: firstPending
      ? firstPending.actionLabel
      : 'Your placement dossier is 100% complete and recruiter-ready.',
    checklist,
  };
}

export function evaluateStudentDriveEligibility(params: {
  profile: StudentProfile;
  studentSkillsAndStack: readonly string[];
  verifiedProjectsCount: number;
  drive: PlacementDrive;
}): StudentDriveEvaluation {
  const { profile, studentSkillsAndStack, verifiedProjectsCount, drive } = params;
  const rules = drive.eligibilityRules ?? {
    minCgpa: drive.minCgpa,
    minTenthPercent: 60,
    minTwelfthPercent: 60,
    maxBacklogs: 0,
    allowedDepartments: drive.eligibleDepartments,
    allowedGraduationYears: [2027],
    minVerifiedProjects: 0,
    requiredSkills: drive.requiredSkills,
  };

  const tenthPercent = profile.tenthPercentage ?? 85;
  const twelfthPercent = profile.twelfthPercentage ?? 84;
  const minTenth = rules.minTenthPercent ?? 60;
  const minTwelfth = rules.minTwelfthPercent ?? 60;

  const failedRules: string[] = [];
  if (!profile.isEligible) {
    failedRules.push('Student placement eligibility status is currently restricted');
  }
  if (profile.cgpa < rules.minCgpa) {
    failedRules.push(`Requires minimum CGPA of ${rules.minCgpa.toFixed(2)} (current: ${profile.cgpa.toFixed(2)})`);
  }
  if (tenthPercent < minTenth) {
    failedRules.push(
      `Requires minimum 10th percentage of ${minTenth.toFixed(1)}% (current: ${tenthPercent.toFixed(1)}%)`,
    );
  }
  if (twelfthPercent < minTwelfth) {
    failedRules.push(
      `Requires minimum 12th/Diploma percentage of ${minTwelfth.toFixed(1)}% (current: ${twelfthPercent.toFixed(1)}%)`,
    );
  }
  if (profile.activeBacklogs > rules.maxBacklogs) {
    failedRules.push(
      `Allows at most ${rules.maxBacklogs} active backlog(s) (current: ${profile.activeBacklogs})`,
    );
  }
  if (!departmentMatches(profile.department, rules.allowedDepartments)) {
    failedRules.push(
      rules.allowedDepartments.length > 0
        ? `Restricted to ${rules.allowedDepartments.join(', ')}`
        : 'Department restriction not met',
    );
  }
  if (
    rules.allowedGraduationYears.length > 0 &&
    !rules.allowedGraduationYears.includes(profile.graduationYear)
  ) {
    failedRules.push(`Open to graduating batch ${rules.allowedGraduationYears.join(', ')}`);
  }
  if (verifiedProjectsCount < rules.minVerifiedProjects) {
    failedRules.push(
      `Requires at least ${rules.minVerifiedProjects} verified project(s) (current: ${verifiedProjectsCount})`,
    );
  }

  const normalizedStudentSet = new Set(studentSkillsAndStack.map((s) => s.trim().toLowerCase()));
  const requiredPool = rules.requiredSkills.length > 0 ? rules.requiredSkills : drive.requiredSkills;

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  for (const skill of requiredPool) {
    if (normalizedStudentSet.has(skill.trim().toLowerCase())) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const preferredMatched = drive.preferredSkills.filter((s) =>
    normalizedStudentSet.has(s.trim().toLowerCase()),
  ).length;

  const reqRatio = requiredPool.length > 0 ? matchedSkills.length / requiredPool.length : 1;
  const prefRatio =
    drive.preferredSkills.length > 0 ? preferredMatched / drive.preferredSkills.length : 1;
  const cgpaBonus = profile.cgpa >= rules.minCgpa ? 10 : Math.max(0, 10 - (rules.minCgpa - profile.cgpa) * 4);
  const projectBonus = verifiedProjectsCount > 0 ? 10 : 0;

  const matchScore = Math.min(
    100,
    Math.round(reqRatio * 65 + prefRatio * 15 + cgpaBonus + projectBonus),
  );

  return {
    eligible: failedRules.length === 0,
    matchScore,
    failedRules,
    matchedSkills,
    missingSkills,
  };
}

export async function recordAuditLog(params: {
  actor: UserSummary;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actor.id,
      actorName: params.actor.fullName,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      actorDepartment: params.actor.assignedDepartment ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : null,
      summary: params.summary,
      metadata: params.metadata ?? null,
    });
  } catch (err: unknown) {
    logger.error({ err, action: params.action }, 'Failed to append audit log row');
  }
}

export async function listAuditLogs(
  query: AuditLogListQuery,
  actorDepartmentScope?: string | null,
): Promise<PaginatedResponse<AuditLogRecord>> {
  try {
    const conditions = [];
    if (query.action && query.action !== 'all') {
      conditions.push(eq(auditLogs.action, query.action));
    }
    if (actorDepartmentScope) {
      conditions.push(eq(auditLogs.actorDepartment, actorDepartmentScope));
    }
    if (query.search && query.search.trim().length > 0) {
      const pattern = `%${query.search.trim()}%`;
      const cond = or(
        ilike(auditLogs.actorName, pattern),
        ilike(auditLogs.action, pattern),
        ilike(auditLogs.summary, pattern),
        ilike(auditLogs.entityType, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const rows = await db
      .select()
      .from(auditLogs)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.createdAt));

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const offset = (query.page - 1) * query.pageSize;
    const sliced = rows.slice(offset, offset + query.pageSize);

    return {
      items: sliced.map((r) => ({
        id: r.id,
        actorUserId: r.actorUserId,
        actorName: r.actorName,
        actorEmail: r.actorEmail,
        actorRole: r.actorRole,
        actorDepartment: r.actorDepartment,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        summary: r.summary,
        metadata: r.metadata ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages,
    };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listAuditLogs');
    throw new InternalServerError('Unable to load audit logs', { cause: err });
  }
}

export async function listCompaniesWithMetrics(filters?: {
  search?: string;
  industry?: string;
}): Promise<CompanyProfile[]> {
  try {
    const [companyRows, driveRows] = await Promise.all([
      db.select().from(companies).orderBy(companies.name),
      db.select().from(drives),
    ]);

    const driveCounts = new Map<string, { total: number; active: number }>();
    for (const d of driveRows) {
      const key = d.companyName.toLowerCase();
      const curr = driveCounts.get(key) ?? { total: 0, active: 0 };
      curr.total += 1;
      if (d.status === 'open' || d.status === 'closing_soon') {
        curr.active += 1;
      }
      driveCounts.set(key, curr);
    }

    const searchLower = filters?.search?.trim().toLowerCase() ?? '';
    const industryFilter = filters?.industry?.trim().toLowerCase() ?? 'all';

    return companyRows
      .filter((c) => {
        const matchesIndustry =
          industryFilter === 'all' || c.industry.toLowerCase() === industryFilter;
        const matchesSearch =
          searchLower.length === 0 ||
          c.name.toLowerCase().includes(searchLower) ||
          c.industry.toLowerCase().includes(searchLower) ||
          c.headquarters.toLowerCase().includes(searchLower) ||
          (c.contactName ?? '').toLowerCase().includes(searchLower);
        return matchesIndustry && matchesSearch;
      })
      .map((c) => {
        const counts = driveCounts.get(c.name.toLowerCase()) ?? { total: 0, active: 0 };
        return {
          id: c.id,
          name: c.name,
          industry: c.industry,
          headquarters: c.headquarters,
          website: c.website,
          tier: c.tier,
          overview: c.overview,
          engineeringCulture: c.engineeringCulture,
          benefitsSummary: c.benefitsSummary,
          contactName: c.contactName,
          contactEmail: c.contactEmail,
          contactPhone: c.contactPhone,
          isSyntheticEstimate: c.isSyntheticEstimate ?? false,
          driveCount: counts.total,
          activeDriveCount: counts.active,
        };
      });
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listCompaniesWithMetrics');
    throw new InternalServerError('Unable to load partner companies', { cause: err });
  }
}

export async function createCompanyRecord(input: CreateCompanyInput): Promise<CompanyProfile> {
  try {
    const existing = await db
      .select({ id: companies.id })
      .from(companies)
      .where(ilike(companies.name, input.name.trim()))
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictError(`Company "${input.name.trim()}" is already registered`);
    }

    const inserted = await db
      .insert(companies)
      .values({
        name: input.name.trim(),
        industry: input.industry.trim(),
        headquarters: input.headquarters.trim(),
        website: input.website?.trim() || null,
        tier: input.tier.trim(),
        overview: input.overview.trim(),
        engineeringCulture: input.engineeringCulture.trim(),
        benefitsSummary: input.benefitsSummary.trim(),
        contactName: input.contactName?.trim() || null,
        contactEmail: input.contactEmail?.trim() || null,
        contactPhone: input.contactPhone?.trim() || null,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Company insert returned no record');
    }

    return {
      id: row.id,
      name: row.name,
      industry: row.industry,
      headquarters: row.headquarters,
      website: row.website,
      tier: row.tier,
      overview: row.overview,
      engineeringCulture: row.engineeringCulture,
      benefitsSummary: row.benefitsSummary,
      contactName: row.contactName,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      isSyntheticEstimate: row.isSyntheticEstimate ?? false,
      driveCount: 0,
      activeDriveCount: 0,
    };
  } catch (err: unknown) {
    if (err instanceof ConflictError) throw err;
    logger.error({ err }, 'Database query failed in createCompanyRecord');
    throw new InternalServerError('Unable to create partner company', { cause: err });
  }
}

export async function updateCompanyRecord(
  companyId: number,
  input: UpdateCompanyInput,
): Promise<CompanyProfile> {
  try {
    const updateSet: Partial<typeof companies.$inferInsert> = {};
    if (input.name !== undefined) updateSet.name = input.name.trim();
    if (input.industry !== undefined) updateSet.industry = input.industry.trim();
    if (input.headquarters !== undefined) updateSet.headquarters = input.headquarters.trim();
    if (input.website !== undefined) updateSet.website = input.website?.trim() || null;
    if (input.tier !== undefined) updateSet.tier = input.tier.trim();
    if (input.overview !== undefined) updateSet.overview = input.overview.trim();
    if (input.engineeringCulture !== undefined) {
      updateSet.engineeringCulture = input.engineeringCulture.trim();
    }
    if (input.benefitsSummary !== undefined) updateSet.benefitsSummary = input.benefitsSummary.trim();
    if (input.contactName !== undefined) updateSet.contactName = input.contactName?.trim() || null;
    if (input.contactEmail !== undefined) updateSet.contactEmail = input.contactEmail?.trim() || null;
    if (input.contactPhone !== undefined) updateSet.contactPhone = input.contactPhone?.trim() || null;

    const updated = await db
      .update(companies)
      .set(updateSet)
      .where(eq(companies.id, companyId))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Partner company not found');
    }

    const driveRows = await db.select().from(drives).where(eq(drives.companyId, companyId));
    return {
      id: row.id,
      name: row.name,
      industry: row.industry,
      headquarters: row.headquarters,
      website: row.website,
      tier: row.tier,
      overview: row.overview,
      engineeringCulture: row.engineeringCulture,
      benefitsSummary: row.benefitsSummary,
      contactName: row.contactName,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      isSyntheticEstimate: row.isSyntheticEstimate ?? false,
      driveCount: driveRows.length,
      activeDriveCount: driveRows.filter((d) => d.status === 'open' || d.status === 'closing_soon').length,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) throw err;
    logger.error({ err, companyId }, 'Database query failed in updateCompanyRecord');
    throw new InternalServerError('Unable to update company profile', { cause: err });
  }
}

export async function listInterviews(options?: {
  restrictStudentId?: number;
  restrictCompanyName?: string;
  departmentScope?: string | null;
  applicationId?: number;
  hideScorecard?: boolean;
}): Promise<InterviewRecord[]> {
  try {
    const conditions = [];
    if (options?.restrictStudentId !== undefined) {
      conditions.push(eq(interviews.studentId, options.restrictStudentId));
    }
    if (options?.restrictCompanyName) {
      conditions.push(ilike(drives.companyName, options.restrictCompanyName));
    }
    if (options?.departmentScope) {
      conditions.push(eq(students.department, options.departmentScope));
    }
    if (options?.applicationId !== undefined) {
      conditions.push(eq(interviews.applicationId, options.applicationId));
    }

    const rows = await db
      .select({
        interview: interviews,
        student: students,
        user: users,
        drive: drives,
      })
      .from(interviews)
      .innerJoin(students, eq(interviews.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(drives, eq(interviews.driveId, drives.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(interviews.scheduledAt);

    const artifacts = await getInterviewFeedbackArtifactsByIds(rows.map((r) => r.interview.id));

    return rows.map((row) => ({
      id: row.interview.id,
      applicationId: row.interview.applicationId,
      studentId: row.student.id,
      studentName: row.user.fullName,
      studentDepartment: row.student.department,
      driveId: row.drive.id,
      companyName: row.drive.companyName,
      roleTitle: row.drive.roleTitle,
      roundNumber: row.interview.roundNumber,
      roundTitle: row.interview.roundTitle,
      scheduledAt: row.interview.scheduledAt.toISOString(),
      durationMinutes: row.interview.durationMinutes,
      mode: row.interview.mode,
      locationOrLink: row.interview.locationOrLink,
      interviewerName: row.interview.interviewerName,
      status: row.interview.status,
      rescheduleCount: row.interview.rescheduleCount ?? 0,
      notes: row.interview.notes,
      scorecard: options?.hideScorecard ? null : (artifacts.scorecards.get(row.interview.id) ?? null),
      releasedFeedback: artifacts.releasedFeedback.get(row.interview.id) ?? null,
      appeal: artifacts.appeals.get(row.interview.id) ?? null,
      createdAt: row.interview.createdAt.toISOString(),
      updatedAt: row.interview.updatedAt.toISOString(),
    }));
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listInterviews');
    throw new InternalServerError('Unable to fetch scheduled interviews', { cause: err });
  }
}

export async function getInterviewById(
  interviewId: number,
  options?: { hideScorecard?: boolean },
): Promise<InterviewRecord | null> {
  try {
    const rows = await db
      .select({
        interview: interviews,
        student: students,
        user: users,
        drive: drives,
      })
      .from(interviews)
      .innerJoin(students, eq(interviews.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(drives, eq(interviews.driveId, drives.id))
      .where(eq(interviews.id, interviewId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    const artifacts = await getInterviewFeedbackArtifactsByIds([row.interview.id]);

    return {
      id: row.interview.id,
      applicationId: row.interview.applicationId,
      studentId: row.student.id,
      studentName: row.user.fullName,
      studentDepartment: row.student.department,
      driveId: row.drive.id,
      companyName: row.drive.companyName,
      roleTitle: row.drive.roleTitle,
      roundNumber: row.interview.roundNumber,
      roundTitle: row.interview.roundTitle,
      scheduledAt: row.interview.scheduledAt.toISOString(),
      durationMinutes: row.interview.durationMinutes,
      mode: row.interview.mode,
      locationOrLink: row.interview.locationOrLink,
      interviewerName: row.interview.interviewerName,
      status: row.interview.status,
      rescheduleCount: row.interview.rescheduleCount ?? 0,
      notes: row.interview.notes,
      scorecard: options?.hideScorecard ? null : (artifacts.scorecards.get(row.interview.id) ?? null),
      releasedFeedback: artifacts.releasedFeedback.get(row.interview.id) ?? null,
      appeal: artifacts.appeals.get(row.interview.id) ?? null,
      createdAt: row.interview.createdAt.toISOString(),
      updatedAt: row.interview.updatedAt.toISOString(),
    };
  } catch (err: unknown) {
    logger.error({ err, interviewId }, 'Database query failed in getInterviewById');
    throw new InternalServerError('Unable to fetch interview slot', { cause: err });
  }
}

export async function insertInterviewRecord(params: {
  applicationId: number;
  studentId: number;
  driveId: number;
  creatorUserId: number;
  input: CreateInterviewInput;
}): Promise<InterviewRecord> {
  try {
    const scheduledDate = new Date(params.input.scheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      throw new BadRequestError('Invalid interview date and time');
    }

    const inserted = await db
      .insert(interviews)
      .values({
        applicationId: params.applicationId,
        studentId: params.studentId,
        driveId: params.driveId,
        roundNumber: params.input.roundNumber,
        roundTitle: params.input.roundTitle.trim(),
        scheduledAt: scheduledDate,
        durationMinutes: params.input.durationMinutes,
        mode: params.input.mode,
        locationOrLink: params.input.locationOrLink.trim(),
        interviewerName: params.input.interviewerName.trim(),
        status: 'scheduled',
        notes: params.input.notes?.trim() || null,
        createdByUserId: params.creatorUserId,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Interview scheduling returned empty result');
    }

    await db
      .update(applications)
      .set({ status: 'interviewing', updatedAt: new Date() })
      .where(eq(applications.id, params.applicationId));

    const hydrated = await getInterviewById(row.id);
    if (!hydrated) {
      throw new InternalServerError('Scheduled interview could not be loaded');
    }
    return hydrated;
  } catch (err: unknown) {
    if (err instanceof BadRequestError || err instanceof InternalServerError) throw err;
    logger.error({ err }, 'Database query failed in insertInterviewRecord');
    throw new InternalServerError('Unable to schedule interview', { cause: err });
  }
}

export async function updateInterviewStatusRecord(
  interviewId: number,
  input: UpdateInterviewStatusInput,
  options?: { incrementRescheduleCount?: boolean; hideScorecard?: boolean },
): Promise<InterviewRecord> {
  try {
    const updatePayload: Record<string, unknown> = {
      status: input.status,
      updatedAt: new Date(),
    };
    if (options?.incrementRescheduleCount) {
      updatePayload.rescheduleCount = sql`${interviews.rescheduleCount} + 1`;
    }
    if (input.notes !== undefined) {
      updatePayload.notes = input.notes.trim() || null;
    }
    if (input.scheduledAt !== undefined) {
      const parsedDate = new Date(input.scheduledAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new BadRequestError('Invalid rescheduled interview date and time');
      }
      updatePayload.scheduledAt = parsedDate;
    }
    if (input.durationMinutes !== undefined) {
      updatePayload.durationMinutes = input.durationMinutes;
    }
    if (input.mode !== undefined) {
      updatePayload.mode = input.mode;
    }
    if (input.locationOrLink !== undefined) {
      updatePayload.locationOrLink = input.locationOrLink.trim();
    }
    if (input.interviewerName !== undefined) {
      updatePayload.interviewerName = input.interviewerName.trim();
    }

    const updated = await db
      .update(interviews)
      .set(updatePayload as Partial<typeof interviews.$inferInsert>)
      .where(eq(interviews.id, interviewId))
      .returning();

    if (!updated[0]) {
      throw new NotFoundError('Interview slot not found');
    }

    const hydrated = await getInterviewById(interviewId, { hideScorecard: options?.hideScorecard });
    if (!hydrated) {
      throw new NotFoundError('Interview slot not found');
    }
    return hydrated;
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof BadRequestError) throw err;
    logger.error({ err, interviewId }, 'Database query failed in updateInterviewStatusRecord');
    throw new InternalServerError('Unable to update interview status', { cause: err });
  }
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function bulkImportStudentsFromCsv(params: {
  csvText: string;
  departmentScope?: string | null;
}): Promise<CsvImportResult> {
  const lines = params.csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new BadRequestError('CSV must include a header row and at least one student row');
  }

  const headerLine = lines[0];
  if (!headerLine) {
    throw new BadRequestError('CSV header row is missing');
  }

  const headers = parseCsvLine(headerLine).map((h) => h.toLowerCase().replace(/\s+/g, ''));
  const colIndex = (name: string): number => headers.indexOf(name.toLowerCase());

  const idxName = colIndex('fullname');
  const idxEmail = colIndex('email');
  const idxRoll = colIndex('rollnumber');
  const idxDept = colIndex('department');
  const idxYear = colIndex('graduationyear');
  const idxCgpa = colIndex('cgpa');
  const idxBacklogs = colIndex('activebacklogs');
  const idxSkills = colIndex('skills');

  if (idxName === -1 || idxEmail === -1 || idxRoll === -1 || idxDept === -1 || idxCgpa === -1) {
    throw new BadRequestError(
      'Required CSV columns: fullName, email, rollNumber, department, cgpa (optional: graduationYear, activeBacklogs, skills)',
    );
  }

  let importedCount = 0;
  let skippedCount = 0;
  const errors: Array<{ row: number; email: string; reason: string }> = [];

  for (let i = 1; i < lines.length; i += 1) {
    const rawLine = lines[i];
    if (!rawLine) continue;
    const cells = parseCsvLine(rawLine);

    const fullName = cells[idxName] ?? '';
    const email = (cells[idxEmail] ?? '').toLowerCase();
    const rollNumber = (cells[idxRoll] ?? '').toUpperCase();
    const department = cells[idxDept] ?? '';
    const cgpaNum = Number(cells[idxCgpa] ?? '');
    const graduationYear = idxYear !== -1 ? Number(cells[idxYear] ?? '2027') : 2027;
    const activeBacklogs = idxBacklogs !== -1 ? Number(cells[idxBacklogs] ?? '0') : 0;
    const skillsRaw = idxSkills !== -1 ? cells[idxSkills] ?? '' : '';
    const skills = skillsRaw
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!fullName || !email.includes('@') || !rollNumber || !department) {
      skippedCount += 1;
      errors.push({ row: i + 1, email: email || 'missing', reason: 'Missing required identity or department fields' });
      continue;
    }

    if (params.departmentScope && department !== params.departmentScope) {
      skippedCount += 1;
      errors.push({
        row: i + 1,
        email,
        reason: `Out of department scope (${params.departmentScope} only)`,
      });
      continue;
    }

    if (!Number.isFinite(cgpaNum) || cgpaNum < 0 || cgpaNum > 10) {
      skippedCount += 1;
      errors.push({ row: i + 1, email, reason: 'CGPA must be between 0.00 and 10.00' });
      continue;
    }

    try {
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const existingRoll = await db
        .select({ id: students.id })
        .from(students)
        .where(eq(students.rollNumber, rollNumber))
        .limit(1);

      if (existing.length > 0 || existingRoll.length > 0) {
        skippedCount += 1;
        errors.push({ row: i + 1, email, reason: 'Email or roll number already exists' });
        continue;
      }

      const uid = `cf-csv-${Date.now()}-${i}-${crypto.randomBytes(3).toString('hex')}`;
      const tempPassword = crypto.randomBytes(9).toString('base64url');
      const insertedUsers = await db
        .insert(users)
        .values({
          uid,
          email,
          fullName,
          passwordHash: hashPassword(tempPassword),
          role: 'student',
          avatarUrl: resolveGenderPortraitForName(fullName, i),
        })
        .returning();

      const userRow = insertedUsers[0];
      if (!userRow) {
        skippedCount += 1;
        errors.push({ row: i + 1, email, reason: 'Failed to persist user account' });
        continue;
      }

      await db.insert(students).values({
        userId: userRow.id,
        rollNumber,
        department,
        graduationYear: Number.isInteger(graduationYear) ? graduationYear : 2027,
        cgpa: cgpaNum.toFixed(2),
        activeBacklogs: Number.isInteger(activeBacklogs) && activeBacklogs >= 0 ? activeBacklogs : 0,
        skills: skills.length > 0 ? skills : ['Problem Solving', 'SQL'],
        isEligible: true,
      });

      await db.insert(privacyConsents).values({
        userId: userRow.id,
        analyticsOptIn: false,
        employerSharingOptIn: false,
        communicationsOptIn: false,
        aiProcessingOptIn: false,
        policyVersion: '2027.1',
      });

      importedCount += 1;
    } catch (err: unknown) {
      skippedCount += 1;
      errors.push({
        row: i + 1,
        email,
        reason: err instanceof Error ? err.message : 'Unexpected database error',
      });
    }
  }

  return { importedCount, skippedCount, errors };
}

export async function exportApplicationsCsvData(options?: {
  restrictCompanyName?: string;
  departmentScope?: string | null;
  status?: string;
  applicationIds?: number[];
}): Promise<string> {
  const conditions = [isNull(applications.deletedAt)];
  if (options?.restrictCompanyName) {
    conditions.push(ilike(drives.companyName, options.restrictCompanyName));
  }
  if (options?.departmentScope && options.departmentScope !== 'all') {
    conditions.push(eq(students.department, options.departmentScope));
  }
  if (options?.applicationIds && options.applicationIds.length > 0) {
    conditions.push(inArray(applications.id, options.applicationIds));
  }

  const rows = await db
    .select({
      app: applications,
      student: students,
      user: users,
      drive: drives,
    })
    .from(applications)
    .innerJoin(students, eq(applications.studentId, students.id))
    .innerJoin(users, eq(students.userId, users.id))
    .innerJoin(drives, eq(applications.driveId, drives.id))
    .where(and(...conditions))
    .orderBy(desc(applications.appliedAt));

  const filtered = options?.status && options.status !== 'all'
    ? rows.filter((r) => r.app.status === options.status)
    : rows;

  const header = [
    'ApplicationID',
    'StudentName',
    'Email',
    'RollNumber',
    'Department',
    'CGPA',
    'ActiveBacklogs',
    'Company',
    'RoleTitle',
    'Location',
    'Status',
    'AppliedAt',
    'StaffNotes',
  ].join(',');

  const body = filtered.map((r) =>
    [
      r.app.id,
      r.user.fullName,
      r.user.email,
      r.student.rollNumber,
      r.student.department,
      Number(r.student.cgpa).toFixed(2),
      r.student.activeBacklogs,
      r.drive.companyName,
      r.drive.roleTitle,
      r.drive.location,
      r.app.status,
      r.app.appliedAt.toISOString(),
      r.app.staffNotes ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [header, ...body].join('\n');
}

export async function countAuditLogsTotal(): Promise<number> {
  const rows = await db.select({ count: sql<number>`count(*)::int` }).from(auditLogs);
  return rows[0]?.count ?? 0;
}

function toOutreachRecord(row: typeof companyOutreach.$inferSelect): CompanyOutreachRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    companyName: row.companyName,
    industry: row.industry,
    hrContactName: row.hrContactName,
    hrEmail: row.hrEmail,
    hrPhone: row.hrPhone,
    stage: row.stage,
    targetRoles: row.targetRoles ?? [],
    expectedCtcMinInr: row.expectedCtcMinInr,
    expectedCtcMaxInr: row.expectedCtcMaxInr,
    assignedOfficerUserId: row.assignedOfficerUserId,
    assignedOfficerName: row.assignedOfficerName,
    nextFollowUpDate: row.nextFollowUpDate,
    notes: row.notes,
    driveId: row.driveId,
    isSyntheticEstimate: row.isSyntheticEstimate ?? false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCompanyOutreachRecords(filters?: {
  stage?: string;
  search?: string;
}): Promise<CompanyOutreachRecord[]> {
  try {
    const rows = await db
      .select()
      .from(companyOutreach)
      .orderBy(desc(companyOutreach.updatedAt));

    const searchLower = filters?.search?.trim().toLowerCase() ?? '';
    const stageFilter = filters?.stage && filters.stage !== 'all' ? filters.stage : null;

    return rows
      .filter((r) => {
        if (stageFilter && r.stage !== stageFilter) return false;
        if (searchLower.length > 0) {
          const hay = `${r.companyName} ${r.industry} ${r.hrContactName} ${r.assignedOfficerName} ${r.targetRoles.join(' ')}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .map(toOutreachRecord);
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listCompanyOutreachRecords');
    throw new InternalServerError('Unable to load corporate outreach pipeline', { cause: err });
  }
}

export async function createCompanyOutreachRecord(
  actor: UserSummary,
  input: CreateCompanyOutreachInput,
): Promise<CompanyOutreachRecord> {
  try {
    const matchedCompanies = await db
      .select({ id: companies.id })
      .from(companies)
      .where(ilike(companies.name, input.companyName.trim()))
      .limit(1);

    const inserted = await db
      .insert(companyOutreach)
      .values({
        companyId: matchedCompanies[0]?.id ?? null,
        companyName: input.companyName.trim(),
        industry: input.industry.trim(),
        hrContactName: input.hrContactName.trim(),
        hrEmail: input.hrEmail?.trim() || null,
        hrPhone: input.hrPhone?.trim() || null,
        stage: input.stage,
        targetRoles: input.targetRoles,
        expectedCtcMinInr: input.expectedCtcMinInr ?? null,
        expectedCtcMaxInr: input.expectedCtcMaxInr ?? null,
        assignedOfficerUserId: actor.id,
        assignedOfficerName: actor.fullName,
        nextFollowUpDate: input.nextFollowUpDate?.trim() || null,
        notes: input.notes.trim(),
        isSyntheticEstimate: false,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Outreach creation returned no record');
    }
    return toOutreachRecord(row);
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in createCompanyOutreachRecord');
    throw new InternalServerError('Unable to record corporate outreach entry', { cause: err });
  }
}

export async function updateCompanyOutreachRecord(
  outreachId: number,
  input: UpdateCompanyOutreachInput,
): Promise<CompanyOutreachRecord> {
  try {
    const updateSet: Partial<typeof companyOutreach.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.companyName !== undefined) updateSet.companyName = input.companyName.trim();
    if (input.industry !== undefined) updateSet.industry = input.industry.trim();
    if (input.hrContactName !== undefined) updateSet.hrContactName = input.hrContactName.trim();
    if (input.hrEmail !== undefined) updateSet.hrEmail = input.hrEmail?.trim() || null;
    if (input.hrPhone !== undefined) updateSet.hrPhone = input.hrPhone?.trim() || null;
    if (input.stage !== undefined) updateSet.stage = input.stage;
    if (input.targetRoles !== undefined) updateSet.targetRoles = input.targetRoles;
    if (input.expectedCtcMinInr !== undefined) updateSet.expectedCtcMinInr = input.expectedCtcMinInr;
    if (input.expectedCtcMaxInr !== undefined) updateSet.expectedCtcMaxInr = input.expectedCtcMaxInr;
    if (input.nextFollowUpDate !== undefined) {
      updateSet.nextFollowUpDate = input.nextFollowUpDate?.trim() || null;
    }
    if (input.notes !== undefined) updateSet.notes = input.notes.trim();

    const updated = await db
      .update(companyOutreach)
      .set(updateSet)
      .where(eq(companyOutreach.id, outreachId))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Corporate outreach record not found');
    }
    return toOutreachRecord(row);
  } catch (err: unknown) {
    if (err instanceof NotFoundError) throw err;
    logger.error({ err, outreachId }, 'Database query failed in updateCompanyOutreachRecord');
    throw new InternalServerError('Unable to update corporate outreach record', { cause: err });
  }
}

export async function convertOutreachToDriveRecord(
  outreachId: number,
  input: ConvertOutreachToDriveInput,
): Promise<{
  outreach: CompanyOutreachRecord;
  drive: PlacementDrive;
}> {
  try {
    const outreachRows = await db
      .select()
      .from(companyOutreach)
      .where(eq(companyOutreach.id, outreachId))
      .limit(1);
    const outreachRow = outreachRows[0];
    if (!outreachRow) {
      throw new NotFoundError('Corporate outreach record not found');
    }
    if (outreachRow.driveId !== null) {
      throw new ConflictError('A placement drive has already been launched from this outreach record');
    }

    const existingCompanies = await db
      .select()
      .from(companies)
      .where(ilike(companies.name, outreachRow.companyName))
      .limit(1);

    let companyId = existingCompanies[0]?.id ?? null;
    if (!companyId) {
      const createdCompany = await db
        .insert(companies)
        .values({
          name: outreachRow.companyName,
          industry: outreachRow.industry,
          headquarters: input.location,
          website: null,
          tier:
            input.packageMax >= 2_000_000
              ? 'Super Dream Partner'
              : input.packageMax >= 1_000_000
                ? 'Dream Partner'
                : 'Campus Partner',
          overview: `${outreachRow.companyName} — KLE Technological University campus hiring partner onboarded via Placement Office outreach.`,
          engineeringCulture: 'Structured engineering onboarding, domain mentorship, and product delivery.',
          benefitsSummary: 'Campus compensation package with health coverage and relocation support.',
          contactName: outreachRow.hrContactName,
          contactEmail: outreachRow.hrEmail,
          contactPhone: outreachRow.hrPhone,
          isSyntheticEstimate: false,
        })
        .returning();
      companyId = createdCompany[0]?.id ?? null;
    } else if (existingCompanies[0] && !existingCompanies[0].contactName) {
      await db
        .update(companies)
        .set({
          contactName: outreachRow.hrContactName,
          contactEmail: outreachRow.hrEmail,
          contactPhone: outreachRow.hrPhone,
        })
        .where(eq(companies.id, companyId));
    }

    const insertedDrive = await db
      .insert(drives)
      .values({
        companyId,
        companyName: outreachRow.companyName,
        roleTitle: input.roleTitle.trim(),
        location: input.location.trim(),
        workMode: input.workMode,
        packageMin: input.packageMin,
        packageMax: input.packageMax,
        currency: 'INR',
        minCgpa: input.minCgpa.toFixed(2),
        eligibleDepartments: input.eligibleDepartments,
        deadline: new Date(input.deadline),
        status: 'open',
        description: input.description.trim(),
        ctcBreakdown: {
          baseInr: Math.round(input.packageMax * 0.8),
          variableInr: Math.round(input.packageMax * 0.1),
          joiningBonusInr: Math.round(input.packageMax * 0.05),
          equityOrEsopInr: 0,
          relocationInr: Math.round(input.packageMax * 0.05),
          notes: 'Estimated CTC breakup published via Placement Officer Corporate Outreach conversion.',
        },
        requiredSkills: input.requiredSkills,
        preferredSkills: input.preferredSkills,
        selectionRounds: [
          {
            roundNumber: 1,
            title: 'Campus Online Assessment',
            format: 'Proctored Technical & Coding Test',
            durationMinutes: 90,
            topics: input.requiredSkills.length > 0 ? input.requiredSkills : ['DSA', 'Core CS'],
          },
          {
            roundNumber: 2,
            title: 'Technical & HR Panel',
            format: 'Campus / Virtual Interview',
            durationMinutes: 60,
            topics: ['Projects', 'Problem Solving', 'Engineering Design'],
          },
        ],
        eligibilityRules: {
          minCgpa: input.minCgpa,
          minTenthPercent: 60,
          minTwelfthPercent: 60,
          maxBacklogs: 0,
          allowedDepartments: input.eligibleDepartments,
          allowedGraduationYears: [2027],
          minVerifiedProjects: 0,
          requiredSkills: input.requiredSkills,
        },
        backlogPolicy: input.backlogPolicy.trim(),
        bondDetails: input.bondDetails.trim(),
        isSyntheticEstimate: false,
      })
      .returning();

    const driveRow = insertedDrive[0];
    if (!driveRow) {
      throw new InternalServerError('Drive launch failed during outreach conversion');
    }

    const updatedOutreachRows = await db
      .update(companyOutreach)
      .set({
        companyId,
        stage: 'drive_scheduled',
        driveId: driveRow.id,
        updatedAt: new Date(),
      })
      .where(eq(companyOutreach.id, outreachId))
      .returning();

    const driveRecord: PlacementDrive = {
      id: driveRow.id,
      companyId: driveRow.companyId,
      companyName: driveRow.companyName,
      industry: outreachRow.industry,
      roleTitle: driveRow.roleTitle,
      location: driveRow.location,
      workMode: driveRow.workMode,
      packageMin: driveRow.packageMin,
      packageMax: driveRow.packageMax,
      currency: driveRow.currency,
      minCgpa: Number(driveRow.minCgpa),
      eligibleDepartments: driveRow.eligibleDepartments,
      deadline: driveRow.deadline.toISOString(),
      status: driveRow.status,
      description: driveRow.description,
      ctcBreakdown: driveRow.ctcBreakdown ?? null,
      requiredSkills: driveRow.requiredSkills ?? [],
      preferredSkills: driveRow.preferredSkills ?? [],
      selectionRounds: driveRow.selectionRounds ?? [],
      eligibilityRules: driveRow.eligibilityRules
        ? {
            ...driveRow.eligibilityRules,
            minTenthPercent: driveRow.eligibilityRules.minTenthPercent ?? 60,
            minTwelfthPercent: driveRow.eligibilityRules.minTwelfthPercent ?? 60,
          }
        : null,
      backlogPolicy: driveRow.backlogPolicy,
      bondDetails: driveRow.bondDetails,
      applicationCount: 0,
      isBookmarked: false,
      isSyntheticEstimate: false,
      createdAt: driveRow.createdAt.toISOString(),
    };

    return {
      outreach: toOutreachRecord(updatedOutreachRows[0]!),
      drive: driveRecord,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof ConflictError) throw err;
    logger.error({ err, outreachId }, 'Database query failed in convertOutreachToDriveRecord');
    throw new InternalServerError('Unable to convert outreach into campus drive', { cause: err });
  }
}

