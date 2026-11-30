import { and, desc, eq, gte, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  departmentMatches,
  type AdminDashboardSummary,
  type ApplicationEligibilitySnapshot,
  type ApplicationListQuery,
  type ApplicationRecord,
  type ApplicationStatus,
  type CompanyFunnelMetric,
  type CompanyProfile,
  type CreateApplicationInput,
  type CreateDeletionRequestInput,
  type CreateDriveInput,
  type CreateInterviewExperienceInput,
  type CreateOfferInput,
  type CreateStudentAchievementInput,
  type CreateStudentProjectInput,
  type DeletionRequestRecord,
  type DeletionRequestStatus,
  type DriveDossier,
  type HistoricalHireRecord,
  type InterviewExperienceRecord,
  type NotificationCategory,
  type NotificationRecord,
  type OfferRecord,
  type OfferStatus,
  type PaginatedResponse,
  type PastAnalyticsSummary,
  type PlacementDrive,
  type PlacementRosterResponse,
  type PrivacyConsent,
  type RecruiterDashboardSummary,
  type RecruiterVerifiedSkillGrowthItem,
  type SkillGapAnalysis,
  type StaffDashboardSummary,
  type StudentAcademicClaimRecord,
  type StudentAchievementRecord,
  type StudentCampusRecruitmentRow,
  type StudentCampusTrendYear,
  type StudentCampusTrendsSummary,
  type StudentDashboardSummary,
  type StudentDocumentMeta,
  type StudentPlacementOutcome,
  type StudentPlacementRosterItem,
  type StudentProfile,
  type StudentProjectRecord,
  type UpdateDriveInput,
  type UpdatePrivacyConsentInput,
  type UpdateStudentProfileInput,
  type UserRole,
  type UserSummary,
  type VerificationQueueResponse,
  type VerifiedStudentDossier,
  type VerifyPortfolioItemInput,
} from '../../contracts/index.ts';
import { db } from '../../db/index.ts';
import { resolveGenderPortraitForName } from '../../db/kletech-enrichment.ts';
import { getGroundTruthSeedDataset } from '../../db/placify-ground-truth.ts';
import {
  applications,
  auditLogs,
  candidateInvites,
  candidateShortlists,
  collegeLedgerRecords,
  companies,
  deletionRequests,
  driveBookmarks,
  drives,
  feedbackAppeals,
  guidanceSessions,
  historicalHires,
  interviewExperiences,
  interviews,
  milestoneEvidence,
  milestones,
  milestoneSources,
  notifications,
  offers,
  privacyConsents,
  recruiterProfiles,
  roadmaps,
  roadmapVersions,
  studentAchievements,
  studentDocuments,
  studentProjects,
  students,
  users,
  verificationDiscrepancies,
} from '../../db/schema.ts';
import { normalizeLoginIdentifier, parseStudentUsn } from '../../lib/usn.ts';
import { CACHE_KEYS, serverCache } from '../cache.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  UnauthorizedError,
} from '../errors.ts';
import { logger } from '../logger.ts';
import { hashPassword, verifyPassword } from '../password.ts';
import {
  countPendingUserApprovals,
  getStudentDocumentMetaMapForStudents,
  listCandidateInvites,
  listRecruiterShortlists,
  listVisibleAnnouncements,
} from './enhancements-repository.ts';
import { getPlatformSettingsRecord } from './platform-repository.ts';

import {
  computeProfileCompletion,
  countAuditLogsTotal,
  escapeCsvCell,
  evaluateStudentDriveEligibility,
  listInterviews,
} from './operations-repository.ts';
import {
  classifyCompensationTier,
  computeOfferUpgradeDelta,
  computeStudentPolicySnapshot,
  computeTalentEligibilityFlag,
  evaluateDrivePolicyEligibility,
  getActivePlacementPolicy,
  getStudentPolicyContextMap,
} from '../services/policy-engine.ts';

function toUserSummary(
  row: typeof users.$inferSelect,
  companyName?: string | null,
): UserSummary {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    accountStatus: row.accountStatus,
    avatarUrl: row.avatarUrl,
    companyName: companyName ?? null,
    assignedDepartment: row.assignedDepartment ?? null,
    staffTitle: row.staffTitle ?? null,
  };
}

function toCompanyProfile(row: typeof companies.$inferSelect): CompanyProfile {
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
    contactName: row.contactName ?? null,
    contactEmail: row.contactEmail ?? null,
    contactPhone: row.contactPhone ?? null,
    isSyntheticEstimate: row.isSyntheticEstimate ?? false,
  };
}

function toDriveRecord(
  row: typeof drives.$inferSelect,
  applicationCount?: number,
  industry?: string,
  isBookmarked = false,
): PlacementDrive {
  return {
    id: row.id,
    companyId: row.companyId,
    companyName: row.companyName,
    industry,
    roleTitle: row.roleTitle,
    location: row.location,
    workMode: row.workMode,
    packageMin: row.packageMin,
    packageMax: row.packageMax,
    currency: row.currency,
    minCgpa: Number(row.minCgpa),
    eligibleDepartments: row.eligibleDepartments,
    deadline: row.deadline.toISOString(),
    status: row.status,
    description: row.description,
    ctcBreakdown: row.ctcBreakdown ?? null,
    requiredSkills: row.requiredSkills ?? [],
    preferredSkills: row.preferredSkills ?? [],
    selectionRounds: row.selectionRounds ?? [],
    eligibilityRules: row.eligibilityRules
      ? {
          ...row.eligibilityRules,
          minTenthPercent: row.eligibilityRules.minTenthPercent ?? 60,
          minTwelfthPercent: row.eligibilityRules.minTwelfthPercent ?? 60,
        }
      : {
          minCgpa: Number(row.minCgpa),
          minTenthPercent: 60,
          minTwelfthPercent: 60,
          maxBacklogs: 0,
          allowedDepartments: row.eligibleDepartments,
          allowedGraduationYears: [2027],
          minVerifiedProjects: 0,
          requiredSkills: row.requiredSkills ?? [],
        },
    backlogPolicy: row.backlogPolicy,
    bondDetails: row.bondDetails,
    applicationCount,
    isBookmarked,
    isSyntheticEstimate: row.isSyntheticEstimate ?? false,
    createdAt: row.createdAt.toISOString(),
  };
}

function toProjectRecord(
  row: typeof studentProjects.$inferSelect,
  studentMeta?: { name: string; rollNumber: string; department: string },
): StudentProjectRecord {
  return {
    id: row.id,
    studentId: row.studentId,
    studentName: studentMeta?.name,
    studentRollNumber: studentMeta?.rollNumber,
    studentDepartment: studentMeta?.department,
    title: row.title,
    role: row.role,
    techStack: row.techStack,
    summary: row.summary,
    impactMetric: row.impactMetric,
    repoUrl: row.repoUrl,
    liveUrl: row.liveUrl,
    verificationStatus: row.verificationStatus,
    verifiedByName: row.verifiedByName,
    verificationNote: row.verificationNote,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAchievementRecord(
  row: typeof studentAchievements.$inferSelect,
  studentMeta?: { name: string; rollNumber: string; department: string },
): StudentAchievementRecord {
  return {
    id: row.id,
    studentId: row.studentId,
    studentName: studentMeta?.name,
    studentRollNumber: studentMeta?.rollNumber,
    studentDepartment: studentMeta?.department,
    title: row.title,
    category: row.category,
    issuer: row.issuer,
    issuerAffiliation: row.issuerAffiliation ?? 'external',
    affiliationBody: row.affiliationBody ?? null,
    credentialId: row.credentialId ?? null,
    achievedDate: row.achievedDate,
    credentialUrl: row.credentialUrl,
    proofFileName: row.proofFileName ?? null,
    proofMimeType: row.proofMimeType ?? null,
    proofDownloadUrl: row.proofBase64 ? `/api/verifications/achievements/${row.id}/proof` : null,
    description: row.description,
    verificationStatus: row.verificationStatus,
    verifiedByName: row.verifiedByName,
    verificationNote: row.verificationNote,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function computeSkillGapAnalysis(params: {
  profile: StudentProfile;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
  drive: PlacementDrive;
}): SkillGapAnalysis {
  const { profile, projects, achievements, drive } = params;
  const verifiedProjects = projects.filter((p) => p.verificationStatus === 'verified');
  const verifiedAchievements = achievements.filter((a) => a.verificationStatus === 'verified');

  const normalizedStudentSkills = new Set<string>(
    [
      ...profile.skills,
      ...projects.flatMap((p) => p.techStack),
    ].map((s) => s.trim().toLowerCase()),
  );

  const matchedRequiredSkills: string[] = [];
  const missingRequiredSkills: string[] = [];
  for (const skill of drive.requiredSkills) {
    if (normalizedStudentSkills.has(skill.trim().toLowerCase())) {
      matchedRequiredSkills.push(skill);
    } else {
      missingRequiredSkills.push(skill);
    }
  }

  const matchedPreferredSkills: string[] = [];
  const missingPreferredSkills: string[] = [];
  for (const skill of drive.preferredSkills) {
    if (normalizedStudentSkills.has(skill.trim().toLowerCase())) {
      matchedPreferredSkills.push(skill);
    } else {
      missingPreferredSkills.push(skill);
    }
  }

  const reqRatio =
    drive.requiredSkills.length > 0
      ? matchedRequiredSkills.length / drive.requiredSkills.length
      : 1;
  const prefRatio =
    drive.preferredSkills.length > 0
      ? matchedPreferredSkills.length / drive.preferredSkills.length
      : 1;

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

  const cgpaEligible = profile.cgpa >= rules.minCgpa;
  const cgpaDelta = Number((profile.cgpa - rules.minCgpa).toFixed(2));
  const tenthEligible = tenthPercent >= minTenth;
  const twelfthEligible = twelfthPercent >= minTwelfth;
  const departmentEligible = departmentMatches(profile.department, rules.allowedDepartments);
  const backlogsEligible = profile.activeBacklogs <= rules.maxBacklogs;
  const graduationYearEligible =
    rules.allowedGraduationYears.length === 0 ||
    rules.allowedGraduationYears.includes(profile.graduationYear);
  const verifiedProjectsEligible = verifiedProjects.length >= rules.minVerifiedProjects;

  const failedRules: string[] = [];
  if (!profile.isEligible) failedRules.push('Account placement eligibility restricted');
  if (!cgpaEligible) {
    failedRules.push(`Minimum CGPA ${rules.minCgpa.toFixed(2)} required (yours: ${profile.cgpa.toFixed(2)})`);
  }
  if (!tenthEligible) {
    failedRules.push(`Minimum 10th percentage ${minTenth.toFixed(1)}% required (yours: ${tenthPercent.toFixed(1)}%)`);
  }
  if (!twelfthEligible) {
    failedRules.push(`Minimum 12th/Diploma percentage ${minTwelfth.toFixed(1)}% required (yours: ${twelfthPercent.toFixed(1)}%)`);
  }
  if (!departmentEligible) {
    failedRules.push(`Department "${profile.department}" is outside allowed cohorts`);
  }
  if (!backlogsEligible) {
    failedRules.push(`Max ${rules.maxBacklogs} active backlog(s) permitted (yours: ${profile.activeBacklogs})`);
  }
  if (!graduationYearEligible) {
    failedRules.push(`Limited to graduating batch ${rules.allowedGraduationYears.join(', ')}`);
  }
  if (!verifiedProjectsEligible) {
    failedRules.push(`Requires at least ${rules.minVerifiedProjects} college-verified project(s)`);
  }

  const overallEligible = failedRules.length === 0;

  const readinessPercent = Math.min(
    100,
    Math.round(reqRatio * 65 + prefRatio * 15 + (cgpaEligible ? 10 : 0) + (verifiedProjects.length > 0 ? 10 : 0)),
  );

  const recommendations: string[] = [...failedRules];
  if (missingRequiredSkills.length > 0) {
    recommendations.push(
      `Prioritize building proof-of-work in core skills: ${missingRequiredSkills.join(', ')}.`,
    );
  }
  if (missingPreferredSkills.length > 0) {
    recommendations.push(
      `Bonus differentiators to strengthen shortlisting: ${missingPreferredSkills.join(', ')}.`,
    );
  }
  if (verifiedProjects.length === 0) {
    recommendations.push(
      'Submit at least one project for Placement Cell verification so recruiters see college-verified proof.',
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      'Strong alignment across eligibility rules, core tech stack, and verified college portfolio. Focus on machine coding & architecture rounds.',
    );
  }

  return {
    cgpaEligible,
    cgpaDelta,
    tenthEligible,
    twelfthEligible,
    departmentEligible,
    backlogsEligible,
    graduationYearEligible,
    verifiedProjectsEligible,
    overallEligible,
    failedRules,
    matchedRequiredSkills,
    missingRequiredSkills,
    matchedPreferredSkills,
    missingPreferredSkills,
    verifiedProjectsCount: verifiedProjects.length,
    verifiedAchievementsCount: verifiedAchievements.length,
    readinessPercent,
    recommendations,
  };
}

export async function findRecruiterProfileByUserId(userId: number): Promise<{
  companyId: number | null;
  companyName: string;
  designation: string;
} | null> {
  try {
    const rows = await db
      .select()
      .from(recruiterProfiles)
      .where(eq(recruiterProfiles.userId, userId))
      .limit(1);
    const first = rows[0];
    if (!first) {
      return null;
    }
    return {
      companyId: first.companyId,
      companyName: first.companyName,
      designation: first.designation,
    };
  } catch (err: unknown) {
    logger.error({ err, userId }, 'Database query failed in findRecruiterProfileByUserId');
    throw new InternalServerError('Unable to load recruiter company profile', { cause: err });
  }
}

export async function findUserByUid(uid: string): Promise<UserSummary | null> {
  return serverCache.getOrLoad(
    `${CACHE_KEYS.USER_UID_PREFIX}${uid}`,
    async () => {
      try {
        const rows = await db
          .select()
          .from(users)
          .where(and(eq(users.uid, uid), isNull(users.deletedAt)))
          .limit(1);
        const first = rows[0];
        if (!first) {
          return null;
        }
        if (first.role === 'recruiter') {
          const rp = await findRecruiterProfileByUserId(first.id);
          return toUserSummary(first, rp?.companyName ?? null);
        }
        return toUserSummary(first);
      } catch (err: unknown) {
        logger.error({ err, uid }, 'Database query failed in findUserByUid');
        throw new InternalServerError('Unable to load user profile', { cause: err });
      }
    },
    10_000,
  );
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role?: UserRole;
}): Promise<UserSummary> {
  try {
    const inserted = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        fullName: params.fullName,
        avatarUrl: params.avatarUrl,
        role: params.role ?? 'student',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          fullName: params.fullName,
          avatarUrl: params.avatarUrl,
          updatedAt: new Date(),
        },
      })
      .returning();

    const userRow = inserted[0];
    if (!userRow) {
      throw new InternalServerError('User upsert returned empty result');
    }

    if (userRow.role === 'student') {
      const existingStudent = await db
        .select({ id: students.id })
        .from(students)
        .where(eq(students.userId, userRow.id))
        .limit(1);

      if (existingStudent.length === 0) {
        const parsedUsn = parseStudentUsn(params.email);
        await db.insert(students).values({
          userId: userRow.id,
          rollNumber: parsedUsn?.usn ?? `SYN27CSE${String(userRow.id).padStart(3, '0')}`,
          department: parsedUsn?.department ?? 'CSE',
          graduationYear: parsedUsn?.graduationYear ?? 2027,
          cgpa: '8.50',
          skills: ['TypeScript', 'SQL'],
          isEligible: true,
        });
      }
    }

    const rp = userRow.role === 'recruiter' ? await findRecruiterProfileByUserId(userRow.id) : null;
    const summary = toUserSummary(userRow, rp?.companyName ?? null);
    serverCache.set(`${CACHE_KEYS.USER_UID_PREFIX}${userRow.uid}`, summary, 10_000);
    return summary;
  } catch (err: unknown) {
    if (err instanceof InternalServerError) {
      throw err;
    }
    logger.error({ err, uid: params.uid }, 'Database query failed in upsertFirebaseUser');
    throw new InternalServerError('Unable to synchronize user account', { cause: err });
  }
}

export async function findUserAuthRecordByEmail(
  email: string,
): Promise<{ user: UserSummary; passwordHash: string | null } | null> {
  try {
    const normalized = normalizeLoginIdentifier(email);
    let rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, normalized), isNull(users.deletedAt)))
      .limit(1);

    if (rows.length === 0) {
      const parsedUsn = parseStudentUsn(email);
      if (parsedUsn) {
        const studentMatch = await db
          .select({ user: users })
          .from(students)
          .innerJoin(users, eq(students.userId, users.id))
          .where(and(eq(students.rollNumber, parsedUsn.usn), isNull(users.deletedAt)))
          .limit(1);
        if (studentMatch[0]) {
          rows = [studentMatch[0].user];
        }
      }
    }

    const first = rows[0];
    if (!first) {
      return null;
    }
    const rp = first.role === 'recruiter' ? await findRecruiterProfileByUserId(first.id) : null;
    return {
      user: toUserSummary(first, rp?.companyName ?? null),
      passwordHash: first.passwordHash,
    };
  } catch (err: unknown) {
    logger.error({ err, email }, 'Database query failed in findUserAuthRecordByEmail');
    throw new InternalServerError('Unable to verify user credentials', { cause: err });
  }
}

export async function createRegisteredUser(params: {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  department: string;
  rollNumber?: string;
  companyName?: string;
  designation?: string;
}): Promise<UserSummary> {
  try {
    const normalizedEmail = normalizeLoginIdentifier(params.email);
    const parsedUsn = parseStudentUsn(normalizedEmail);
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictError('An account with this institutional ID or email already exists');
    }

    if (params.role === 'admin') {
      throw new ForbiddenError('Administrator accounts cannot be self-registered');
    }

    const accountStatus = params.role === 'student' ? 'active' : 'pending_approval';
    const uid = `cf-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        fullName: params.fullName,
        passwordHash: hashPassword(params.password),
        role: params.role,
        accountStatus,
        assignedDepartment: params.role === 'staff' ? params.department : null,
        avatarUrl: resolveGenderPortraitForName(params.fullName, params.fullName.length),
      })
      .returning();

    const userRow = inserted[0];
    if (!userRow) {
      throw new InternalServerError('Registration failed to create user record');
    }

    if (params.role === 'student') {
      await db.insert(students).values({
        userId: userRow.id,
        rollNumber: params.rollNumber?.trim().toUpperCase() || parsedUsn?.usn || `SYN27CSE${String(userRow.id).padStart(3, '0')}`,
        department: parsedUsn?.department ?? params.department,
        graduationYear: parsedUsn?.graduationYear ?? 2027,
        cgpa: '8.25',
        skills: ['Communication', 'Problem Solving'],
        isEligible: true,
      });
    }

    let resolvedCompanyName: string | null = null;
    if (params.role === 'recruiter') {
      const targetCompanyName = params.companyName?.trim() || 'Infosys';
      const existingCompany = await db
        .select()
        .from(companies)
        .where(ilike(companies.name, targetCompanyName))
        .limit(1);

      let companyId = existingCompany[0]?.id ?? null;
      if (existingCompany[0]) {
        resolvedCompanyName = existingCompany[0].name;
      } else {
        const createdCompany = await db
          .insert(companies)
          .values({
            name: targetCompanyName,
            industry: 'Technology & Engineering',
            headquarters: 'Bengaluru, Karnataka',
            website: null,
            tier: 'Campus Partner',
            overview: `${targetCompanyName} campus engineering hiring partner.`,
            engineeringCulture: 'Collaborative product engineering and ownership.',
            benefitsSummary: 'Competitive Indian campus package with relocation support.',
          })
          .returning();
        companyId = createdCompany[0]?.id ?? null;
        resolvedCompanyName = createdCompany[0]?.name ?? targetCompanyName;
      }

      await db.insert(recruiterProfiles).values({
        userId: userRow.id,
        companyId,
        companyName: resolvedCompanyName,
        designation: params.designation?.trim() || 'Campus Talent Partner',
      });
    }

    await db.insert(privacyConsents).values({
      userId: userRow.id,
      analyticsOptIn: false,
      employerSharingOptIn: false,
      communicationsOptIn: false,
      aiProcessingOptIn: false,
      policyVersion: '2027.1',
    });

    return toUserSummary(userRow, resolvedCompanyName);
  } catch (err: unknown) {
    if (err instanceof ConflictError || err instanceof InternalServerError) {
      throw err;
    }
    logger.error({ err, email: params.email }, 'Database query failed in createRegisteredUser');
    throw new InternalServerError('Unable to complete registration', { cause: err });
  }
}

export async function changeUserPassword(
  userId: number,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  try {
    const rows = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new NotFoundError('User account not found');
    }

    if (row.passwordHash && !verifyPassword(currentPassword, row.passwordHash)) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
    serverCache.invalidatePrefix(CACHE_KEYS.USER_UID_PREFIX);
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof UnauthorizedError) {
      throw err;
    }
    logger.error({ err, userId }, 'Database query failed in changeUserPassword');
    throw new InternalServerError('Unable to update account password', { cause: err });
  }
}

export async function getStudentProfileByUserId(userId: number): Promise<StudentProfile | null> {
  try {
    const rows = await db
      .select({
        student: students,
        user: users,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(and(eq(students.userId, userId), isNull(users.deletedAt)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    const docMap = await getStudentDocumentMetaMapForStudents([row.student.id]);
    const docs = docMap.get(row.student.id) ?? { resume: null, transcript: null };

    return {
      id: row.student.id,
      userId: row.user.id,
      fullName: row.user.fullName,
      email: row.user.email,
      avatarUrl: row.user.avatarUrl,
      rollNumber: row.student.rollNumber,
      department: row.student.department,
      graduationYear: row.student.graduationYear,
      cgpa: Number(row.student.cgpa),
      tenthPercentage: Number(row.student.tenthPercentage ?? 85),
      twelfthPercentage: Number(row.student.twelfthPercentage ?? 84),
      activeBacklogs: row.student.activeBacklogs,
      skills: row.student.skills,
      resumeUrl: row.student.resumeUrl,
      transcriptUrl: row.student.transcriptUrl,
      resumeDocument: docs.resume,
      transcriptDocument: docs.transcript,
      isEligible: row.student.isEligible,
      phone: row.student.phone,
      bio: row.student.bio,
      academicVerificationStatus: row.student.academicVerificationStatus ?? 'pending',
      academicVerifiedByName: row.student.academicVerifiedByName ?? null,
      academicVerificationNote: row.student.academicVerificationNote ?? null,
      academicVerifiedAt: row.student.academicVerifiedAt
        ? row.student.academicVerifiedAt.toISOString()
        : null,
      lastLedgerSyncedAt: row.student.lastLedgerSyncedAt
        ? row.student.lastLedgerSyncedAt.toISOString()
        : null,
      openDiscrepancyCount: row.student.openDiscrepancyCount ?? 0,
      verificationSource: row.student.verificationSource ?? 'manual',
      updatedAt: row.student.updatedAt.toISOString(),
    };
  } catch (err: unknown) {
    logger.error({ err, userId }, 'Database query failed in getStudentProfileByUserId');
    throw new InternalServerError('Unable to load student profile', { cause: err });
  }
}

export async function updateStudentProfile(
  userId: number,
  input: UpdateStudentProfileInput,
): Promise<StudentProfile> {
  try {
    const existingRows = await db
      .select()
      .from(students)
      .where(eq(students.userId, userId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Student profile not found');
    }

    if (input.fullName !== undefined) {
      await db
        .update(users)
        .set({ fullName: input.fullName, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    const updateValues: Partial<typeof students.$inferInsert> = {
      updatedAt: new Date(),
    };

    const academicChanged =
      (input.department !== undefined && input.department !== existing.department) ||
      (input.graduationYear !== undefined && input.graduationYear !== existing.graduationYear) ||
      (input.cgpa !== undefined && input.cgpa.toFixed(2) !== Number(existing.cgpa).toFixed(2)) ||
      (input.tenthPercentage !== undefined &&
        input.tenthPercentage.toFixed(2) !== Number(existing.tenthPercentage ?? 85).toFixed(2)) ||
      (input.twelfthPercentage !== undefined &&
        input.twelfthPercentage.toFixed(2) !== Number(existing.twelfthPercentage ?? 84).toFixed(2)) ||
      (input.activeBacklogs !== undefined && input.activeBacklogs !== existing.activeBacklogs);

    if (input.department !== undefined) updateValues.department = input.department;
    if (input.graduationYear !== undefined) updateValues.graduationYear = input.graduationYear;
    if (input.cgpa !== undefined) updateValues.cgpa = input.cgpa.toFixed(2);
    if (input.tenthPercentage !== undefined) {
      updateValues.tenthPercentage = input.tenthPercentage.toFixed(2);
    }
    if (input.twelfthPercentage !== undefined) {
      updateValues.twelfthPercentage = input.twelfthPercentage.toFixed(2);
    }
    if (input.activeBacklogs !== undefined) updateValues.activeBacklogs = input.activeBacklogs;
    if (input.skills !== undefined) updateValues.skills = input.skills;
    if (input.resumeUrl !== undefined) updateValues.resumeUrl = input.resumeUrl || null;
    if (input.transcriptUrl !== undefined) updateValues.transcriptUrl = input.transcriptUrl || null;
    if (input.phone !== undefined) updateValues.phone = input.phone;
    if (input.bio !== undefined) updateValues.bio = input.bio;

    if (academicChanged) {
      updateValues.academicVerificationStatus = 'pending';
      updateValues.academicVerifiedByUserId = null;
      updateValues.academicVerifiedByName = null;
      updateValues.academicVerificationNote = null;
      updateValues.academicVerifiedAt = null;
    }

    await db.update(students).set(updateValues).where(eq(students.userId, userId));

    const refreshed = await getStudentProfileByUserId(userId);
    if (!refreshed) {
      throw new NotFoundError('Student profile not found');
    }
    return refreshed;
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, userId }, 'Database query failed in updateStudentProfile');
    throw new InternalServerError('Unable to update student profile', { cause: err });
  }
}

export async function getStudentPortfolioByStudentId(studentId: number): Promise<{
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
}> {
  try {
    const [projectRows, achievementRows] = await Promise.all([
      db
        .select()
        .from(studentProjects)
        .where(eq(studentProjects.studentId, studentId))
        .orderBy(desc(studentProjects.createdAt)),
      db
        .select()
        .from(studentAchievements)
        .where(eq(studentAchievements.studentId, studentId))
        .orderBy(desc(studentAchievements.createdAt)),
    ]);

    return {
      projects: projectRows.map((p) => toProjectRecord(p)),
      achievements: achievementRows.map((a) => toAchievementRecord(a)),
    };
  } catch (err: unknown) {
    logger.error({ err, studentId }, 'Database query failed in getStudentPortfolioByStudentId');
    throw new InternalServerError('Unable to load student portfolio', { cause: err });
  }
}

export async function createStudentProjectRecord(
  studentId: number,
  input: CreateStudentProjectInput,
): Promise<StudentProjectRecord> {
  try {
    const inserted = await db
      .insert(studentProjects)
      .values({
        studentId,
        title: input.title,
        role: input.role,
        techStack: input.techStack,
        summary: input.summary,
        impactMetric: input.impactMetric?.trim() || null,
        repoUrl: input.repoUrl?.trim() || null,
        liveUrl: input.liveUrl?.trim() || null,
        verificationStatus: 'pending',
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Failed to create student project');
    }
    return toProjectRecord(row);
  } catch (err: unknown) {
    logger.error({ err, studentId }, 'Database query failed in createStudentProjectRecord');
    throw new InternalServerError('Unable to add project to portfolio', { cause: err });
  }
}

export async function updateStudentProjectRecord(
  studentId: number,
  projectId: number,
  input: CreateStudentProjectInput,
): Promise<StudentProjectRecord> {
  try {
    const existing = await db
      .select()
      .from(studentProjects)
      .where(eq(studentProjects.id, projectId))
      .limit(1);
    const first = existing[0];
    if (!first) {
      throw new NotFoundError('Project not found');
    }
    if (first.studentId !== studentId) {
      throw new ForbiddenError('You can only edit your own portfolio projects');
    }

    const updated = await db
      .update(studentProjects)
      .set({
        title: input.title,
        role: input.role,
        techStack: input.techStack,
        summary: input.summary,
        impactMetric: input.impactMetric?.trim() || null,
        repoUrl: input.repoUrl?.trim() || null,
        liveUrl: input.liveUrl?.trim() || null,
        verificationStatus: 'pending',
        verifiedByUserId: null,
        verifiedByName: null,
        verificationNote: null,
        verifiedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(studentProjects.id, projectId))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Project not found');
    }
    return toProjectRecord(row);
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof ForbiddenError) {
      throw err;
    }
    logger.error({ err, projectId }, 'Database query failed in updateStudentProjectRecord');
    throw new InternalServerError('Unable to update project', { cause: err });
  }
}

export async function deleteStudentProjectRecord(studentId: number, projectId: number): Promise<void> {
  try {
    const existing = await db
      .select()
      .from(studentProjects)
      .where(eq(studentProjects.id, projectId))
      .limit(1);
    const first = existing[0];
    if (!first) {
      throw new NotFoundError('Project not found');
    }
    if (first.studentId !== studentId) {
      throw new ForbiddenError('You can only remove your own portfolio projects');
    }
    await db.delete(studentProjects).where(eq(studentProjects.id, projectId));
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof ForbiddenError) {
      throw err;
    }
    logger.error({ err, projectId }, 'Database query failed in deleteStudentProjectRecord');
    throw new InternalServerError('Unable to remove project', { cause: err });
  }
}

function parseValidatedAchievementProof(input: CreateStudentAchievementInput): {
  proofFileName: string | null;
  proofMimeType: string | null;
  proofBase64: string | null;
} {
  if (!input.proofContentBase64 || input.proofContentBase64.trim().length === 0) {
    return {
      proofFileName: null,
      proofMimeType: null,
      proofBase64: null,
    };
  }
  const stripped = input.proofContentBase64
    .replace(/^data:(application\/pdf|image\/png|image\/jpeg);base64,/i, '')
    .trim();
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.byteLength === 0) {
    throw new BadRequestError('Uploaded certificate proof file was empty');
  }
  if (buffer.byteLength > 5 * 1024 * 1024) {
    throw new BadRequestError('Certificate proof file must not exceed 5 MB');
  }

  const mime = input.proofMimeType ?? 'application/pdf';
  if (mime === 'application/pdf') {
    if (buffer.subarray(0, 4).toString('utf8') !== '%PDF') {
      throw new BadRequestError('Certificate PDF must have a valid %PDF header');
    }
  } else if (mime === 'image/png') {
    const isPng =
      buffer.byteLength >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    if (!isPng) {
      throw new BadRequestError('Certificate PNG must have a valid PNG signature');
    }
  } else if (mime === 'image/jpeg') {
    const isJpeg =
      buffer.byteLength >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;
    if (!isJpeg) {
      throw new BadRequestError('Certificate JPEG must have a valid JPEG signature');
    }
  }

  const safeName = (input.proofFileName?.trim() || 'certificate_proof.pdf')
    .replace(/[^\w.\- ()]/g, '_')
    .slice(0, 180);

  return {
    proofFileName: safeName,
    proofMimeType: mime,
    proofBase64: stripped,
  };
}

export async function createStudentAchievementRecord(
  studentId: number,
  input: CreateStudentAchievementInput,
): Promise<StudentAchievementRecord> {
  try {
    const proof = parseValidatedAchievementProof(input);
    const inserted = await db
      .insert(studentAchievements)
      .values({
        studentId,
        title: input.title,
        category: input.category,
        issuer: input.issuer,
        issuerAffiliation: input.issuerAffiliation ?? 'external',
        affiliationBody: input.affiliationBody?.trim() || null,
        credentialId: input.credentialId?.trim() || null,
        achievedDate: input.achievedDate,
        credentialUrl: input.credentialUrl?.trim() || null,
        proofFileName: proof.proofFileName,
        proofMimeType: proof.proofMimeType,
        proofBase64: proof.proofBase64,
        description: input.description,
        verificationStatus: 'pending',
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Failed to create achievement');
    }
    return toAchievementRecord(row);
  } catch (err: unknown) {
    if (err instanceof BadRequestError) throw err;
    logger.error({ err, studentId }, 'Database query failed in createStudentAchievementRecord');
    throw new InternalServerError('Unable to add achievement to portfolio', { cause: err });
  }
}

export async function updateStudentAchievementRecord(
  studentId: number,
  achievementId: number,
  input: CreateStudentAchievementInput,
): Promise<StudentAchievementRecord> {
  try {
    const existing = await db
      .select()
      .from(studentAchievements)
      .where(eq(studentAchievements.id, achievementId))
      .limit(1);
    const first = existing[0];
    if (!first) {
      throw new NotFoundError('Achievement not found');
    }
    if (first.studentId !== studentId) {
      throw new ForbiddenError('You can only edit your own portfolio achievements');
    }

    const proof =
      input.proofContentBase64 !== undefined
        ? parseValidatedAchievementProof(input)
        : {
            proofFileName: first.proofFileName,
            proofMimeType: first.proofMimeType,
            proofBase64: first.proofBase64,
          };

    const updated = await db
      .update(studentAchievements)
      .set({
        title: input.title,
        category: input.category,
        issuer: input.issuer,
        issuerAffiliation: input.issuerAffiliation ?? first.issuerAffiliation ?? 'external',
        affiliationBody:
          input.affiliationBody !== undefined
            ? input.affiliationBody?.trim() || null
            : first.affiliationBody,
        credentialId:
          input.credentialId !== undefined
            ? input.credentialId?.trim() || null
            : first.credentialId,
        achievedDate: input.achievedDate,
        credentialUrl: input.credentialUrl?.trim() || null,
        proofFileName: proof.proofFileName,
        proofMimeType: proof.proofMimeType,
        proofBase64: proof.proofBase64,
        description: input.description,
        verificationStatus: 'pending',
        verifiedByUserId: null,
        verifiedByName: null,
        verificationNote: null,
        verifiedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(studentAchievements.id, achievementId))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Achievement not found');
    }
    return toAchievementRecord(row);
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof ForbiddenError || err instanceof BadRequestError) {
      throw err;
    }
    logger.error({ err, achievementId }, 'Database query failed in updateStudentAchievementRecord');
    throw new InternalServerError('Unable to update achievement', { cause: err });
  }
}

export async function getAchievementProofBinary(achievementId: number): Promise<{
  studentId: number;
  studentUserId: number;
  studentDepartment: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
} | null> {
  try {
    const rows = await db
      .select({
        achievement: studentAchievements,
        student: students,
      })
      .from(studentAchievements)
      .innerJoin(students, eq(studentAchievements.studentId, students.id))
      .where(eq(studentAchievements.id, achievementId))
      .limit(1);

    const row = rows[0];
    if (!row || !row.achievement.proofBase64) {
      return null;
    }
    return {
      studentId: row.student.id,
      studentUserId: row.student.userId,
      studentDepartment: row.student.department,
      fileName: row.achievement.proofFileName ?? `achievement_${achievementId}.pdf`,
      mimeType: row.achievement.proofMimeType ?? 'application/pdf',
      buffer: Buffer.from(row.achievement.proofBase64, 'base64'),
    };
  } catch (err: unknown) {
    logger.error({ err, achievementId }, 'Database query failed in getAchievementProofBinary');
    throw new InternalServerError('Unable to read certificate proof attachment', { cause: err });
  }
}

export async function deleteStudentAchievementRecord(
  studentId: number,
  achievementId: number,
): Promise<void> {
  try {
    const existing = await db
      .select()
      .from(studentAchievements)
      .where(eq(studentAchievements.id, achievementId))
      .limit(1);
    const first = existing[0];
    if (!first) {
      throw new NotFoundError('Achievement not found');
    }
    if (first.studentId !== studentId) {
      throw new ForbiddenError('You can only remove your own portfolio achievements');
    }
    await db.delete(studentAchievements).where(eq(studentAchievements.id, achievementId));
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof ForbiddenError) {
      throw err;
    }
    logger.error({ err, achievementId }, 'Database query failed in deleteStudentAchievementRecord');
    throw new InternalServerError('Unable to remove achievement', { cause: err });
  }
}

export async function listVerificationQueue(
  departmentScope?: string | null,
): Promise<VerificationQueueResponse> {
  try {
    const [projectRows, achievementRows, documentRows, academicRows] = await Promise.all([
      db
        .select({
          project: studentProjects,
          student: students,
          user: users,
        })
        .from(studentProjects)
        .innerJoin(students, eq(studentProjects.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .where(
          departmentScope
            ? and(eq(students.department, departmentScope), isNull(users.deletedAt))
            : isNull(users.deletedAt),
        )
        .orderBy(desc(studentProjects.updatedAt)),
      db
        .select({
          achievement: studentAchievements,
          student: students,
          user: users,
        })
        .from(studentAchievements)
        .innerJoin(students, eq(studentAchievements.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .where(
          departmentScope
            ? and(eq(students.department, departmentScope), isNull(users.deletedAt))
            : isNull(users.deletedAt),
        )
        .orderBy(desc(studentAchievements.updatedAt)),
      db
        .select({
          doc: studentDocuments,
          student: students,
          user: users,
        })
        .from(studentDocuments)
        .innerJoin(students, eq(studentDocuments.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .where(
          departmentScope
            ? and(eq(students.department, departmentScope), isNull(users.deletedAt))
            : isNull(users.deletedAt),
        )
        .orderBy(desc(studentDocuments.updatedAt)),
      db
        .select({
          student: students,
          user: users,
        })
        .from(students)
        .innerJoin(users, eq(students.userId, users.id))
        .where(
          departmentScope
            ? and(
                eq(students.department, departmentScope),
                gte(students.graduationYear, 2027),
                isNull(users.deletedAt),
              )
            : and(gte(students.graduationYear, 2027), isNull(users.deletedAt)),
        )
        .orderBy(desc(students.updatedAt)),
    ]);

    return {
      projects: projectRows.map((row) =>
        toProjectRecord(row.project, {
          name: row.user.fullName,
          rollNumber: row.student.rollNumber,
          department: row.student.department,
        }),
      ),
      achievements: achievementRows.map((row) =>
        toAchievementRecord(row.achievement, {
          name: row.user.fullName,
          rollNumber: row.student.rollNumber,
          department: row.student.department,
        }),
      ),
      documents: documentRows.map((row) => ({
        id: row.doc.id,
        studentId: row.doc.studentId,
        studentName: row.user.fullName,
        studentRollNumber: row.student.rollNumber,
        studentDepartment: row.student.department,
        docType: row.doc.docType,
        fileName: row.doc.fileName,
        mimeType: row.doc.mimeType,
        sizeBytes: row.doc.sizeBytes,
        downloadUrl: `/api/students/${row.doc.studentId}/documents/${row.doc.docType}`,
        verificationStatus: row.doc.verificationStatus ?? 'pending',
        verifiedByName: row.doc.verifiedByName ?? null,
        verificationNote: row.doc.verificationNote ?? null,
        verifiedAt: row.doc.verifiedAt ? row.doc.verifiedAt.toISOString() : null,
        updatedAt: row.doc.updatedAt.toISOString(),
      })),
      academicClaims: academicRows.map((row) => ({
        studentId: row.student.id,
        userId: row.user.id,
        studentName: row.user.fullName,
        studentRollNumber: row.student.rollNumber,
        studentDepartment: row.student.department,
        graduationYear: row.student.graduationYear,
        cgpa: Number(row.student.cgpa),
        tenthPercentage: Number(row.student.tenthPercentage ?? 85),
        twelfthPercentage: Number(row.student.twelfthPercentage ?? 84),
        activeBacklogs: row.student.activeBacklogs,
        academicVerificationStatus: row.student.academicVerificationStatus ?? 'pending',
        academicVerifiedByName: row.student.academicVerifiedByName ?? null,
        academicVerificationNote: row.student.academicVerificationNote ?? null,
        academicVerifiedAt: row.student.academicVerifiedAt
          ? row.student.academicVerifiedAt.toISOString()
          : null,
        updatedAt: row.student.updatedAt.toISOString(),
      })),
    };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listVerificationQueue');
    throw new InternalServerError('Unable to fetch faculty verification queue', { cause: err });
  }
}

export async function getVerificationItemMeta(
  itemType: 'project' | 'achievement' | 'document' | 'academic',
  itemId: number,
): Promise<{ studentId: number; studentDepartment: string } | null> {
  try {
    if (itemType === 'project') {
      const rows = await db
        .select({ studentId: students.id, studentDepartment: students.department })
        .from(studentProjects)
        .innerJoin(students, eq(studentProjects.studentId, students.id))
        .where(eq(studentProjects.id, itemId))
        .limit(1);
      return rows[0] ?? null;
    }
    if (itemType === 'achievement') {
      const rows = await db
        .select({ studentId: students.id, studentDepartment: students.department })
        .from(studentAchievements)
        .innerJoin(students, eq(studentAchievements.studentId, students.id))
        .where(eq(studentAchievements.id, itemId))
        .limit(1);
      return rows[0] ?? null;
    }
    if (itemType === 'document') {
      const rows = await db
        .select({ studentId: students.id, studentDepartment: students.department })
        .from(studentDocuments)
        .innerJoin(students, eq(studentDocuments.studentId, students.id))
        .where(eq(studentDocuments.id, itemId))
        .limit(1);
      return rows[0] ?? null;
    }
    const rows = await db
      .select({ studentId: students.id, studentDepartment: students.department })
      .from(students)
      .where(eq(students.id, itemId))
      .limit(1);
    return rows[0] ?? null;
  } catch (err: unknown) {
    logger.error({ err, itemType, itemId }, 'Database query failed in getVerificationItemMeta');
    throw new InternalServerError('Unable to inspect verification item', { cause: err });
  }
}

export async function verifyPortfolioItemRecord(params: {
  itemType: 'project' | 'achievement' | 'document' | 'academic';
  itemId: number;
  verifier: UserSummary;
  input: VerifyPortfolioItemInput;
}): Promise<{
  item:
    | StudentProjectRecord
    | StudentAchievementRecord
    | StudentDocumentMeta
    | StudentAcademicClaimRecord;
  studentUserId: number;
  itemTitle: string;
}> {
  try {
    const now = new Date();
    if (params.itemType === 'project') {
      const updated = await db
        .update(studentProjects)
        .set({
          verificationStatus: params.input.verificationStatus,
          verifiedByUserId: params.verifier.id,
          verifiedByName: params.verifier.fullName,
          verificationNote: params.input.verificationNote?.trim() || null,
          verifiedAt: now,
          updatedAt: now,
        })
        .where(eq(studentProjects.id, params.itemId))
        .returning();

      const row = updated[0];
      if (!row) {
        throw new NotFoundError('Project item not found');
      }
      const studentUserId = (await findStudentUserId(row.studentId)) ?? 0;
      return {
        item: toProjectRecord(row),
        studentUserId,
        itemTitle: row.title,
      };
    }

    if (params.itemType === 'achievement') {
      const updated = await db
        .update(studentAchievements)
        .set({
          verificationStatus: params.input.verificationStatus,
          verifiedByUserId: params.verifier.id,
          verifiedByName: params.verifier.fullName,
          verificationNote: params.input.verificationNote?.trim() || null,
          verifiedAt: now,
          updatedAt: now,
        })
        .where(eq(studentAchievements.id, params.itemId))
        .returning();

      const row = updated[0];
      if (!row) {
        throw new NotFoundError('Achievement item not found');
      }
      const studentUserId = (await findStudentUserId(row.studentId)) ?? 0;
      return {
        item: toAchievementRecord(row),
        studentUserId,
        itemTitle: row.title,
      };
    }

    if (params.itemType === 'document') {
      const updated = await db
        .update(studentDocuments)
        .set({
          verificationStatus: params.input.verificationStatus,
          verifiedByUserId: params.verifier.id,
          verifiedByName: params.verifier.fullName,
          verificationNote: params.input.verificationNote?.trim() || null,
          verifiedAt: now,
          updatedAt: now,
        })
        .where(eq(studentDocuments.id, params.itemId))
        .returning();

      const row = updated[0];
      if (!row) {
        throw new NotFoundError('Student PDF document not found');
      }
      const studentUserId = (await findStudentUserId(row.studentId)) ?? 0;
      const docLabel = row.docType === 'resume' ? 'Resume PDF' : 'Transcript PDF';
      return {
        item: {
          id: row.id,
          studentId: row.studentId,
          docType: row.docType,
          fileName: row.fileName,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          downloadUrl: `/api/students/${row.studentId}/documents/${row.docType}`,
          verificationStatus: row.verificationStatus,
          verifiedByName: row.verifiedByName,
          verificationNote: row.verificationNote,
          verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
          updatedAt: row.updatedAt.toISOString(),
        },
        studentUserId,
        itemTitle: `${docLabel} (${row.fileName})`,
      };
    }

    // itemType === 'academic' (itemId === students.id)
    const updatedStudents = await db
      .update(students)
      .set({
        academicVerificationStatus: params.input.verificationStatus,
        academicVerifiedByUserId: params.verifier.id,
        academicVerifiedByName: params.verifier.fullName,
        academicVerificationNote: params.input.verificationNote?.trim() || null,
        academicVerifiedAt: now,
        updatedAt: now,
      })
      .where(eq(students.id, params.itemId))
      .returning();

    const studentRow = updatedStudents[0];
    if (!studentRow) {
      throw new NotFoundError('Student academic record not found');
    }
    const userRows = await db.select().from(users).where(eq(users.id, studentRow.userId)).limit(1);
    const userRow = userRows[0];

    return {
      item: {
        studentId: studentRow.id,
        userId: studentRow.userId,
        studentName: userRow?.fullName ?? 'Student',
        studentRollNumber: studentRow.rollNumber,
        studentDepartment: studentRow.department,
        graduationYear: studentRow.graduationYear,
        cgpa: Number(studentRow.cgpa),
        tenthPercentage: Number(studentRow.tenthPercentage ?? 85),
        twelfthPercentage: Number(studentRow.twelfthPercentage ?? 84),
        activeBacklogs: studentRow.activeBacklogs,
        academicVerificationStatus: studentRow.academicVerificationStatus,
        academicVerifiedByName: studentRow.academicVerifiedByName,
        academicVerificationNote: studentRow.academicVerificationNote,
        academicVerifiedAt: studentRow.academicVerifiedAt
          ? studentRow.academicVerifiedAt.toISOString()
          : null,
        updatedAt: studentRow.updatedAt.toISOString(),
      },
      studentUserId: studentRow.userId,
      itemTitle: `Academic Credentials (CGPA ${Number(studentRow.cgpa).toFixed(2)})`,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, params }, 'Database query failed in verifyPortfolioItemRecord');
    throw new InternalServerError('Unable to update verification status', { cause: err });
  }
}

export async function listVerifiedTalentDossiers(options?: {
  respectEmployerConsent?: boolean;
  department?: string;
  minCgpa?: number;
  search?: string;
  verifiedOnly?: boolean;
  eligibilityFilter?: 'all' | 'unplaced' | 'upgrade_eligible';
}): Promise<VerifiedStudentDossier[]> {
  try {
    const [policy, studentRows, allProjects, allAchievements, consents, verifiedEvidenceRows] =
      await Promise.all([
        getActivePlacementPolicy(),
        db
          .select({
            student: students,
            user: users,
          })
          .from(students)
          .innerJoin(users, eq(students.userId, users.id))
          .where(and(isNull(users.deletedAt), gte(students.graduationYear, 2027))),
        db.select().from(studentProjects).orderBy(desc(studentProjects.updatedAt)),
        db.select().from(studentAchievements).orderBy(desc(studentAchievements.updatedAt)),
        db.select().from(privacyConsents),
        db
          .select({
            evidence: milestoneEvidence,
            milestoneTitle: milestones.title,
            milestoneId: milestones.id,
            studentId: roadmaps.studentId,
          })
          .from(milestoneEvidence)
          .innerJoin(milestones, eq(milestoneEvidence.milestoneId, milestones.id))
          .innerJoin(roadmapVersions, eq(milestones.roadmapVersionId, roadmapVersions.id))
          .innerJoin(roadmaps, eq(roadmapVersions.roadmapId, roadmaps.id))
          .where(eq(milestoneEvidence.trust, 'verified'))
          .orderBy(desc(milestoneEvidence.verifiedAt), desc(milestoneEvidence.createdAt)),
      ]);

    const verifiedMilestoneIds = Array.from(
      new Set(verifiedEvidenceRows.map((row) => row.milestoneId)),
    );
    const verifiedSourceRows =
      verifiedMilestoneIds.length > 0
        ? await db
            .select()
            .from(milestoneSources)
            .where(inArray(milestoneSources.milestoneId, verifiedMilestoneIds))
        : [];
    const primarySkillByMilestoneId = new Map<number, string>();
    for (const src of verifiedSourceRows) {
      if (!primarySkillByMilestoneId.has(src.milestoneId)) {
        const cleaned = src.label
          .replace(/^Missing skill:\s*/i, '')
          .replace(/\s*\(priority\s*#\d+\)$/i, '')
          .trim();
        if (cleaned) {
          primarySkillByMilestoneId.set(src.milestoneId, cleaned);
        }
      }
    }

    const verifiedPrepSkillsByStudentId = new Map<number, RecruiterVerifiedSkillGrowthItem[]>();
    for (const row of verifiedEvidenceRows) {
      const list = verifiedPrepSkillsByStudentId.get(row.studentId) ?? [];
      const fallbackSkill = row.milestoneTitle
        .replace(/^(Master|Build with|Verify|Complete)\s+/i, '')
        .trim();
      list.push({
        milestoneTitle: row.milestoneTitle,
        skill: primarySkillByMilestoneId.get(row.milestoneId) ?? fallbackSkill,
        evidenceKind: row.evidence.kind,
        verifiedAt: (row.evidence.verifiedAt ?? row.evidence.createdAt).toISOString(),
        verificationNote: row.evidence.verificationNote ?? null,
      });
      verifiedPrepSkillsByStudentId.set(row.studentId, list);
    }

    const studentIds = studentRows.map((r) => r.student.id);
    const [policyContextMap, docMetaMap] = await Promise.all([
      getStudentPolicyContextMap(policy, studentIds),
      getStudentDocumentMetaMapForStudents(studentIds),
    ]);

    const consentByUserId = new Map(consents.map((c) => [c.userId, c]));
    const projectsByStudentId = new Map<number, StudentProjectRecord[]>();
    for (const p of allProjects) {
      const list = projectsByStudentId.get(p.studentId) ?? [];
      list.push(toProjectRecord(p));
      projectsByStudentId.set(p.studentId, list);
    }

    const achievementsByStudentId = new Map<number, StudentAchievementRecord[]>();
    for (const a of allAchievements) {
      const list = achievementsByStudentId.get(a.studentId) ?? [];
      list.push(toAchievementRecord(a));
      achievementsByStudentId.set(a.studentId, list);
    }

    const searchLower = options?.search?.trim().toLowerCase() ?? '';
    const minCgpa = options?.minCgpa ?? 0;
    const eligFilter = options?.eligibilityFilter ?? 'all';

    const dossiers: VerifiedStudentDossier[] = [];
    for (const row of studentRows) {
      if (options?.respectEmployerConsent) {
        const consent = consentByUserId.get(row.user.id);
        if (!consent || !consent.employerSharingOptIn) {
          continue;
        }
      }

      const cgpa = Number(row.student.cgpa);
      if (cgpa < minCgpa) {
        continue;
      }
      if (
        options?.department &&
        options.department !== 'all' &&
        !departmentMatches(row.student.department, [options.department])
      ) {
        continue;
      }

      const projects = projectsByStudentId.get(row.student.id) ?? [];
      const achievements = achievementsByStudentId.get(row.student.id) ?? [];
      const verifiedProjects = projects.filter((p) => p.verificationStatus === 'verified');
      const verifiedAchievements = achievements.filter((a) => a.verificationStatus === 'verified');
      const verifiedPrepSkills = verifiedPrepSkillsByStudentId.get(row.student.id) ?? [];

      if (options?.verifiedOnly && verifiedProjects.length === 0 && verifiedAchievements.length === 0) {
        continue;
      }

      const policyBundle = policyContextMap.get(row.student.id);
      const snapshot =
        policyBundle?.snapshot ??
        computeStudentPolicySnapshot({
          policy,
          acceptedOffer: null,
          activeApplicationsCount: 0,
          activeWaivers: [],
        });
      const placementEligibilityFlag = computeTalentEligibilityFlag({
        policy,
        snapshot,
      });

      if (eligFilter === 'unplaced' && placementEligibilityFlag.tierStatus !== 'unplaced') {
        continue;
      }
      if (eligFilter === 'upgrade_eligible' && !placementEligibilityFlag.eligibleForUpgrade) {
        continue;
      }

      if (searchLower.length > 0) {
        const hay = [
          row.user.fullName,
          row.student.rollNumber,
          row.student.department,
          ...row.student.skills,
          ...projects.flatMap((p) => [p.title, ...p.techStack]),
          ...achievements.map((a) => a.title),
          ...verifiedPrepSkills.flatMap((v) => [v.skill, v.milestoneTitle]),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchLower)) {
          continue;
        }
      }

      const docs = docMetaMap.get(row.student.id) ?? { resume: null, transcript: null };
      const profileObj: StudentProfile = {
        id: row.student.id,
        userId: row.user.id,
        fullName: row.user.fullName,
        email: row.user.email,
        avatarUrl: row.user.avatarUrl,
        rollNumber: row.student.rollNumber,
        department: row.student.department,
        graduationYear: row.student.graduationYear,
        cgpa,
        tenthPercentage: Number(row.student.tenthPercentage ?? 85),
        twelfthPercentage: Number(row.student.twelfthPercentage ?? 84),
        activeBacklogs: row.student.activeBacklogs,
        skills: row.student.skills,
        resumeUrl: row.student.resumeUrl,
        transcriptUrl: row.student.transcriptUrl,
        resumeDocument: docs.resume,
        transcriptDocument: docs.transcript,
        isEligible: row.student.isEligible,
        phone: row.student.phone,
        bio: row.student.bio,
        academicVerificationStatus: row.student.academicVerificationStatus ?? 'pending',
        academicVerifiedByName: row.student.academicVerifiedByName ?? null,
        academicVerificationNote: row.student.academicVerificationNote ?? null,
        academicVerifiedAt: row.student.academicVerifiedAt
          ? row.student.academicVerifiedAt.toISOString()
          : null,
        lastLedgerSyncedAt: row.student.lastLedgerSyncedAt
          ? row.student.lastLedgerSyncedAt.toISOString()
          : null,
        openDiscrepancyCount: row.student.openDiscrepancyCount ?? 0,
        verificationSource: row.student.verificationSource ?? 'manual',
        updatedAt: row.student.updatedAt.toISOString(),
      };

      dossiers.push({
        profile: profileObj,
        projects,
        achievements,
        verifiedProjectCount: verifiedProjects.length,
        verifiedAchievementCount: verifiedAchievements.length,
        profileCompletion: computeProfileCompletion(
          profileObj,
          verifiedProjects.length,
          verifiedAchievements.length,
        ),
        placementEligibilityFlag,
        verifiedPrepSkills,
      });
    }

    return dossiers.sort(
      (a, b) =>
        b.verifiedProjectCount +
        b.verifiedAchievementCount -
        (a.verifiedProjectCount + a.verifiedAchievementCount) ||
        b.profile.cgpa - a.profile.cgpa,
    );
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listVerifiedTalentDossiers');
    throw new InternalServerError('Unable to load verified student talent dossiers', { cause: err });
  }
}

export async function listDrives(viewerUserId?: number): Promise<PlacementDrive[]> {
  try {
    const [policy, driveRows, companyRows, counts, bookmarkRows] = await Promise.all([
      getActivePlacementPolicy(),
      db.select().from(drives).orderBy(drives.deadline),
      db.select({ id: companies.id, name: companies.name, industry: companies.industry }).from(companies),
      db
        .select({
          driveId: applications.driveId,
          count: sql<number>`count(*)::int`,
        })
        .from(applications)
        .where(isNull(applications.deletedAt))
        .groupBy(applications.driveId),
      viewerUserId !== undefined
        ? db
            .select({ driveId: driveBookmarks.driveId })
            .from(driveBookmarks)
            .where(eq(driveBookmarks.userId, viewerUserId))
        : Promise.resolve([] as Array<{ driveId: number }>),
    ]);

    const countMap = new Map(counts.map((c) => [c.driveId, c.count]));
    const industryByCompId = new Map(companyRows.map((c) => [c.id, c.industry]));
    const industryByName = new Map(companyRows.map((c) => [c.name.toLowerCase(), c.industry]));
    const bookmarkedIds = new Set(bookmarkRows.map((b) => b.driveId));

    let studentCtx: {
      profile: StudentProfile;
      skillsAndStack: string[];
      verifiedProjectsCount: number;
      policySnapshot: ReturnType<typeof computeStudentPolicySnapshot>;
    } | null = null;

    if (viewerUserId !== undefined) {
      const profile = await getStudentProfileByUserId(viewerUserId);
      if (profile) {
        const [portfolio, contextMap] = await Promise.all([
          getStudentPortfolioByStudentId(profile.id),
          getStudentPolicyContextMap(policy, [profile.id]),
        ]);
        const snapshot =
          contextMap.get(profile.id)?.snapshot ??
          computeStudentPolicySnapshot({
            policy,
            acceptedOffer: null,
            activeApplicationsCount: 0,
            activeWaivers: [],
          });
        studentCtx = {
          profile,
          skillsAndStack: [
            ...profile.skills,
            ...portfolio.projects.flatMap((p) => p.techStack),
          ],
          verifiedProjectsCount: portfolio.projects.filter((p) => p.verificationStatus === 'verified')
            .length,
          policySnapshot: snapshot,
        };
      }
    }

    return driveRows.map((row) => {
      const industry =
        (row.companyId ? industryByCompId.get(row.companyId) : undefined) ??
        industryByName.get(row.companyName.toLowerCase()) ??
        'Technology & Engineering';
      const driveRecord = toDriveRecord(
        row,
        countMap.get(row.id) ?? 0,
        industry,
        bookmarkedIds.has(row.id),
      );
      driveRecord.compensationTier = classifyCompensationTier(driveRecord.packageMax, policy);
      if (studentCtx) {
        driveRecord.studentEvaluation = evaluateStudentDriveEligibility({
          profile: studentCtx.profile,
          studentSkillsAndStack: studentCtx.skillsAndStack,
          verifiedProjectsCount: studentCtx.verifiedProjectsCount,
          drive: driveRecord,
        });
        driveRecord.policyCheck = evaluateDrivePolicyEligibility({
          policy,
          snapshot: studentCtx.policySnapshot,
          drivePackageMax: driveRecord.packageMax,
        });
      }
      return driveRecord;
    });
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listDrives');
    throw new InternalServerError('Unable to fetch placement drives', { cause: err });
  }
}

export async function findDriveById(driveId: number): Promise<PlacementDrive | null> {
  try {
    const [policy, rows] = await Promise.all([
      getActivePlacementPolicy(),
      db.select().from(drives).where(eq(drives.id, driveId)).limit(1),
    ]);
    const row = rows[0];
    if (!row) return null;
    const record = toDriveRecord(row);
    record.compensationTier = classifyCompensationTier(record.packageMax, policy);
    return record;
  } catch (err: unknown) {
    logger.error({ err, driveId }, 'Database query failed in findDriveById');
    throw new InternalServerError('Unable to load drive record', { cause: err });
  }
}

export async function getDriveDossierRecord(
  driveId: number,
  studentUserId?: number,
): Promise<DriveDossier> {
  try {
    const drive = await findDriveById(driveId);
    if (!drive) {
      throw new NotFoundError('Placement drive not found');
    }

    let companyRow: typeof companies.$inferSelect | null = null;
    if (drive.companyId !== null) {
      const cRows = await db
        .select()
        .from(companies)
        .where(eq(companies.id, drive.companyId))
        .limit(1);
      companyRow = cRows[0] ?? null;
    }
    if (!companyRow) {
      const cRows = await db
        .select()
        .from(companies)
        .where(ilike(companies.name, drive.companyName))
        .limit(1);
      companyRow = cRows[0] ?? null;
    }

    let companyHires: HistoricalHireRecord[] = [];
    let companyExperiences: InterviewExperienceRecord[] = [];

    if (companyRow) {
      const [hRows, eRows] = await Promise.all([
        db
          .select()
          .from(historicalHires)
          .where(eq(historicalHires.companyId, companyRow.id))
          .orderBy(desc(historicalHires.academicYear)),
        db
          .select()
          .from(interviewExperiences)
          .where(eq(interviewExperiences.companyId, companyRow.id))
          .orderBy(desc(interviewExperiences.graduationYear)),
      ]);

      const companyName = companyRow.name;
      companyHires = hRows.map((h) => ({
        id: h.id,
        companyId: h.companyId,
        companyName,
        academicYear: h.academicYear,
        department: h.department,
        hiresCount: h.hiresCount,
        avgCtcInr: h.avgCtcInr,
        highestCtcInr: h.highestCtcInr,
        minCgpaCutoff: Number(h.minCgpaCutoff),
      }));

      companyExperiences = eRows.map((e) => ({
        id: e.id,
        companyId: e.companyId,
        companyName,
        alumniName: e.alumniName,
        graduationYear: e.graduationYear,
        roleTitle: e.roleTitle,
        difficulty: e.difficulty,
        outcome: e.outcome,
        roundsSummary: e.roundsSummary,
        questionsAsked: e.questionsAsked,
        prepTips: e.prepTips,
        isSyntheticEstimate: e.isSyntheticEstimate ?? false,
        createdAt: e.createdAt.toISOString(),
      }));
    }

    let skillGap: SkillGapAnalysis | null = null;
    if (studentUserId !== undefined) {
      const [bookmarkRow, profile] = await Promise.all([
        db
          .select({ id: driveBookmarks.id })
          .from(driveBookmarks)
          .where(and(eq(driveBookmarks.userId, studentUserId), eq(driveBookmarks.driveId, driveId)))
          .limit(1),
        getStudentProfileByUserId(studentUserId),
      ]);
      drive.isBookmarked = bookmarkRow.length > 0;
      if (profile) {
        const [policy, portfolio, contextMap] = await Promise.all([
          getActivePlacementPolicy(),
          getStudentPortfolioByStudentId(profile.id),
          getStudentPolicyContextMap(await getActivePlacementPolicy(), [profile.id]),
        ]);
        const snapshot =
          contextMap.get(profile.id)?.snapshot ??
          computeStudentPolicySnapshot({
            policy,
            acceptedOffer: null,
            activeApplicationsCount: 0,
            activeWaivers: [],
          });
        drive.policyCheck = evaluateDrivePolicyEligibility({
          policy,
          snapshot,
          drivePackageMax: drive.packageMax,
        });
        skillGap = computeSkillGapAnalysis({
          profile,
          projects: portfolio.projects,
          achievements: portfolio.achievements,
          drive,
        });
      }
    }

    return {
      drive,
      company: companyRow ? toCompanyProfile(companyRow) : null,
      historicalHires: companyHires,
      interviewExperiences: companyExperiences,
      skillGap,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, driveId }, 'Database query failed in getDriveDossierRecord');
    throw new InternalServerError('Unable to load drive dossier', { cause: err });
  }
}

export async function bookmarkDriveRecord(userId: number, driveId: number): Promise<void> {
  try {
    const drive = await findDriveById(driveId);
    if (!drive) {
      throw new NotFoundError('Placement drive not found');
    }
    await db
      .insert(driveBookmarks)
      .values({ userId, driveId })
      .onConflictDoNothing();
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, userId, driveId }, 'Database query failed in bookmarkDriveRecord');
    throw new InternalServerError('Unable to save placement drive bookmark', { cause: err });
  }
}

export async function removeDriveBookmarkRecord(userId: number, driveId: number): Promise<void> {
  try {
    await db
      .delete(driveBookmarks)
      .where(and(eq(driveBookmarks.userId, userId), eq(driveBookmarks.driveId, driveId)));
  } catch (err: unknown) {
    logger.error({ err, userId, driveId }, 'Database query failed in removeDriveBookmarkRecord');
    throw new InternalServerError('Unable to remove placement drive bookmark', { cause: err });
  }
}

export async function createDriveRecord(input: CreateDriveInput): Promise<PlacementDrive> {
  try {
    const matchedCompanies = await db
      .select()
      .from(companies)
      .where(ilike(companies.name, input.companyName.trim()))
      .limit(1);

    let companyId = matchedCompanies[0]?.id ?? null;
    if (!companyId) {
      const insertedComp = await db
        .insert(companies)
        .values({
          name: input.companyName.trim(),
          industry: 'Campus Recruitment Partner',
          headquarters: input.location,
          website: null,
          tier: 'Partner Employer',
          overview: `${input.companyName.trim()} engineering and graduate hiring program.`,
          engineeringCulture: 'Structured campus onboarding with mentorship and domain ownership.',
          benefitsSummary: 'Competitive CTC with annual performance bonuses.',
        })
        .returning();
      companyId = insertedComp[0]?.id ?? null;
    }

    const defaultRounds =
      input.selectionRounds && input.selectionRounds.length > 0
        ? input.selectionRounds
        : [
            {
              roundNumber: 1,
              title: 'Online Technical Assessment',
              format: 'Proctored Coding & Aptitude',
              durationMinutes: 90,
              topics: input.requiredSkills.length > 0 ? input.requiredSkills : ['DSA', 'Problem Solving'],
            },
            {
              roundNumber: 2,
              title: 'Technical & Portfolio Deep Dive',
              format: 'Live Interview',
              durationMinutes: 60,
              topics: ['Core CS Fundamentals', 'Verified College Projects'],
            },
          ];

    const inserted = await db
      .insert(drives)
      .values({
        companyId,
        companyName: input.companyName,
        roleTitle: input.roleTitle,
        location: input.location,
        workMode: input.workMode,
        packageMin: input.packageMin,
        packageMax: input.packageMax,
        currency: input.currency,
        minCgpa: input.minCgpa.toFixed(2),
        eligibleDepartments: input.eligibleDepartments,
        deadline: new Date(input.deadline),
        status: 'open',
        description: input.description,
        ctcBreakdown: input.ctcBreakdown ?? {
          baseInr: Math.round(input.packageMax * 0.8),
          variableInr: Math.round(input.packageMax * 0.1),
          joiningBonusInr: Math.round(input.packageMax * 0.05),
          equityOrEsopInr: 0,
          relocationInr: Math.round(input.packageMax * 0.05),
          notes: 'Estimated CTC breakup published by Training & Placement Cell.',
        },
        requiredSkills: input.requiredSkills,
        preferredSkills: input.preferredSkills,
        selectionRounds: defaultRounds,
        eligibilityRules: input.eligibilityRules ?? {
          minCgpa: input.minCgpa,
          minTenthPercent: 60,
          minTwelfthPercent: 60,
          maxBacklogs: 0,
          allowedDepartments: input.eligibleDepartments,
          allowedGraduationYears: [2027],
          minVerifiedProjects: 0,
          requiredSkills: input.requiredSkills,
        },
        backlogPolicy: input.backlogPolicy,
        bondDetails: input.bondDetails,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Drive creation returned no record');
    }
    return toDriveRecord(row, 0, matchedCompanies[0]?.industry ?? 'Campus Recruitment Partner');
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in createDriveRecord');
    throw new InternalServerError('Unable to create placement drive', { cause: err });
  }
}

export async function updateDriveRecord(
  driveId: number,
  input: UpdateDriveInput,
): Promise<PlacementDrive> {
  try {
    const existingRows = await db.select().from(drives).where(eq(drives.id, driveId)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Placement drive not found');
    }

    const updateSet: Partial<typeof drives.$inferInsert> = {};
    if (input.roleTitle !== undefined) updateSet.roleTitle = input.roleTitle.trim();
    if (input.location !== undefined) updateSet.location = input.location.trim();
    if (input.workMode !== undefined) updateSet.workMode = input.workMode;
    if (input.packageMin !== undefined) updateSet.packageMin = input.packageMin;
    if (input.packageMax !== undefined) updateSet.packageMax = input.packageMax;
    if (input.minCgpa !== undefined) updateSet.minCgpa = input.minCgpa.toFixed(2);
    if (input.eligibleDepartments !== undefined) {
      updateSet.eligibleDepartments = input.eligibleDepartments;
    }
    if (input.deadline !== undefined) {
      updateSet.deadline = new Date(input.deadline);
    }
    if (input.status !== undefined) updateSet.status = input.status;
    if (input.description !== undefined) updateSet.description = input.description.trim();
    if (input.requiredSkills !== undefined) updateSet.requiredSkills = input.requiredSkills;
    if (input.preferredSkills !== undefined) updateSet.preferredSkills = input.preferredSkills;
    if (input.ctcBreakdown !== undefined) updateSet.ctcBreakdown = input.ctcBreakdown;
    if (input.selectionRounds !== undefined) updateSet.selectionRounds = input.selectionRounds;
    if (input.backlogPolicy !== undefined) updateSet.backlogPolicy = input.backlogPolicy.trim();
    if (input.bondDetails !== undefined) updateSet.bondDetails = input.bondDetails.trim();

    if (input.eligibilityRules !== undefined && input.eligibilityRules !== null) {
      updateSet.eligibilityRules = input.eligibilityRules;
    } else if (
      input.minCgpa !== undefined ||
      input.eligibleDepartments !== undefined ||
      input.requiredSkills !== undefined
    ) {
      const currentRules = existing.eligibilityRules ?? {
        minCgpa: Number(existing.minCgpa),
        minTenthPercent: 60,
        minTwelfthPercent: 60,
        maxBacklogs: 0,
        allowedDepartments: existing.eligibleDepartments,
        allowedGraduationYears: [2027],
        minVerifiedProjects: 0,
        requiredSkills: existing.requiredSkills ?? [],
      };
      updateSet.eligibilityRules = {
        ...currentRules,
        minCgpa: input.minCgpa ?? currentRules.minCgpa,
        allowedDepartments: input.eligibleDepartments ?? currentRules.allowedDepartments,
        requiredSkills: input.requiredSkills ?? currentRules.requiredSkills,
      };
    }

    const updated = await db
      .update(drives)
      .set(updateSet)
      .where(eq(drives.id, driveId))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Placement drive not found');
    }

    const [policy, appsCountRows] = await Promise.all([
      getActivePlacementPolicy(),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(applications)
        .where(and(eq(applications.driveId, driveId), isNull(applications.deletedAt))),
    ]);

    const record = toDriveRecord(row, appsCountRows[0]?.count ?? 0);
    record.compensationTier = classifyCompensationTier(record.packageMax, policy);
    return record;
  } catch (err: unknown) {
    if (err instanceof NotFoundError) throw err;
    logger.error({ err, driveId }, 'Database query failed in updateDriveRecord');
    throw new InternalServerError('Unable to update placement drive', { cause: err });
  }
}

export async function getPastAnalyticsSummary(): Promise<PastAnalyticsSummary> {
  return serverCache.getOrLoad(
    CACHE_KEYS.PAST_ANALYTICS,
    async () => {
      try {
        const dataset = getGroundTruthSeedDataset();
    const [companyRows, hireRows, experienceRows, driveRows, appRows, offerRows] = await Promise.all([
      db.select().from(companies).orderBy(companies.name),
      db.select().from(historicalHires).orderBy(desc(historicalHires.academicYear)),
      db.select().from(interviewExperiences).orderBy(desc(interviewExperiences.graduationYear)),
      db.select().from(drives),
      db
        .select({
          app: applications,
          driveCompanyName: drives.companyName,
        })
        .from(applications)
        .innerJoin(drives, eq(applications.driveId, drives.id))
        .where(isNull(applications.deletedAt)),
      db.select().from(offers),
    ]);

    const companyMap = new Map(companyRows.map((c) => [c.id, c]));
    const companyByNameLower = new Map(companyRows.map((c) => [c.name.toLowerCase(), c]));

    const yearMap = new Map<
      number,
      {
        totalHires: number;
        publishedCtcHires: number;
        weightedCtcSum: number;
        highestCtc: number;
        companyIds: Set<number>;
        drivesCount: number;
      }
    >();
    const compAgg = new Map<
      number,
      {
        totalHires: number;
        publishedCtcHires: number;
        weightedCtcSum: number;
        highestCtc: number;
        minCutoff: number | null;
      }
    >();
    const deptAgg = new Map<
      string,
      { totalHires: number; publishedCtcHires: number; weightedCtcSum: number }
    >();

    for (const h of hireRows) {
      const hasPublishedCtc = h.avgCtcInr > 0;
      const y = yearMap.get(h.academicYear) ?? {
        totalHires: 0,
        publishedCtcHires: 0,
        weightedCtcSum: 0,
        highestCtc: 0,
        companyIds: new Set<number>(),
        drivesCount: 0,
      };
      y.totalHires += h.hiresCount;
      y.drivesCount += 1;
      if (hasPublishedCtc) {
        y.publishedCtcHires += h.hiresCount;
        y.weightedCtcSum += h.avgCtcInr * h.hiresCount;
      }
      if (h.highestCtcInr > 0) {
        y.highestCtc = Math.max(y.highestCtc, h.highestCtcInr);
      }
      y.companyIds.add(h.companyId);
      yearMap.set(h.academicYear, y);

      const cutoffNum = Number(h.minCgpaCutoff);
      const c = compAgg.get(h.companyId) ?? {
        totalHires: 0,
        publishedCtcHires: 0,
        weightedCtcSum: 0,
        highestCtc: 0,
        minCutoff: cutoffNum > 0 ? cutoffNum : null,
      };
      c.totalHires += h.hiresCount;
      if (hasPublishedCtc) {
        c.publishedCtcHires += h.hiresCount;
        c.weightedCtcSum += h.avgCtcInr * h.hiresCount;
      }
      if (h.highestCtcInr > 0) {
        c.highestCtc = Math.max(c.highestCtc, h.highestCtcInr);
      }
      if (cutoffNum > 0) {
        c.minCutoff = c.minCutoff === null ? cutoffNum : Math.min(c.minCutoff, cutoffNum);
      }
      compAgg.set(h.companyId, c);

      const d = deptAgg.get(h.department) ?? {
        totalHires: 0,
        publishedCtcHires: 0,
        weightedCtcSum: 0,
      };
      d.totalHires += h.hiresCount;
      if (hasPublishedCtc) {
        d.publishedCtcHires += h.hiresCount;
        d.weightedCtcSum += h.avgCtcInr * h.hiresCount;
      }
      deptAgg.set(h.department, d);
    }

    const yearlyTrends = Array.from(yearMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([academicYear, stat]) => ({
        academicYear,
        totalHires: stat.totalHires,
        avgCtcInr:
          stat.publishedCtcHires > 0
            ? Math.round(stat.weightedCtcSum / stat.publishedCtcHires)
            : 0,
        highestCtcInr: stat.highestCtc,
        companiesVisited: stat.companyIds.size,
        drivesCount: stat.drivesCount,
      }));

    const companyRankings = Array.from(compAgg.entries())
      .map(([companyId, stat]) => {
        const comp = companyMap.get(companyId);
        return {
          companyId,
          companyName: comp?.name ?? 'Partner Employer',
          industry: comp?.industry ?? 'UNPUBLISHED',
          tier: comp?.tier ?? 'UNPUBLISHED',
          totalHires: stat.totalHires,
          avgCtcInr:
            stat.publishedCtcHires > 0
              ? Math.round(stat.weightedCtcSum / stat.publishedCtcHires)
              : 0,
          highestCtcInr: stat.highestCtc,
          minCgpaCutoff: stat.minCutoff ?? 0,
        };
      })
      .sort((a, b) => b.totalHires - a.totalHires || b.avgCtcInr - a.avgCtcInr);

    const departmentOutcomes = Array.from(deptAgg.entries())
      .map(([department, stat]) => ({
        department,
        totalHires: stat.totalHires,
        avgCtcInr:
          stat.publishedCtcHires > 0
            ? Math.round(stat.weightedCtcSum / stat.publishedCtcHires)
            : 0,
      }))
      .sort((a, b) => b.totalHires - a.totalHires);

    const funnelMap = new Map<
      string,
      {
        companyId: number | null;
        companyName: string;
        industry: string;
        tier: string;
        roleTitles: Set<string>;
        drivesCount: number;
        applicants: number;
        underReview: number;
        shortlisted: number;
        interviewing: number;
        offersExtended: number;
        offersAccepted: number;
        rejected: number;
        totalOfferPkg: number;
        offerCountForAvg: number;
      }
    >();

    const ensureFunnelEntry = (companyName: string) => {
      const key = companyName.toLowerCase();
      const existing = funnelMap.get(key);
      if (existing) return existing;
      const comp = companyByNameLower.get(key);
      const entry = {
        companyId: comp?.id ?? null,
        companyName: comp?.name ?? companyName,
        industry: comp?.industry ?? 'UNPUBLISHED',
        tier: comp?.tier ?? 'UNPUBLISHED',
        roleTitles: new Set<string>(),
        drivesCount: 0,
        applicants: 0,
        underReview: 0,
        shortlisted: 0,
        interviewing: 0,
        offersExtended: 0,
        offersAccepted: 0,
        rejected: 0,
        totalOfferPkg: 0,
        offerCountForAvg: 0,
      };
      funnelMap.set(key, entry);
      return entry;
    };

    for (const d of driveRows) {
      const entry = ensureFunnelEntry(d.companyName);
      entry.drivesCount += 1;
      if (d.roleTitle && d.roleTitle !== 'UNPUBLISHED') {
        entry.roleTitles.add(d.roleTitle);
      }
    }

    for (const row of appRows) {
      if (row.app.status === 'withdrawn') continue;
      const entry = ensureFunnelEntry(row.driveCompanyName);
      entry.applicants += 1;
      if (row.app.status === 'submitted' || row.app.status === 'under_review') {
        entry.underReview += 1;
      } else if (row.app.status === 'shortlisted') {
        entry.shortlisted += 1;
      } else if (row.app.status === 'interviewing') {
        entry.interviewing += 1;
      } else if (row.app.status === 'rejected') {
        entry.rejected += 1;
      }
    }

    for (const offer of offerRows) {
      const entry = ensureFunnelEntry(offer.companyName);
      entry.offersExtended += 1;
      const isInternship = /type=internship/i.test(offer.letterReference ?? '');
      if (offer.packageAmount > 0 && !isInternship) {
        entry.totalOfferPkg += offer.packageAmount;
        entry.offerCountForAvg += 1;
      }
      if (offer.status === 'accepted') {
        entry.offersAccepted += 1;
      }
    }

    const companySelectionFunnel: CompanyFunnelMetric[] = Array.from(funnelMap.values())
      .map((entry) => ({
        companyId: entry.companyId,
        companyName: entry.companyName,
        industry: entry.industry,
        tier: entry.tier,
        roleTitles: Array.from(entry.roleTitles),
        drivesCount: entry.drivesCount,
        applicants: entry.applicants,
        underReview: entry.underReview,
        shortlisted: entry.shortlisted,
        interviewing: entry.interviewing,
        offersExtended: entry.offersExtended,
        offersAccepted: entry.offersAccepted,
        rejected: entry.rejected,
        conversionRatePercent:
          entry.applicants > 0 ? Math.round((entry.offersExtended / entry.applicants) * 100) : 0,
        avgOfferedCtcInr:
          entry.offerCountForAvg > 0
            ? Math.round(entry.totalOfferPkg / entry.offerCountForAvg)
            : 0,
      }))
      .sort((a, b) => b.applicants - a.applicants || b.offersAccepted - a.offersAccepted);

    const mappedExperiences: InterviewExperienceRecord[] = experienceRows.map((e) => ({
      id: e.id,
      companyId: e.companyId,
      companyName: companyMap.get(e.companyId)?.name ?? 'Partner Employer',
      alumniName: e.alumniName,
      graduationYear: e.graduationYear,
      roleTitle: e.roleTitle,
      difficulty: e.difficulty,
      outcome: e.outcome,
      roundsSummary: e.roundsSummary,
      questionsAsked: e.questionsAsked,
      prepTips: e.prepTips,
      isSyntheticEstimate: e.isSyntheticEstimate ?? false,
      createdAt: e.createdAt.toISOString(),
    }));

    const unpublishedPackageDrivesCount = dataset.drives.filter(
      (d) =>
        d.package_lpa === null &&
        d.roles.every((r) => r.package_lpa === null),
    ).length;

    return {
      yearlyTrends,
      companyRankings,
      departmentOutcomes,
      companySelectionFunnel,
      interviewExperiences: mappedExperiences,
      companies: companyRows.map(toCompanyProfile),
      nirfBenchmarks: dataset.nirf_ug4_academic_year.map((n) => ({
        ay: n.ay,
        placed: n.placed,
        graduated: n.graduated ?? null,
        medianLpa: n.median_lpa,
      })),
      knownConflicts: dataset.known_conflicts,
      notPublished: dataset.not_published,
      institutionInfo: {
        name: dataset.institution.name,
        formerName: dataset.institution.former_name,
        established: dataset.institution.established,
        address: dataset.institution.address,
        website: dataset.institution.website,
        trainingVikas: dataset.institution.training.VIKAS,
        projectLadder: dataset.institution.training.project_ladder,
      },
      unpublishedPackageDrivesCount,
    };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getPastAnalyticsSummary');
    throw new InternalServerError('Unable to compute past placement analytics', { cause: err });
  }
    },
    30_000,
  );
}

export async function createInterviewExperienceRecord(
  input: CreateInterviewExperienceInput,
): Promise<InterviewExperienceRecord> {
  try {
    const companyRows = await db
      .select()
      .from(companies)
      .where(eq(companies.id, input.companyId))
      .limit(1);
    const company = companyRows[0];
    if (!company) {
      throw new NotFoundError('Referenced partner company not found');
    }

    const inserted = await db
      .insert(interviewExperiences)
      .values({
        companyId: input.companyId,
        alumniName: input.alumniName,
        graduationYear: input.graduationYear,
        roleTitle: input.roleTitle,
        difficulty: input.difficulty,
        outcome: input.outcome,
        roundsSummary: input.roundsSummary,
        questionsAsked: input.questionsAsked,
        prepTips: input.prepTips,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Failed to save interview experience');
    }

    return {
      id: row.id,
      companyId: row.companyId,
      companyName: company.name,
      alumniName: row.alumniName,
      graduationYear: row.graduationYear,
      roleTitle: row.roleTitle,
      difficulty: row.difficulty,
      outcome: row.outcome,
      roundsSummary: row.roundsSummary,
      questionsAsked: row.questionsAsked,
      prepTips: row.prepTips,
      isSyntheticEstimate: row.isSyntheticEstimate ?? false,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err }, 'Database query failed in createInterviewExperienceRecord');
    throw new InternalServerError('Unable to publish alumni interview experience', { cause: err });
  }
}

export async function listApplications(
  query: ApplicationListQuery,
  restrictStudentId?: number,
  restrictCompanyName?: string,
): Promise<PaginatedResponse<ApplicationRecord>> {
  try {
    const conditions = [isNull(applications.deletedAt)];
    if (restrictStudentId !== undefined) {
      conditions.push(eq(applications.studentId, restrictStudentId));
    }
    if (restrictCompanyName !== undefined) {
      conditions.push(ilike(drives.companyName, restrictCompanyName));
    }
    if (query.status) {
      conditions.push(eq(applications.status, query.status));
    }
    if (query.department && query.department !== 'all') {
      conditions.push(eq(students.department, query.department));
    }
    if (query.driveId !== undefined) {
      conditions.push(eq(applications.driveId, query.driveId));
    }
    if (query.search && query.search.trim().length > 0) {
      const pattern = `%${query.search.trim()}%`;
      const searchCond = or(
        ilike(users.fullName, pattern),
        ilike(drives.companyName, pattern),
        ilike(drives.roleTitle, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = and(...conditions);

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
      .where(whereClause)
      .orderBy(desc(applications.appliedAt));

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const offset = (query.page - 1) * query.pageSize;
    const sliced = rows.slice(offset, offset + query.pageSize);

    const items: ApplicationRecord[] = sliced.map((row) => ({
      id: row.app.id,
      studentId: row.student.id,
      studentName: row.user.fullName,
      studentEmail: row.user.email,
      studentDepartment: row.student.department,
      studentCgpa: Number(row.student.cgpa),
      driveId: row.drive.id,
      companyName: row.drive.companyName,
      roleTitle: row.drive.roleTitle,
      location: row.drive.location,
      status: row.app.status,
      coverNote: row.app.coverNote,
      resumeSnapshot: row.app.resumeSnapshot,
      staffNotes: row.app.staffNotes,
      eligibilitySnapshot: row.app.eligibilitySnapshot ?? null,
      appliedAt: row.app.appliedAt.toISOString(),
      updatedAt: row.app.updatedAt.toISOString(),
    }));

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages,
    };
  } catch (err: unknown) {
    logger.error({ err, query }, 'Database query failed in listApplications');
    throw new InternalServerError('Unable to fetch applications', { cause: err });
  }
}

export async function getApplicationById(applicationId: number): Promise<ApplicationRecord | null> {
  try {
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
      .where(and(eq(applications.id, applicationId), isNull(applications.deletedAt)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.app.id,
      studentId: row.student.id,
      studentName: row.user.fullName,
      studentEmail: row.user.email,
      studentDepartment: row.student.department,
      studentCgpa: Number(row.student.cgpa),
      driveId: row.drive.id,
      companyName: row.drive.companyName,
      roleTitle: row.drive.roleTitle,
      location: row.drive.location,
      status: row.app.status,
      coverNote: row.app.coverNote,
      resumeSnapshot: row.app.resumeSnapshot,
      staffNotes: row.app.staffNotes,
      eligibilitySnapshot: row.app.eligibilitySnapshot ?? null,
      appliedAt: row.app.appliedAt.toISOString(),
      updatedAt: row.app.updatedAt.toISOString(),
    };
  } catch (err: unknown) {
    logger.error({ err, applicationId }, 'Database query failed in getApplicationById');
    throw new InternalServerError('Unable to load application details', { cause: err });
  }
}

export async function findActiveApplicationForStudentDrive(
  studentId: number,
  driveId: number,
): Promise<number | null> {
  try {
    const rows = await db
      .select({ id: applications.id })
      .from(applications)
      .where(
        and(
          eq(applications.studentId, studentId),
          eq(applications.driveId, driveId),
          isNull(applications.deletedAt),
        ),
      )
      .limit(1);
    return rows[0]?.id ?? null;
  } catch (err: unknown) {
    logger.error({ err, studentId, driveId }, 'Database query failed checking duplicate application');
    throw new InternalServerError('Unable to verify application uniqueness', { cause: err });
  }
}

export async function insertApplication(
  studentId: number,
  input: CreateApplicationInput,
  resumeFallback: string | null,
  eligibilitySnapshot?: ApplicationEligibilitySnapshot | null,
): Promise<ApplicationRecord> {
  try {
    const inserted = await db
      .insert(applications)
      .values({
        studentId,
        driveId: input.driveId,
        status: 'submitted',
        coverNote: input.coverNote,
        resumeSnapshot: input.resumeSnapshot ?? resumeFallback,
        eligibilitySnapshot: eligibilitySnapshot ?? null,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Application insert returned empty result');
    }
    const hydrated = await getApplicationById(row.id);
    if (!hydrated) {
      throw new InternalServerError('Newly created application could not be loaded');
    }
    return hydrated;
  } catch (err: unknown) {
    if (err instanceof InternalServerError) {
      throw err;
    }
    logger.error({ err, studentId, driveId: input.driveId }, 'Database query failed in insertApplication');
    throw new InternalServerError('Unable to submit application', { cause: err });
  }
}

export async function updateApplicationStatusRecord(
  applicationId: number,
  status: ApplicationStatus,
  staffNotes?: string,
): Promise<ApplicationRecord> {
  try {
    const updatePayload: Partial<typeof applications.$inferInsert> = {
      status,
      updatedAt: new Date(),
    };
    if (staffNotes !== undefined) {
      updatePayload.staffNotes = staffNotes;
    }

    await db
      .update(applications)
      .set(updatePayload)
      .where(and(eq(applications.id, applicationId), isNull(applications.deletedAt)));

    const hydrated = await getApplicationById(applicationId);
    if (!hydrated) {
      throw new NotFoundError('Application not found');
    }
    return hydrated;
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, applicationId }, 'Database query failed in updateApplicationStatusRecord');
    throw new InternalServerError('Unable to update application status', { cause: err });
  }
}

export async function softDeleteApplicationRecord(applicationId: number): Promise<void> {
  try {
    await db
      .update(applications)
      .set({
        status: 'withdrawn',
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(applications.id, applicationId));
  } catch (err: unknown) {
    logger.error({ err, applicationId }, 'Database query failed in softDeleteApplicationRecord');
    throw new InternalServerError('Unable to withdraw application', { cause: err });
  }
}

export async function listOffers(
  restrictStudentId?: number,
  restrictCompanyName?: string,
  options?: { minGraduationYear?: number },
): Promise<OfferRecord[]> {
  try {
    const conditions = [];
    if (restrictStudentId !== undefined) {
      conditions.push(eq(offers.studentId, restrictStudentId));
    }
    if (restrictCompanyName !== undefined) {
      conditions.push(ilike(offers.companyName, restrictCompanyName));
    }
    if (options?.minGraduationYear !== undefined) {
      conditions.push(gte(students.graduationYear, options.minGraduationYear));
    }

    const [policy, rows, companyRows] = await Promise.all([
      getActivePlacementPolicy(),
      db
        .select({
          offer: offers,
          student: students,
          user: users,
          driveCtcBreakdown: drives.ctcBreakdown,
        })
        .from(offers)
        .innerJoin(students, eq(offers.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .innerJoin(applications, eq(offers.applicationId, applications.id))
        .innerJoin(drives, eq(applications.driveId, drives.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(offers.issuedAt)),
      db.select().from(companies),
    ]);

    const companyByName = new Map(companyRows.map((c) => [c.name.toLowerCase(), c]));
    const studentIdsForPolicy = Array.from(
      new Set(
        rows
          .filter((r) => restrictStudentId !== undefined || r.offer.status === 'pending')
          .map((r) => r.offer.studentId),
      ),
    );
    const policyMap =
      studentIdsForPolicy.length > 0
        ? await getStudentPolicyContextMap(policy, studentIdsForPolicy)
        : new Map();

    return rows.map((row) => {
      const bundle = policyMap.get(row.offer.studentId);
      const isInternship =
        row.offer.packageAmount <= 0 || /type=internship/i.test(row.offer.letterReference ?? '');
      const upgradeDelta =
        bundle && !isInternship
          ? computeOfferUpgradeDelta({
              policy,
              offerId: row.offer.id,
              offerPackageAmount: row.offer.packageAmount,
              acceptedOffer: bundle.acceptedOffer,
              hasUpgradeBypassWaiver: bundle.snapshot.hasUpgradeBypassWaiver,
            })
          : null;
      const comp = companyByName.get(row.offer.companyName.toLowerCase());

      return {
        id: row.offer.id,
        applicationId: row.offer.applicationId,
        studentId: row.offer.studentId,
        studentName: row.user.fullName,
        studentDepartment: row.student.department,
        studentRollNumber: row.student.rollNumber,
        studentEmail: row.user.email,
        companyName: row.offer.companyName,
        companyHeadquarters: comp?.headquarters ?? row.offer.location,
        companyWebsite: comp?.website ?? null,
        roleTitle: row.offer.roleTitle,
        packageAmount: row.offer.packageAmount,
        currency: row.offer.currency,
        joiningDate: row.offer.joiningDate.toISOString(),
        location: row.offer.location,
        status: row.offer.status,
        issuedAt: row.offer.issuedAt.toISOString(),
        expiresAt: row.offer.expiresAt ? row.offer.expiresAt.toISOString() : null,
        extensionCount: row.offer.extensionCount ?? 0,
        lastExtensionReason: row.offer.lastExtensionReason ?? null,
        respondedAt: row.offer.respondedAt ? row.offer.respondedAt.toISOString() : null,
        letterReference:
          row.offer.letterReference ??
          `PLACIFY/2027/OFFER-${String(row.offer.id).padStart(4, '0')}`,
        ctcBreakdownSnapshot: row.offer.ctcBreakdownSnapshot ?? row.driveCtcBreakdown ?? null,
        compensationTier: classifyCompensationTier(row.offer.packageAmount, policy),
        upgradeDelta,
      };
    });
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listOffers');
    throw new InternalServerError('Unable to fetch offers', { cause: err });
  }
}

export async function getOfferById(offerId: number): Promise<OfferRecord | null> {
  try {
    const [policy, rows] = await Promise.all([
      getActivePlacementPolicy(),
      db
        .select({
          offer: offers,
          student: students,
          user: users,
          driveCtcBreakdown: drives.ctcBreakdown,
        })
        .from(offers)
        .innerJoin(students, eq(offers.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .innerJoin(applications, eq(offers.applicationId, applications.id))
        .innerJoin(drives, eq(applications.driveId, drives.id))
        .where(eq(offers.id, offerId))
        .limit(1),
    ]);

    const row = rows[0];
    if (!row) {
      return null;
    }

    const [policyMap, compRows] = await Promise.all([
      getStudentPolicyContextMap(policy, [row.offer.studentId]),
      db.select().from(companies).where(ilike(companies.name, row.offer.companyName)).limit(1),
    ]);
    const comp = compRows[0];
    const bundle = policyMap.get(row.offer.studentId);
    const isInternship =
      row.offer.packageAmount <= 0 || /type=internship/i.test(row.offer.letterReference ?? '');
    const upgradeDelta =
      bundle && !isInternship
        ? computeOfferUpgradeDelta({
            policy,
            offerId: row.offer.id,
            offerPackageAmount: row.offer.packageAmount,
            acceptedOffer: bundle.acceptedOffer,
            hasUpgradeBypassWaiver: bundle.snapshot.hasUpgradeBypassWaiver,
          })
        : null;

    return {
      id: row.offer.id,
      applicationId: row.offer.applicationId,
      studentId: row.offer.studentId,
      studentName: row.user.fullName,
      studentDepartment: row.student.department,
      studentRollNumber: row.student.rollNumber,
      studentEmail: row.user.email,
      companyName: row.offer.companyName,
      companyHeadquarters: comp?.headquarters ?? row.offer.location,
      companyWebsite: comp?.website ?? null,
      roleTitle: row.offer.roleTitle,
      packageAmount: row.offer.packageAmount,
      currency: row.offer.currency,
      joiningDate: row.offer.joiningDate.toISOString(),
      location: row.offer.location,
      status: row.offer.status,
      issuedAt: row.offer.issuedAt.toISOString(),
      expiresAt: row.offer.expiresAt ? row.offer.expiresAt.toISOString() : null,
      extensionCount: row.offer.extensionCount ?? 0,
      lastExtensionReason: row.offer.lastExtensionReason ?? null,
      respondedAt: row.offer.respondedAt ? row.offer.respondedAt.toISOString() : null,
      letterReference:
        row.offer.letterReference ??
        `PLACIFY/2027/OFFER-${String(row.offer.id).padStart(4, '0')}`,
      ctcBreakdownSnapshot: row.offer.ctcBreakdownSnapshot ?? row.driveCtcBreakdown ?? null,
      compensationTier: classifyCompensationTier(row.offer.packageAmount, policy),
      upgradeDelta,
    };
  } catch (err: unknown) {
    logger.error({ err, offerId }, 'Database query failed in getOfferById');
    throw new InternalServerError('Unable to fetch offer details', { cause: err });
  }
}

export async function insertOffer(
  app: ApplicationRecord,
  input: CreateOfferInput,
): Promise<OfferRecord> {
  try {
    const [driveRows, platformSettings] = await Promise.all([
      db
        .select({
          ctcBreakdown: drives.ctcBreakdown,
          description: drives.description,
        })
        .from(drives)
        .where(eq(drives.id, app.driveId))
        .limit(1),
      getPlatformSettingsRecord(),
    ]);

    const driveInfo = driveRows[0];
    const isInternshipDrive =
      /type=internship/i.test(`${driveInfo?.description ?? ''}\n${driveInfo?.ctcBreakdown?.notes ?? ''}`) ||
      input.packageAmount <= 0;

    const validityDays = platformSettings.offerValidityDays ?? 7;
    const expiresAt = new Date(Date.now() + validityDays * 86_400_000);

    const inserted = await db
      .insert(offers)
      .values({
        applicationId: app.id,
        studentId: app.studentId,
        companyName: app.companyName,
        roleTitle: app.roleTitle,
        packageAmount: input.packageAmount,
        currency: input.currency,
        joiningDate: new Date(input.joiningDate),
        location: input.location,
        status: 'pending',
        expiresAt,
        extensionCount: 0,
        ctcBreakdownSnapshot: driveInfo?.ctcBreakdown ?? null,
      })
      .returning();

    const created = inserted[0];
    if (!created) {
      throw new InternalServerError('Offer creation returned empty result');
    }

    const letterReference = `PLACIFY/2027/OFFER-${String(created.id).padStart(4, '0')}${
      isInternshipDrive ? ' | type=internship' : ''
    }`;
    await db
      .update(offers)
      .set({ letterReference })
      .where(eq(offers.id, created.id));

    await db
      .update(applications)
      .set({ status: 'offer_extended', updatedAt: new Date() })
      .where(eq(applications.id, app.id));

    const hydrated = await getOfferById(created.id);
    if (!hydrated) {
      throw new InternalServerError('Created offer could not be loaded');
    }
    return hydrated;
  } catch (err: unknown) {
    if (err instanceof InternalServerError) {
      throw err;
    }
    logger.error({ err, applicationId: app.id }, 'Database query failed in insertOffer');
    throw new InternalServerError('Unable to issue offer', { cause: err });
  }
}

export async function extendOfferValidityRecord(
  offerId: number,
  extendDays: number,
  reason: string,
): Promise<OfferRecord> {
  try {
    const existingRows = await db
      .select()
      .from(offers)
      .where(eq(offers.id, offerId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Offer not found');
    }
    if (existing.status !== 'pending' && existing.status !== 'expired') {
      throw new BadRequestError('Only pending or expired offers can have their validity extended');
    }

    const baseTimeMs = Math.max(
      Date.now(),
      existing.expiresAt ? existing.expiresAt.getTime() : Date.now(),
    );
    const nextExpiresAt = new Date(baseTimeMs + extendDays * 86_400_000);

    await db
      .update(offers)
      .set({
        status: 'pending',
        expiresAt: nextExpiresAt,
        extensionCount: (existing.extensionCount ?? 0) + 1,
        lastExtensionReason: reason.trim(),
      })
      .where(eq(offers.id, offerId));

    const hydrated = await getOfferById(offerId);
    if (!hydrated) {
      throw new NotFoundError('Offer not found');
    }
    return hydrated;
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof BadRequestError) {
      throw err;
    }
    logger.error({ err, offerId }, 'Database query failed in extendOfferValidityRecord');
    throw new InternalServerError('Unable to extend offer validity', { cause: err });
  }
}

export async function updateOfferStatusRecord(
  offerId: number,
  status: OfferStatus,
): Promise<OfferRecord> {
  try {
    const updatedRows = await db
      .update(offers)
      .set({
        status,
        respondedAt: new Date(),
      })
      .where(eq(offers.id, offerId))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      throw new NotFoundError('Offer not found');
    }

    if (status === 'accepted') {
      await db
        .update(applications)
        .set({ status: 'accepted', updatedAt: new Date() })
        .where(eq(applications.id, updated.applicationId));
    } else if (status === 'declined') {
      await db
        .update(applications)
        .set({ status: 'withdrawn', updatedAt: new Date() })
        .where(eq(applications.id, updated.applicationId));
    }

    const hydrated = await getOfferById(offerId);
    if (!hydrated) {
      throw new NotFoundError('Offer not found');
    }
    return hydrated;
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, offerId }, 'Database query failed in updateOfferStatusRecord');
    throw new InternalServerError('Unable to update offer status', { cause: err });
  }
}

export async function listNotificationsForUser(userId: number): Promise<NotificationRecord[]> {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt));

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      category: row.category,
      title: row.title,
      message: row.message,
      actionUrl: row.actionUrl,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (err: unknown) {
    logger.error({ err, userId }, 'Database query failed in listNotificationsForUser');
    throw new InternalServerError('Unable to fetch notifications', { cause: err });
  }
}

export async function createNotificationRecord(params: {
  userId: number;
  category: NotificationCategory;
  title: string;
  message: string;
  actionUrl?: string | null;
}): Promise<void> {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
      actionUrl: params.actionUrl ?? null,
    });
  } catch (err: unknown) {
    logger.error({ err, userId: params.userId }, 'Failed to persist notification');
  }
}

export async function markNotificationReadRecord(
  userId: number,
  notificationId: number,
): Promise<NotificationRecord> {
  try {
    const updated = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Notification not found');
    }

    return {
      id: row.id,
      userId: row.userId,
      category: row.category,
      title: row.title,
      message: row.message,
      actionUrl: row.actionUrl,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, notificationId }, 'Database query failed in markNotificationReadRecord');
    throw new InternalServerError('Unable to update notification', { cause: err });
  }
}

export async function markAllNotificationsReadRecord(userId: number): Promise<number> {
  try {
    const updated = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return updated.length;
  } catch (err: unknown) {
    logger.error({ err, userId }, 'Database query failed in markAllNotificationsReadRecord');
    throw new InternalServerError('Unable to mark notifications as read', { cause: err });
  }
}

export async function getPrivacyConsentRecord(userId: number): Promise<PrivacyConsent> {
  try {
    const rows = await db
      .select()
      .from(privacyConsents)
      .where(eq(privacyConsents.userId, userId))
      .limit(1);

    const row = rows[0];
    if (row) {
      return {
        analyticsOptIn: row.analyticsOptIn,
        employerSharingOptIn: row.employerSharingOptIn,
        communicationsOptIn: row.communicationsOptIn,
        aiProcessingOptIn: row.aiProcessingOptIn ?? false,
        policyVersion: row.policyVersion,
        updatedAt: row.updatedAt.toISOString(),
      };
    }

    const inserted = await db
      .insert(privacyConsents)
      .values({
        userId,
        analyticsOptIn: false,
        employerSharingOptIn: false,
        communicationsOptIn: false,
        aiProcessingOptIn: false,
        policyVersion: '2027.1',
      })
      .returning();

    const created = inserted[0];
    if (!created) {
      throw new InternalServerError('Unable to initialize privacy consent');
    }

    return {
      analyticsOptIn: created.analyticsOptIn,
      employerSharingOptIn: created.employerSharingOptIn,
      communicationsOptIn: created.communicationsOptIn,
      aiProcessingOptIn: created.aiProcessingOptIn ?? false,
      policyVersion: created.policyVersion,
      updatedAt: created.updatedAt.toISOString(),
    };
  } catch (err: unknown) {
    if (err instanceof InternalServerError) {
      throw err;
    }
    logger.error({ err, userId }, 'Database query failed in getPrivacyConsentRecord');
    throw new InternalServerError('Unable to load privacy consent preferences', { cause: err });
  }
}

export async function upsertPrivacyConsentRecord(
  userId: number,
  input: UpdatePrivacyConsentInput,
): Promise<PrivacyConsent> {
  try {
    let resolvedAiOptIn = input.aiProcessingOptIn;
    if (resolvedAiOptIn === undefined) {
      const existing = await db
        .select({ aiProcessingOptIn: privacyConsents.aiProcessingOptIn })
        .from(privacyConsents)
        .where(eq(privacyConsents.userId, userId))
        .limit(1);
      resolvedAiOptIn = existing[0]?.aiProcessingOptIn ?? false;
    }

    const rows = await db
      .insert(privacyConsents)
      .values({
        userId,
        analyticsOptIn: input.analyticsOptIn,
        employerSharingOptIn: input.employerSharingOptIn,
        communicationsOptIn: input.communicationsOptIn,
        aiProcessingOptIn: resolvedAiOptIn,
        policyVersion: '2027.1',
      })
      .onConflictDoUpdate({
        target: privacyConsents.userId,
        set: {
          analyticsOptIn: input.analyticsOptIn,
          employerSharingOptIn: input.employerSharingOptIn,
          communicationsOptIn: input.communicationsOptIn,
          aiProcessingOptIn: resolvedAiOptIn,
          policyVersion: '2027.1',
          updatedAt: new Date(),
        },
      })
      .returning();

    const row = rows[0];
    if (!row) {
      throw new InternalServerError('Failed to save privacy preferences');
    }

    return {
      analyticsOptIn: row.analyticsOptIn,
      employerSharingOptIn: row.employerSharingOptIn,
      communicationsOptIn: row.communicationsOptIn,
      aiProcessingOptIn: row.aiProcessingOptIn ?? false,
      policyVersion: row.policyVersion,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (err: unknown) {
    logger.error({ err, userId }, 'Database query failed in upsertPrivacyConsentRecord');
    throw new InternalServerError('Unable to save privacy preferences', { cause: err });
  }
}

export async function createDeletionRequestRecord(
  userId: number,
  input: CreateDeletionRequestInput,
): Promise<DeletionRequestRecord> {
  try {
    const inserted = await db
      .insert(deletionRequests)
      .values({
        userId,
        reason: input.reason,
        status: 'pending',
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Unable to record deletion request');
    }

    const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const email = userRows[0]?.email ?? 'unknown@placify.edu.in';

    return {
      id: row.id,
      userId: row.userId,
      userEmail: email,
      reason: row.reason,
      status: row.status,
      requestedAt: row.requestedAt.toISOString(),
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    };
  } catch (err: unknown) {
    logger.error({ err, userId }, 'Database query failed in createDeletionRequestRecord');
    throw new InternalServerError('Unable to create deletion request', { cause: err });
  }
}

export async function listDeletionRequests(restrictUserId?: number): Promise<DeletionRequestRecord[]> {
  try {
    const rows = await db
      .select({
        req: deletionRequests,
        user: users,
      })
      .from(deletionRequests)
      .innerJoin(users, eq(deletionRequests.userId, users.id))
      .where(restrictUserId !== undefined ? eq(deletionRequests.userId, restrictUserId) : undefined)
      .orderBy(desc(deletionRequests.requestedAt));

    return rows.map((row) => ({
      id: row.req.id,
      userId: row.req.userId,
      userEmail: row.user.email,
      reason: row.req.reason,
      status: row.req.status,
      requestedAt: row.req.requestedAt.toISOString(),
      resolvedAt: row.req.resolvedAt ? row.req.resolvedAt.toISOString() : null,
    }));
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listDeletionRequests');
    throw new InternalServerError('Unable to load deletion requests', { cause: err });
  }
}

export async function updateDeletionRequestStatusRecord(
  requestId: number,
  status: DeletionRequestStatus,
): Promise<DeletionRequestRecord> {
  try {
    const now = new Date();
    const updatedRows = await db
      .update(deletionRequests)
      .set({
        status,
        resolvedAt: status === 'completed' || status === 'cancelled' ? now : null,
      })
      .where(eq(deletionRequests.id, requestId))
      .returning();

    const row = updatedRows[0];
    if (!row) {
      throw new NotFoundError('Deletion request not found');
    }

    if (status === 'completed') {
      const studentRows = await db
        .select({ id: students.id, rollNumber: students.rollNumber })
        .from(students)
        .where(eq(students.userId, row.userId))
        .limit(1);
      const st = studentRows[0];
      if (st) {
        await db.delete(verificationDiscrepancies).where(eq(verificationDiscrepancies.studentId, st.id));
        await db.delete(collegeLedgerRecords).where(eq(collegeLedgerRecords.studentId, st.id));
        await db.delete(studentDocuments).where(eq(studentDocuments.studentId, st.id));
        await db.delete(studentProjects).where(eq(studentProjects.studentId, st.id));
        await db.delete(studentAchievements).where(eq(studentAchievements.studentId, st.id));
        await db.delete(roadmaps).where(eq(roadmaps.studentId, st.id));
        await db.delete(feedbackAppeals).where(eq(feedbackAppeals.studentId, st.id));
        await db.delete(guidanceSessions).where(eq(guidanceSessions.studentId, st.id));
        await db.delete(candidateShortlists).where(eq(candidateShortlists.studentId, st.id));
        await db.delete(candidateInvites).where(eq(candidateInvites.studentId, st.id));
        await db
          .update(students)
          .set({
            phone: null,
            bio: null,
            skills: [],
            resumeUrl: null,
            transcriptUrl: null,
            openDiscrepancyCount: 0,
            updatedAt: now,
          })
          .where(eq(students.id, st.id));
      }

      await db.delete(guidanceSessions).where(eq(guidanceSessions.ownerUserId, row.userId));
      await db.delete(candidateShortlists).where(eq(candidateShortlists.recruiterUserId, row.userId));
      await db.delete(candidateInvites).where(eq(candidateInvites.recruiterUserId, row.userId));
      await db.delete(notifications).where(eq(notifications.userId, row.userId));
      await db.delete(driveBookmarks).where(eq(driveBookmarks.userId, row.userId));
      await db
        .update(auditLogs)
        .set({
          actorName: 'Deleted User',
          actorEmail: 'deleted@anonymized.local',
        })
        .where(eq(auditLogs.actorUserId, row.userId));

      await db
        .update(users)
        .set({
          email: `deleted-user-${row.userId}@anonymized.local`,
          fullName: 'Deleted User',
          passwordHash: null,
          avatarUrl: null,
          assignedDepartment: null,
          staffTitle: null,
          accountStatus: 'suspended',
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, row.userId));
      serverCache.invalidatePrefix(CACHE_KEYS.USER_UID_PREFIX);
    }

    const userRows = await db.select().from(users).where(eq(users.id, row.userId)).limit(1);
    const email = userRows[0]?.email ?? 'deleted@anonymized.local';

    return {
      id: row.id,
      userId: row.userId,
      userEmail: email,
      reason: row.reason,
      status: row.status,
      requestedAt: row.requestedAt.toISOString(),
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) {
      throw err;
    }
    logger.error({ err, requestId }, 'Database query failed in updateDeletionRequestStatusRecord');
    throw new InternalServerError('Unable to update deletion request status', { cause: err });
  }
}

export async function findStudentUserId(studentId: number): Promise<number | null> {
  try {
    const rows = await db
      .select({ userId: students.userId })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);
    return rows[0]?.userId ?? null;
  } catch (err: unknown) {
    logger.error({ err, studentId }, 'Database query failed in findStudentUserId');
    return null;
  }
}

function buildStudentCampusTrendsSummary(): StudentCampusTrendsSummary {
  const dataset = getGroundTruthSeedDataset();
  const yearAgg = new Map<
    number,
    {
      drivesCount: number;
      totalSelections: number;
      publishedSelections: number;
      weightedLpaSum: number;
      publishedPeakLpa: number | null;
      companies: Set<string>;
      hasUnpublishedPackages: boolean;
    }
  >();

  let totalTrackedOffers = 0;
  let publishedPeakLpa: number | null = null;
  let batch2027OffersSoFar = 0;
  let batch2027DrivesCount = 0;
  const distinctRecruiters = new Set<string>();

  const previousRecruitments: StudentCampusRecruitmentRow[] = dataset.drives.map((d) => {
    totalTrackedOffers += d.count_to_seed;
    distinctRecruiters.add(d.company);
    if (d.batch === 2027) {
      batch2027OffersSoFar += d.count_to_seed;
      batch2027DrivesCount += 1;
    }

    const rolePkgs = d.roles
      .map((r) => r.package_lpa)
      .filter((v): v is number => v !== null && v > 0);
    const driveMaxLpa =
      d.package_lpa !== null && d.package_lpa > 0
        ? d.package_lpa
        : rolePkgs.length > 0
          ? Math.max(...rolePkgs)
          : null;
    const driveAvgLpa =
      d.package_lpa !== null && d.package_lpa > 0
        ? d.package_lpa
        : rolePkgs.length > 0
          ? rolePkgs.reduce((acc, v) => acc + v, 0) / rolePkgs.length
          : null;

    if (driveMaxLpa !== null) {
      publishedPeakLpa =
        publishedPeakLpa === null ? driveMaxLpa : Math.max(publishedPeakLpa, driveMaxLpa);
    }

    const y = yearAgg.get(d.batch) ?? {
      drivesCount: 0,
      totalSelections: 0,
      publishedSelections: 0,
      weightedLpaSum: 0,
      publishedPeakLpa: null,
      companies: new Set<string>(),
      hasUnpublishedPackages: false,
    };
    y.drivesCount += 1;
    y.totalSelections += d.count_to_seed;
    y.companies.add(d.company);
    if (driveAvgLpa !== null) {
      y.publishedSelections += d.count_to_seed;
      y.weightedLpaSum += driveAvgLpa * d.count_to_seed;
    } else {
      y.hasUnpublishedPackages = true;
    }
    if (driveMaxLpa !== null) {
      y.publishedPeakLpa =
        y.publishedPeakLpa === null ? driveMaxLpa : Math.max(y.publishedPeakLpa, driveMaxLpa);
    }
    yearAgg.set(d.batch, y);

    return {
      driveId: d.id,
      batch: d.batch,
      company: d.company,
      type: d.type,
      selectionsCount: d.count_to_seed,
      packageLpa: d.package_lpa,
      stipendInrPerMonth: d.stipend_inr_per_month,
      roles: d.roles.map((r) => ({
        role: r.role,
        packageLpa: r.package_lpa,
        students: r.students,
      })),
      departmentsPublished: d.departments_published,
      deptSource: d.departments_published.length > 0 ? 'public_data' : 'synthetic',
      sources: d.sources,
      status: d.status,
      linkedinPostedRelative: d.linkedin_posted_relative,
      notes: d.notes,
    };
  });

  const yearlyTrends: StudentCampusTrendYear[] = Array.from(yearAgg.entries())
    .sort(([a], [b]) => a - b)
    .map(([academicYear, stat]) => ({
      academicYear,
      drivesCount: stat.drivesCount,
      totalSelections: stat.totalSelections,
      publishedAvgLpa:
        stat.publishedSelections > 0
          ? Number((stat.weightedLpaSum / stat.publishedSelections).toFixed(2))
          : null,
      publishedPeakLpa: stat.publishedPeakLpa,
      companiesVisited: stat.companies.size,
      hasUnpublishedPackages: stat.hasUnpublishedPackages,
    }));

  const nirfBenchmarks = dataset.nirf_ug4_academic_year.map((n) => ({
    ay: n.ay,
    placed: n.placed,
    graduated: n.graduated ?? null,
    medianLpa: n.median_lpa,
  }));

  const latestNirf = nirfBenchmarks[nirfBenchmarks.length - 1];

  return {
    institutionName: dataset.institution.name,
    formerName: dataset.institution.former_name,
    established: dataset.institution.established,
    address: dataset.institution.address,
    website: dataset.institution.website,
    trainingVikas: dataset.institution.training.VIKAS,
    projectLadder: dataset.institution.training.project_ladder,
    branchesBe: dataset.institution.branches_be,
    totalTrackedOffers,
    totalDrivesTracked: dataset.drives.length,
    distinctRecruitersCount: distinctRecruiters.size,
    publishedPeakLpa,
    latestMedianLpa: latestNirf ? latestNirf.medianLpa : null,
    batch2027OffersSoFar,
    batch2027DrivesCount,
    yearlyTrends,
    nirfBenchmarks,
    previousRecruitments: previousRecruitments.sort(
      (a, b) => b.batch - a.batch || b.selectionsCount - a.selectionsCount,
    ),
    knownConflicts: dataset.known_conflicts,
    notPublished: dataset.not_published,
  };
}

export async function getStudentDashboardData(userId: number): Promise<StudentDashboardSummary> {
  const profile = await getStudentProfileByUserId(userId);
  if (!profile) {
    throw new NotFoundError('Student profile not found for active user');
  }

  const [
    policy,
    allMyApps,
    allDrives,
    myOffers,
    myNotifications,
    portfolio,
    myInterviews,
    myInvites,
    userRows,
  ] = await Promise.all([
    getActivePlacementPolicy(),
    listApplications({ page: 1, pageSize: 100 }, profile.id),
    listDrives(userId),
    listOffers(profile.id),
    listNotificationsForUser(userId),
    getStudentPortfolioByStudentId(profile.id),
    listInterviews({ restrictStudentId: profile.id }),
    listCandidateInvites({ studentId: profile.id }),
    db.select().from(users).where(eq(users.id, userId)).limit(1),
  ]);

  const recentAnnouncements = userRows[0]
    ? await listVisibleAnnouncements({
        user: toUserSummary(userRows[0]),
        studentDepartment: profile.department,
      })
    : [];

  const policyMap = await getStudentPolicyContextMap(policy, [profile.id]);
  const policySnapshot =
    policyMap.get(profile.id)?.snapshot ??
    computeStudentPolicySnapshot({
      policy,
      acceptedOffer: null,
      activeApplicationsCount: 0,
      activeWaivers: [],
    });

  const openDrives = allDrives.filter(
    (drive) => drive.status === 'open' || drive.status === 'closing_soon',
  );
  const eligibleDrives = openDrives.filter((drive) =>
    drive.studentEvaluation
      ? drive.studentEvaluation.eligible
      : profile.cgpa >= drive.minCgpa &&
        departmentMatches(profile.department, drive.eligibleDepartments),
  );

  const verifiedProjects = portfolio.projects.filter(
    (p) => p.verificationStatus === 'verified',
  ).length;
  const verifiedAchievements = portfolio.achievements.filter(
    (a) => a.verificationStatus === 'verified',
  ).length;

  const upcomingInterviewList = myInterviews.filter(
    (iv) => iv.status === 'scheduled' || iv.status === 'confirmed' || iv.status === 'reschedule_requested',
  );

  const stageCounts = new Map<string, number>();
  for (const app of allMyApps.items) {
    if (app.status !== 'withdrawn') {
      stageCounts.set(app.status, (stageCounts.get(app.status) ?? 0) + 1);
    }
  }

  return {
    profile,
    profileCompletion: computeProfileCompletion(profile, verifiedProjects, verifiedAchievements),
    metrics: {
      openDrives: openDrives.length,
      eligibleDrives: eligibleDrives.length,
      activeApplications: allMyApps.items.filter((a) => a.status !== 'withdrawn').length,
      upcomingInterviews: upcomingInterviewList.length,
      shortlistedOrInterviewing: allMyApps.items.filter(
        (a) => a.status === 'shortlisted' || a.status === 'interviewing',
      ).length,
      pendingOffers: myOffers.filter((o) => o.status === 'pending').length,
      verifiedProjects,
      verifiedAchievements,
    },
    applicationStageBreakdown: Array.from(stageCounts.entries()).map(([status, count]) => ({
      status,
      count,
    })),
    recentApplications: allMyApps.items.slice(0, 5),
    upcomingDrives: eligibleDrives.slice(0, 6),
    bookmarkedDrives: openDrives.filter((drive) => Boolean(drive.isBookmarked)),
    upcomingInterviewList: upcomingInterviewList.slice(0, 4),
    unreadNotifications: myNotifications.filter((n) => n.readAt === null).length,
    policySnapshot,
    policyConfig: policy,
    pendingInvites: myInvites.filter((inv) => inv.status === 'pending'),
    recentAnnouncements: recentAnnouncements.slice(0, 4),
    campusTrends: buildStudentCampusTrendsSummary(),
  };
}

export async function getStaffDashboardData(
  departmentScope?: string | null,
): Promise<StaffDashboardSummary> {
  const [policy, appsPage, allDrives, allOffers, queue, upcomingInterviews] = await Promise.all([
    getActivePlacementPolicy(),
    listApplications({ page: 1, pageSize: 200, department: departmentScope ?? undefined }),
    listDrives(),
    listOffers(undefined, undefined, { minGraduationYear: 2027 }),
    listVerificationQueue(departmentScope),
    listInterviews({ departmentScope }),
  ]);

  const scopedOffers = departmentScope
    ? allOffers.filter((o) => o.studentDepartment === departmentScope)
    : allOffers;

  const statusMap = new Map<string, number>();
  const deptMap = new Map<string, { applications: number; verifiedItems: number }>();

  for (const app of appsPage.items) {
    statusMap.set(app.status, (statusMap.get(app.status) ?? 0) + 1);
    const deptEntry = deptMap.get(app.studentDepartment) ?? { applications: 0, verifiedItems: 0 };
    deptEntry.applications += 1;
    deptMap.set(app.studentDepartment, deptEntry);
  }

  for (const proj of queue.projects) {
    if (proj.verificationStatus === 'verified' && proj.studentDepartment) {
      const deptEntry = deptMap.get(proj.studentDepartment) ?? { applications: 0, verifiedItems: 0 };
      deptEntry.verifiedItems += 1;
      deptMap.set(proj.studentDepartment, deptEntry);
    }
  }

  for (const ach of queue.achievements) {
    if (ach.verificationStatus === 'verified' && ach.studentDepartment) {
      const deptEntry = deptMap.get(ach.studentDepartment) ?? { applications: 0, verifiedItems: 0 };
      deptEntry.verifiedItems += 1;
      deptMap.set(ach.studentDepartment, deptEntry);
    }
  }

  const pendingProjects = queue.projects.filter((p) => p.verificationStatus === 'pending').length;
  const pendingAchievements = queue.achievements.filter(
    (a) => a.verificationStatus === 'pending',
  ).length;
  const pendingDocuments = queue.documents.filter((d) => d.verificationStatus === 'pending').length;
  const pendingAcademicClaims = queue.academicClaims.filter(
    (c) => c.academicVerificationStatus === 'pending',
  ).length;
  const pendingVerifications =
    pendingProjects + pendingAchievements + pendingDocuments + pendingAcademicClaims;
  const verifiedStudentsCount = queue.academicClaims.filter(
    (c) => c.academicVerificationStatus === 'verified',
  ).length;
  const totalDepartmentStudents = queue.academicClaims.length;

  const scheduledInterviews = upcomingInterviews.filter(
    (iv) => iv.status === 'scheduled' || iv.status === 'confirmed',
  );

  return {
    assignedDepartment: departmentScope ?? null,
    metrics: {
      totalApplications: appsPage.total,
      pendingReview: appsPage.items.filter(
        (a) => a.status === 'submitted' || a.status === 'under_review',
      ).length,
      interviewsScheduled: scheduledInterviews.length,
      offersIssued: scopedOffers.length,
      openDrives: allDrives.filter((d) => d.status === 'open' || d.status === 'closing_soon').length,
      pendingVerifications,
      pendingDocuments,
      pendingAcademicClaims,
      verifiedStudentsCount,
      totalDepartmentStudents,
    },
    pipelineBreakdown: Array.from(statusMap.entries()).map(([status, count]) => ({
      status,
      count,
    })),
    departmentBreakdown: Array.from(deptMap.entries()).map(([department, stats]) => ({
      department,
      applications: stats.applications,
      verifiedItems: stats.verifiedItems,
    })),
    recentApplications: appsPage.items.slice(0, 6),
    activeDrives: allDrives.slice(0, 5),
    upcomingInterviews: scheduledInterviews.slice(0, 5),
    policyConfig: policy,
  };
}

export async function getAdminDashboardData(): Promise<AdminDashboardSummary> {
  try {
    const [
      policy,
      studentRows,
      allOffers,
      allDeletions,
      queue,
      auditEventsCount,
      pendingUserApprovals,
    ] = await Promise.all([
      getActivePlacementPolicy(),
      db.select().from(students).where(gte(students.graduationYear, 2027)),
      listOffers(undefined, undefined, { minGraduationYear: 2027 }),
      listDeletionRequests(),
      listVerificationQueue(),
      countAuditLogsTotal(),
      countPendingUserApprovals(),
    ]);

    const acceptedFullTimeOffers = allOffers.filter(
      (o) =>
        o.status === 'accepted' &&
        !/type=internship/i.test(o.letterReference ?? ''),
    );
    const placedStudentIds = new Set(acceptedFullTimeOffers.map((o) => o.studentId));
    const totalStudents = studentRows.length;
    const placedStudents = placedStudentIds.size;
    const placementRatePercent =
      totalStudents > 0 ? Math.round((placedStudents / totalStudents) * 100) : 0;

    let standard = 0;
    let dream = 0;
    let superDream = 0;
    const bestOfferPerStudent = new Map<number, number>();
    for (const offer of acceptedFullTimeOffers) {
      if (offer.packageAmount <= 0) continue;
      const prev = bestOfferPerStudent.get(offer.studentId) ?? 0;
      if (offer.packageAmount > prev) {
        bestOfferPerStudent.set(offer.studentId, offer.packageAmount);
      }
    }
    for (const pkg of bestOfferPerStudent.values()) {
      const tier = classifyCompensationTier(pkg, policy);
      if (tier === 'super_dream') superDream += 1;
      else if (tier === 'dream') dream += 1;
      else standard += 1;
    }

    const sortedPackages = acceptedFullTimeOffers
      .map((o) => o.packageAmount)
      .filter((pkg) => pkg > 0)
      .sort((a, b) => a - b);
    const mid = Math.floor(sortedPackages.length / 2);
    const medianPackageInr =
      sortedPackages.length === 0
        ? 0
        : sortedPackages.length % 2 === 0
          ? Math.round(((sortedPackages[mid - 1] ?? 0) + (sortedPackages[mid] ?? 0)) / 2)
          : (sortedPackages[mid] ?? 0);

    const deptAgg = new Map<
      string,
      { totalStudents: number; placedCount: number; publishedPlacedCount: number; totalPkg: number }
    >();

    for (const s of studentRows) {
      const curr = deptAgg.get(s.department) ?? {
        totalStudents: 0,
        placedCount: 0,
        publishedPlacedCount: 0,
        totalPkg: 0,
      };
      curr.totalStudents += 1;
      if (placedStudentIds.has(s.id)) {
        curr.placedCount += 1;
        const bestPkg = bestOfferPerStudent.get(s.id) ?? 0;
        if (bestPkg > 0) {
          curr.publishedPlacedCount += 1;
          curr.totalPkg += bestPkg;
        }
      }
      deptAgg.set(s.department, curr);
    }

    const departmentBreakdown = Array.from(deptAgg.entries()).map(([department, stat]) => ({
      department,
      totalStudents: stat.totalStudents,
      placedCount: stat.placedCount,
      averagePackage:
        stat.publishedPlacedCount > 0 ? Math.round(stat.totalPkg / stat.publishedPlacedCount) : 0,
    }));

    const offerAgg = new Map<string, { count: number; publishedCount: number; totalPkg: number }>();
    for (const offer of allOffers) {
      const curr = offerAgg.get(offer.status) ?? { count: 0, publishedCount: 0, totalPkg: 0 };
      curr.count += 1;
      const isInternship = /type=internship/i.test(offer.letterReference ?? '');
      if (offer.packageAmount > 0 && !isInternship) {
        curr.publishedCount += 1;
        curr.totalPkg += offer.packageAmount;
      }
      offerAgg.set(offer.status, curr);
    }
    const offerStatusBreakdown = Array.from(offerAgg.entries()).map(([status, stat]) => ({
      status,
      count: stat.count,
      avgPackage: stat.publishedCount > 0 ? Math.round(stat.totalPkg / stat.publishedCount) : 0,
    }));

    const verifiedPortfolioItems =
      queue.projects.filter((p) => p.verificationStatus === 'verified').length +
      queue.achievements.filter((a) => a.verificationStatus === 'verified').length;

    return {
      metrics: {
        totalStudents,
        placedStudents,
        placementRatePercent,
        medianPackageInr,
        totalOffersAccepted: acceptedFullTimeOffers.length,
        pendingDeletionRequests: allDeletions.filter((d) => d.status === 'pending').length,
        verifiedPortfolioItems,
        auditEventsCount,
        pendingUserApprovals,
      },
      departmentBreakdown,
      offerStatusBreakdown,
      recentOffers: allOffers.slice(0, 8),
      deletionRequests: allDeletions,
      policyConfig: policy,
      tierDistribution: { standard, dream, superDream },
    };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getAdminDashboardData');
    throw new InternalServerError('Unable to compute admin placement summary', { cause: err });
  }
}

export async function getRecruiterDashboardData(userId: number): Promise<RecruiterDashboardSummary> {
  const rp = await findRecruiterProfileByUserId(userId);
  if (!rp) {
    throw new NotFoundError('Recruiter profile not configured for this account');
  }

  const [
    policy,
    allDrives,
    appsPage,
    companyRows,
    allConsentingDossiers,
    companyInterviews,
    shortlists,
    invites,
    companyOffers,
  ] = await Promise.all([
    getActivePlacementPolicy(),
    listDrives(),
    listApplications({ page: 1, pageSize: 100 }, undefined, rp.companyName),
    db.select().from(companies).where(ilike(companies.name, rp.companyName)).limit(1),
    listVerifiedTalentDossiers({ respectEmployerConsent: true }),
    listInterviews({ restrictCompanyName: rp.companyName }),
    listRecruiterShortlists(userId),
    listCandidateInvites({ recruiterUserId: userId }),
    listOffers(undefined, rp.companyName),
  ]);

  const talentDossiers = allConsentingDossiers.filter(
    (d) => d.verifiedProjectCount > 0 || d.verifiedAchievementCount > 0,
  );
  const unplacedCount = allConsentingDossiers.filter(
    (d) => d.placementEligibilityFlag?.tierStatus === 'unplaced',
  ).length;
  const upgradeEligibleCount = allConsentingDossiers.filter(
    (d) => Boolean(d.placementEligibilityFlag?.eligibleForUpgrade),
  ).length;

  const companyDrives = allDrives.filter(
    (d) => d.companyName.toLowerCase() === rp.companyName.toLowerCase(),
  );

  const upcomingInterviews = companyInterviews.filter(
    (iv) => iv.status === 'scheduled' || iv.status === 'confirmed',
  );

  const pipelineMap = new Map<string, number>();
  const deptAgg = new Map<string, { count: number; totalCgpa: number }>();

  for (const app of appsPage.items) {
    pipelineMap.set(app.status, (pipelineMap.get(app.status) ?? 0) + 1);
    const curr = deptAgg.get(app.studentDepartment) ?? { count: 0, totalCgpa: 0 };
    curr.count += 1;
    curr.totalCgpa += app.studentCgpa;
    deptAgg.set(app.studentDepartment, curr);
  }

  return {
    companyName: rp.companyName,
    designation: rp.designation,
    companyProfile: companyRows[0] ? toCompanyProfile(companyRows[0]) : null,
    metrics: {
      activeDrives: companyDrives.filter((d) => d.status === 'open' || d.status === 'closing_soon')
        .length,
      totalApplicants: appsPage.total,
      shortlistedOrInterviewing: appsPage.items.filter(
        (a) =>
          a.status === 'shortlisted' ||
          a.status === 'interviewing' ||
          a.status === 'offer_extended',
      ).length,
      verifiedTalentPool: talentDossiers.length,
      upcomingInterviews: upcomingInterviews.length,
      shortlistedCount: shortlists.length,
      invitesSentCount: invites.length,
      companyOffersCount: companyOffers.length,
    },
    pipelineBreakdown: Array.from(pipelineMap.entries()).map(([status, count]) => ({
      status,
      count,
    })),
    departmentBreakdown: Array.from(deptAgg.entries()).map(([department, stat]) => ({
      department,
      count: stat.count,
      avgCgpa: stat.count > 0 ? Number((stat.totalCgpa / stat.count).toFixed(2)) : 0,
    })),
    companyDrives,
    recentApplications: appsPage.items.slice(0, 6),
    topVerifiedCandidates: talentDossiers.slice(0, 4),
    upcomingInterviews: upcomingInterviews.slice(0, 4),
    talentPolicyBreakdown: {
      unplacedCount,
      upgradeEligibleCount,
      totalConsenting: allConsentingDossiers.length,
    },
    policyConfig: policy,
  };
}

const OUTCOME_PRIORITY: Record<StudentPlacementOutcome, number> = {
  placed: 1,
  offer_pending: 2,
  interviewing: 3,
  in_review: 4,
  unplaced: 5,
};

export async function getPlacementRoster(filters?: {
  departmentScope?: string | null;
  department?: string;
  search?: string;
  outcome?: string;
  company?: string;
  page?: number;
  pageSize?: number;
}): Promise<PlacementRosterResponse> {
  try {
    const effectiveDepartment =
      filters?.departmentScope ??
      (filters?.department && filters.department !== 'all' ? filters.department : null);

    const [studentRows, projectRows, achievementRows, appRows, interviewRows, offerRows] =
      await Promise.all([
        db
          .select({ student: students, user: users })
          .from(students)
          .innerJoin(users, eq(students.userId, users.id))
          .where(
            effectiveDepartment
              ? and(
                  isNull(users.deletedAt),
                  gte(students.graduationYear, 2027),
                  eq(students.department, effectiveDepartment),
                )
              : and(isNull(users.deletedAt), gte(students.graduationYear, 2027)),
          ),
        db
          .select({
            studentId: studentProjects.studentId,
            verificationStatus: studentProjects.verificationStatus,
          })
          .from(studentProjects),
        db
          .select({
            studentId: studentAchievements.studentId,
            verificationStatus: studentAchievements.verificationStatus,
          })
          .from(studentAchievements),
        db
          .select({ app: applications, drive: drives })
          .from(applications)
          .innerJoin(drives, eq(applications.driveId, drives.id))
          .where(isNull(applications.deletedAt))
          .orderBy(desc(applications.appliedAt)),
        db
          .select({ iv: interviews, driveCompanyName: drives.companyName })
          .from(interviews)
          .innerJoin(drives, eq(interviews.driveId, drives.id))
          .orderBy(desc(interviews.scheduledAt)),
        db.select().from(offers).orderBy(desc(offers.issuedAt)),
      ]);

    const verifiedProjCount = new Map<number, number>();
    for (const p of projectRows) {
      if (p.verificationStatus === 'verified') {
        verifiedProjCount.set(p.studentId, (verifiedProjCount.get(p.studentId) ?? 0) + 1);
      }
    }

    const verifiedAchCount = new Map<number, number>();
    for (const a of achievementRows) {
      if (a.verificationStatus === 'verified') {
        verifiedAchCount.set(a.studentId, (verifiedAchCount.get(a.studentId) ?? 0) + 1);
      }
    }

    const appsByStudent = new Map<number, StudentPlacementRosterItem['applications']>();
    for (const row of appRows) {
      if (row.app.status === 'withdrawn') continue;
      const list = appsByStudent.get(row.app.studentId) ?? [];
      list.push({
        applicationId: row.app.id,
        driveId: row.drive.id,
        companyName: row.drive.companyName,
        roleTitle: row.drive.roleTitle,
        packageMin: row.drive.packageMin,
        packageMax: row.drive.packageMax,
        status: row.app.status,
        appliedAt: row.app.appliedAt.toISOString(),
        staffNotes: row.app.staffNotes,
      });
      appsByStudent.set(row.app.studentId, list);
    }

    const interviewsByStudent = new Map<number, StudentPlacementRosterItem['interviews']>();
    for (const row of interviewRows) {
      const list = interviewsByStudent.get(row.iv.studentId) ?? [];
      list.push({
        interviewId: row.iv.id,
        companyName: row.driveCompanyName,
        roundNumber: row.iv.roundNumber,
        roundTitle: row.iv.roundTitle,
        scheduledAt: row.iv.scheduledAt.toISOString(),
        mode: row.iv.mode,
        status: row.iv.status,
      });
      interviewsByStudent.set(row.iv.studentId, list);
    }

    const offersByStudent = new Map<
      number,
      Array<StudentPlacementRosterItem['offers'][number] & { isInternship: boolean }>
    >();
    for (const row of offerRows) {
      const list = offersByStudent.get(row.studentId) ?? [];
      list.push({
        offerId: row.id,
        companyName: row.companyName,
        roleTitle: row.roleTitle,
        packageAmount: row.packageAmount,
        status: row.status,
        location: row.location,
        joiningDate: row.joiningDate.toISOString(),
        isInternship: /type=internship/i.test(row.letterReference ?? ''),
      });
      offersByStudent.set(row.studentId, list);
    }

    const rosterAll: StudentPlacementRosterItem[] = studentRows.map((row) => {
      const studentApps = appsByStudent.get(row.student.id) ?? [];
      const studentInterviews = interviewsByStudent.get(row.student.id) ?? [];
      const studentOffers = offersByStudent.get(row.student.id) ?? [];

      const acceptedOffers = [...studentOffers]
        .filter((o) => o.status === 'accepted' && !o.isInternship)
        .sort((a, b) => b.packageAmount - a.packageAmount);
      const pendingOffers = studentOffers.filter((o) => o.status === 'pending');
      const activeInterviews = studentInterviews.filter(
        (iv) =>
          iv.status === 'scheduled' ||
          iv.status === 'confirmed' ||
          iv.status === 'reschedule_requested',
      );
      const interviewingApps = studentApps.filter((a) => a.status === 'interviewing');
      const inReviewApps = studentApps.filter(
        (a) =>
          a.status === 'submitted' ||
          a.status === 'under_review' ||
          a.status === 'shortlisted',
      );

      let outcome: StudentPlacementOutcome = 'unplaced';
      if (acceptedOffers.length > 0) {
        outcome = 'placed';
      } else if (
        pendingOffers.length > 0 ||
        studentApps.some((a) => a.status === 'offer_extended')
      ) {
        outcome = 'offer_pending';
      } else if (interviewingApps.length > 0 || activeInterviews.length > 0) {
        outcome = 'interviewing';
      } else if (inReviewApps.length > 0) {
        outcome = 'in_review';
      }

      const bestOffer = acceptedOffers[0] ?? pendingOffers[0] ?? null;

      return {
        studentId: row.student.id,
        userId: row.user.id,
        rollNumber: row.student.rollNumber,
        fullName: row.user.fullName,
        email: row.user.email,
        avatarUrl: row.user.avatarUrl ?? null,
        department: row.student.department,
        graduationYear: row.student.graduationYear,
        cgpa: Number(row.student.cgpa),
        activeBacklogs: row.student.activeBacklogs,
        isEligible: row.student.isEligible,
        openDiscrepancyCount: row.student.openDiscrepancyCount ?? 0,
        academicVerificationStatus: row.student.academicVerificationStatus ?? 'pending',
        verifiedProjectsCount: verifiedProjCount.get(row.student.id) ?? 0,
        verifiedAchievementsCount: verifiedAchCount.get(row.student.id) ?? 0,
        outcome,
        applicationsCount: studentApps.length,
        activeInterviewsCount: activeInterviews.length,
        placedCompanyName: acceptedOffers[0]?.companyName ?? null,
        placedRoleTitle: acceptedOffers[0]?.roleTitle ?? null,
        placedPackageInr: acceptedOffers[0]?.packageAmount ?? bestOffer?.packageAmount ?? null,
        applications: studentApps,
        interviews: studentInterviews,
        offers: studentOffers,
      };
    });

    // Cohort summary scoped to department (stable across search/outcome filters)
    const placedItems = rosterAll.filter((s) => s.outcome === 'placed');
    const placedPackages = placedItems
      .map((s) => s.placedPackageInr ?? 0)
      .filter((n) => n > 0);
    const totalStudents = rosterAll.length;
    const placedCount = placedItems.length;

    const summary = {
      totalStudents,
      placedCount,
      offerPendingCount: rosterAll.filter((s) => s.outcome === 'offer_pending').length,
      interviewingCount: rosterAll.filter((s) => s.outcome === 'interviewing').length,
      inReviewCount: rosterAll.filter((s) => s.outcome === 'in_review').length,
      unplacedCount: rosterAll.filter((s) => s.outcome === 'unplaced').length,
      placementRatePercent:
        totalStudents > 0 ? Math.round((placedCount / totalStudents) * 100) : 0,
      averageAcceptedCtcInr:
        placedPackages.length > 0
          ? Math.round(placedPackages.reduce((sum, v) => sum + v, 0) / placedPackages.length)
          : 0,
      highestAcceptedCtcInr:
        placedPackages.length > 0 ? Math.max(...placedPackages) : 0,
      totalApplications: rosterAll.reduce((sum, s) => sum + s.applicationsCount, 0),
    };

    const searchLower = filters?.search?.trim().toLowerCase() ?? '';
    const companyFilter =
      filters?.company && filters.company !== 'all' ? filters.company.trim().toLowerCase() : '';
    const outcomeFilter =
      filters?.outcome && filters.outcome !== 'all' ? filters.outcome.trim() : '';

    const filtered = rosterAll
      .filter((item) => {
        if (outcomeFilter && item.outcome !== outcomeFilter) return false;
        if (companyFilter) {
          const matchesComp =
            item.placedCompanyName?.toLowerCase() === companyFilter ||
            item.applications.some((a) => a.companyName.toLowerCase() === companyFilter) ||
            item.offers.some((o) => o.companyName.toLowerCase() === companyFilter);
          if (!matchesComp) return false;
        }
        if (searchLower.length > 0) {
          const hay = [
            item.rollNumber,
            item.fullName,
            item.email,
            item.department,
            item.placedCompanyName ?? '',
            item.placedRoleTitle ?? '',
            ...item.applications.flatMap((a) => [a.companyName, a.roleTitle]),
            ...item.offers.flatMap((o) => [o.companyName, o.roleTitle]),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          OUTCOME_PRIORITY[a.outcome] - OUTCOME_PRIORITY[b.outcome] ||
          (b.placedPackageInr ?? 0) - (a.placedPackageInr ?? 0) ||
          b.cgpa - a.cgpa ||
          a.rollNumber.localeCompare(b.rollNumber),
      );

    const pagedItems =
      filters?.page && filters?.pageSize
        ? filtered.slice(
            Math.max(0, (filters.page - 1) * filters.pageSize),
            Math.max(0, (filters.page - 1) * filters.pageSize) + filters.pageSize,
          )
        : filtered;

    return {
      assignedDepartment: filters?.departmentScope ?? null,
      summary,
      items: pagedItems,
    };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getPlacementRoster');
    throw new InternalServerError('Unable to load student placement roster', { cause: err });
  }
}

export async function exportPlacementRosterCsvData(filters?: {
  departmentScope?: string | null;
  department?: string;
  search?: string;
  outcome?: string;
  company?: string;
}): Promise<string> {
  const roster = await getPlacementRoster(filters);

  const header = [
    'USN',
    'StudentName',
    'Email',
    'Department',
    'GraduationYear',
    'CGPA',
    'ActiveBacklogs',
    'Outcome',
    'PlacedCompany',
    'PlacedRole',
    'PlacedPackageINR',
    'ApplicationsCount',
    'AppliedCompanies',
    'ActiveInterviews',
    'VerifiedProjects',
    'VerifiedAchievements',
  ].join(',');

  const body = roster.items.map((item) =>
    [
      item.rollNumber,
      item.fullName,
      item.email,
      item.department,
      item.graduationYear,
      item.cgpa.toFixed(2),
      item.activeBacklogs,
      item.outcome,
      item.placedCompanyName ?? '',
      item.placedRoleTitle ?? '',
      item.placedPackageInr ?? '',
      item.applicationsCount,
      item.applications.map((a) => `${a.companyName} (${a.status})`).join('; '),
      item.activeInterviewsCount,
      item.verifiedProjectsCount,
      item.verifiedAchievementsCount,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [header, ...body].join('\n');
}
