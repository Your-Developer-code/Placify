import { describe, expect, it } from 'vitest';
import {
  auditLogListQuerySchema,
  bulkIssueOffersSchema,
  bulkResolveDiscrepanciesSchema,
  bulkScheduleInterviewsSchema,
  bulkUpdateApplicationsSchema,
  bulkVerifyPortfolioSchema,
  createAnnouncementSchema,
  createApplicationSchema,
  createCandidateInviteSchema,
  createCompanySchema,
  createDeletionRequestSchema,
  createDriveSchema,
  createInterviewExperienceSchema,
  createInterviewSchema,
  createInterviewScorecardSchema,
  createOfferSchema,
  createStudentAchievementSchema,
  createStudentProjectSchema,
  createStudentWaiverSchema,
  createUxFeedbackSchema,
  csvImportStudentsSchema,
  driveHrSignoffSchema,
  eligibilityRulesSchema,
  guidanceChatRequestSchema,
  hasPermission,
  isCampusPlacementOfficer,
  isDepartmentCoordinator,
  ledgerSyncRequestSchema,
  loginRequestSchema,
  type PlacementPolicyConfig,
  registerRequestSchema,
  resolveDiscrepancySchema,
  studentDiscrepancyResponseSchema,
  toggleShortlistSchema,
  updateCompanySchema,
  updateDeletionRequestSchema,
  updateDriveSchema,
  updateInterviewStatusSchema,
  updatePlacementPolicySchema,
  updatePlatformSettingsSchema,
  updateStudentProfileSchema,
  updateUserGovernanceSchema,
  updateUxFeedbackSchema,
  uploadStudentDocumentSchema,
  verifyPortfolioItemSchema,
} from '../src/contracts/index.ts';
import { normalizeLoginIdentifier, parseStudentUsn } from '../src/lib/usn.ts';
import {
  classifyCompensationTier,
  computeOfferUpgradeDelta,
  computeStudentPolicySnapshot,
  computeTalentEligibilityFlag,
  evaluateDrivePolicyEligibility,
} from '../src/server/services/policy-engine.ts';
import { redactAcademicDocumentPii } from '../src/server/services/verification-ledger-service.ts';

describe('Placify Domain Contracts & Strict Role Isolation RBAC', () => {
  it('enforces strict persona isolation across student, recruiter, staff, and admin', () => {
    // Student: self-service drives, apps, interviews, offers, profile, prep & privacy only
    expect(hasPermission('student', 'application:create')).toBe(true);
    expect(hasPermission('student', 'portfolio:manage_own')).toBe(true);
    expect(hasPermission('student', 'interview:read_own')).toBe(true);
    expect(hasPermission('student', 'analytics:read')).toBe(true);
    expect(hasPermission('student', 'privacy:manage_own')).toBe(true);
    expect(hasPermission('student', 'policy:read')).toBe(true);
    expect(hasPermission('student', 'policy:manage')).toBe(false);
    expect(hasPermission('student', 'application:bulk_manage')).toBe(false);
    expect(hasPermission('student', 'offer:bulk_issue')).toBe(false);
    expect(hasPermission('student', 'portfolio:bulk_verify')).toBe(false);
    expect(hasPermission('student', 'company:read')).toBe(false);
    expect(hasPermission('student', 'drive:write')).toBe(false);
    expect(hasPermission('student', 'audit:read')).toBe(false);
    expect(hasPermission('student', 'roster:read')).toBe(false);

    // Recruiter: company-scoped drives, applicants, interviews, offers, company profile, analytics, announcements, and consented talent
    expect(hasPermission('recruiter', 'dashboard:recruiter')).toBe(true);
    expect(hasPermission('recruiter', 'talent:read')).toBe(true);
    expect(hasPermission('recruiter', 'interview:manage')).toBe(true);
    expect(hasPermission('recruiter', 'csv:export')).toBe(true);
    expect(hasPermission('recruiter', 'policy:read')).toBe(true);
    expect(hasPermission('recruiter', 'application:bulk_manage')).toBe(true);
    expect(hasPermission('recruiter', 'offer:read_all')).toBe(true);
    expect(hasPermission('recruiter', 'offer:issue')).toBe(true);
    expect(hasPermission('recruiter', 'offer:bulk_issue')).toBe(true);
    expect(hasPermission('recruiter', 'analytics:read')).toBe(true);
    expect(hasPermission('recruiter', 'company:read')).toBe(true);
    expect(hasPermission('recruiter', 'company:manage')).toBe(true);
    expect(hasPermission('recruiter', 'announcement:create')).toBe(true);
    expect(hasPermission('recruiter', 'portfolio:bulk_verify')).toBe(false);
    expect(hasPermission('recruiter', 'policy:manage')).toBe(false);
    expect(hasPermission('recruiter', 'roster:read')).toBe(false);
    expect(hasPermission('recruiter', 'privacy:manage_own')).toBe(false);
    expect(hasPermission('recruiter', 'portfolio:verify')).toBe(false);
    expect(hasPermission('recruiter', 'user:manage')).toBe(false);

    // Placement Cell Staff (Placement Officers & Faculty Coordinators): role grants full placement operations for Placement Officers; department coordinators are scoped by assignedDepartment at service boundaries
    expect(hasPermission('staff', 'portfolio:verify')).toBe(true);
    expect(hasPermission('staff', 'portfolio:bulk_verify')).toBe(true);
    expect(hasPermission('staff', 'drive:read')).toBe(true);
    expect(hasPermission('staff', 'drive:write')).toBe(true);
    expect(hasPermission('staff', 'company:read')).toBe(true);
    expect(hasPermission('staff', 'company:manage')).toBe(true);
    expect(hasPermission('staff', 'outreach:read')).toBe(true);
    expect(hasPermission('staff', 'outreach:manage')).toBe(true);
    expect(hasPermission('staff', 'application:read_all')).toBe(true);
    expect(hasPermission('staff', 'application:update_status')).toBe(true);
    expect(hasPermission('staff', 'application:bulk_manage')).toBe(true);
    expect(hasPermission('staff', 'interview:manage')).toBe(true);
    expect(hasPermission('staff', 'policy:read')).toBe(true);
    expect(hasPermission('staff', 'csv:import')).toBe(true);
    expect(hasPermission('staff', 'csv:export')).toBe(true);
    expect(hasPermission('staff', 'roster:read')).toBe(true);
    expect(hasPermission('staff', 'analytics:read')).toBe(true);
    expect(hasPermission('staff', 'announcement:create')).toBe(true);
    expect(hasPermission('staff', 'dashboard:staff')).toBe(true);
    expect(hasPermission('staff', 'offer:issue')).toBe(false);
    expect(hasPermission('staff', 'offer:bulk_issue')).toBe(false);
    expect(hasPermission('staff', 'audit:read')).toBe(false);
    expect(hasPermission('staff', 'policy:manage')).toBe(false);
    expect(hasPermission('staff', 'platform:manage')).toBe(false);
    expect(hasPermission('staff', 'guidance:use')).toBe(false);
    expect(hasPermission('staff', 'privacy:manage_own')).toBe(false);
    expect(hasPermission('staff', 'privacy:review_deletions')).toBe(false);

    // Campus Placement Officer vs Department Coordinator discrimination
    expect(isCampusPlacementOfficer({ role: 'staff', assignedDepartment: null })).toBe(true);
    expect(isDepartmentCoordinator({ role: 'staff', assignedDepartment: null })).toBe(false);
    expect(isCampusPlacementOfficer({ role: 'staff', assignedDepartment: 'CSE' })).toBe(false);
    expect(isDepartmentCoordinator({ role: 'staff', assignedDepartment: 'CSE' })).toBe(true);
    expect(isCampusPlacementOfficer({ role: 'admin', assignedDepartment: null })).toBe(true);

    // Admin (Placement Dean & Platform/Developer Operator): governance, drives/companies/offers, policy, audits, privacy & platform studio
    expect(hasPermission('admin', 'dashboard:admin')).toBe(true);
    expect(hasPermission('admin', 'drive:write')).toBe(true);
    expect(hasPermission('admin', 'company:manage')).toBe(true);
    expect(hasPermission('admin', 'offer:issue')).toBe(true);
    expect(hasPermission('admin', 'analytics:read')).toBe(true);
    expect(hasPermission('admin', 'roster:read')).toBe(true);
    expect(hasPermission('admin', 'privacy:review_deletions')).toBe(true);
    expect(hasPermission('admin', 'policy:read')).toBe(true);
    expect(hasPermission('admin', 'policy:manage')).toBe(true);
    expect(hasPermission('admin', 'user:manage')).toBe(true);
    expect(hasPermission('admin', 'platform:manage')).toBe(true);
    expect(hasPermission('admin', 'audit:read')).toBe(true);
    expect(hasPermission('admin', 'announcement:create')).toBe(true);
    expect(hasPermission('admin', 'guidance:use')).toBe(false);
    expect(hasPermission('recruiter', 'guidance:use')).toBe(false);
    expect(hasPermission('student', 'guidance:use')).toBe(true);
    expect(hasPermission('recruiter', 'platform:manage')).toBe(false);
    expect(hasPermission('staff', 'verification:ledger_sync')).toBe(true);
    expect(hasPermission('staff', 'roster:signoff')).toBe(true);
    expect(hasPermission('admin', 'application:read_all')).toBe(true);
    expect(hasPermission('admin', 'application:update_status')).toBe(true);
    expect(hasPermission('admin', 'application:bulk_manage')).toBe(true);
    expect(hasPermission('admin', 'offer:bulk_issue')).toBe(true);
    expect(hasPermission('admin', 'interview:manage')).toBe(true);
    expect(hasPermission('admin', 'portfolio:verify')).toBe(true);
    expect(hasPermission('admin', 'portfolio:bulk_verify')).toBe(true);
    expect(hasPermission('admin', 'verification:ledger_sync')).toBe(true);
    expect(hasPermission('admin', 'roster:signoff')).toBe(true);
    expect(hasPermission('student', 'verification:ledger_sync')).toBe(false);
    expect(hasPermission('recruiter', 'roster:signoff')).toBe(false);
  });

  it('parses student USN codes and validates password login and registration schemas including recruiter', () => {
    const parsedUsn = parseStudentUsn('01FE23BCS001');
    expect(parsedUsn).toEqual({
      usn: '01FE23BCS001',
      email: '01fe23bcs001@kletech.ac.in',
      admissionYear: 2023,
      graduationYear: 2026,
      branchCode: 'BCS',
      department: 'Computer Science & Engineering',
      admissionNumber: '001',
    });
    expect(normalizeLoginIdentifier('01FE23BDS003')).toBe('01fe23bds003@kletech.ac.in');

    const bareUsnLogin = loginRequestSchema.safeParse({
      email: '01FE23BCS001',
      password: 'Ananya@2026',
    });
    expect(bareUsnLogin.success).toBe(true);
    if (bareUsnLogin.success && 'email' in bareUsnLogin.data) {
      expect(bareUsnLogin.data.email).toBe('01fe23bcs001@kletech.ac.in');
    }

    expect(
      loginRequestSchema.safeParse({
        email: '01fe23bcs001@kletech.ac.in',
        password: 'Ananya@2026',
      }).success,
    ).toBe(true);

    expect(
      loginRequestSchema.safeParse({
        email: 'not-an-email',
        password: '123',
      }).success,
    ).toBe(false);

    const regStudent = registerRequestSchema.safeParse({
      email: '01FE23BCS025',
      password: 'Aarav@2026',
      fullName: 'Aarav Mehta',
      role: 'student',
    });
    expect(regStudent.success).toBe(true);
    if (regStudent.success) {
      expect(regStudent.data.email).toBe('01fe23bcs025@kletech.ac.in');
      expect(regStudent.data.department).toBe('CSE');
    }

    const regRecruiter = registerRequestSchema.safeParse({
      email: 'hiring@razorpay.com',
      password: 'Recruiter@2026',
      fullName: 'Vikramaditya Rao',
      role: 'recruiter',
      companyName: 'Razorpay',
      designation: 'Lead Campus Recruiter',
    });
    expect(regRecruiter.success).toBe(true);
  });

  it('validates student project, achievement, verification, and alumni experience schemas', () => {
    expect(
      createStudentProjectSchema.safeParse({
        title: 'PayMesh Ledger',
        role: 'Backend Architect',
        techStack: ['TypeScript', 'PostgreSQL'],
        summary: 'Implemented an idempotent settlement ledger with serialized PostgreSQL isolation.',
      }).success,
    ).toBe(true);

    expect(
      createStudentProjectSchema.safeParse({
        title: 'X',
        role: 'A',
        techStack: [],
        summary: 'Short',
      }).success,
    ).toBe(false);

    expect(
      createStudentAchievementSchema.safeParse({
        title: 'Smart India Hackathon Finalist',
        category: 'hackathon',
        issuer: 'Ministry of Education',
        achievedDate: 'Dec 2025',
        description: 'Built offline-resilient reconciliation service for cooperative banks.',
      }).success,
    ).toBe(true);

    expect(
      verifyPortfolioItemSchema.safeParse({
        verificationStatus: 'verified',
        verificationNote: 'Git commit log and faculty endorsement verified.',
      }).success,
    ).toBe(true);

    expect(
      createInterviewExperienceSchema.safeParse({
        companyId: 1,
        alumniName: 'Aarav Menon',
        graduationYear: 2025,
        roleTitle: 'Backend Platform Engineer',
        difficulty: 'hard',
        outcome: 'Selected (₹22.50 LPA)',
        roundsSummary: '3 rounds: OA -> Machine Coding -> Engineering Manager round.',
        questionsAsked: ['Implement an in-memory multi-currency ledger.'],
        prepTips: 'Write clean modular interfaces and cover edge cases first.',
      }).success,
    ).toBe(true);
  });

  it('validates application, drive, offer (INR default), profile, and deletion schemas', () => {
    expect(
      createApplicationSchema.safeParse({
        driveId: 1,
        coverNote: 'Experienced in distributed PostgreSQL systems and UPI payment pipelines.',
      }).success,
    ).toBe(true);

    expect(
      createApplicationSchema.safeParse({
        driveId: 1,
        coverNote: 'Too short',
      }).success,
    ).toBe(false);

    const driveResult = createDriveSchema.safeParse({
      companyName: 'Razorpay',
      roleTitle: 'Software Development Engineer I',
      location: 'Bengaluru, Karnataka',
      workMode: 'hybrid',
      packageMin: 1800000,
      packageMax: 2400000,
      minCgpa: 8.0,
      eligibleDepartments: ['Computer Science & Engineering'],
      deadline: '2026-12-30T00:00:00.000Z',
      description: 'Build high-throughput payment gateways and distributed checkout engines.',
      requiredSkills: ['TypeScript', 'PostgreSQL'],
    });
    expect(driveResult.success).toBe(true);
    if (driveResult.success) {
      expect(driveResult.data.currency).toBe('INR');
    }

    const offerResult = createOfferSchema.safeParse({
      applicationId: 4,
      packageAmount: 2150000,
      joiningDate: '2026-07-01T00:00:00.000Z',
      location: 'Bengaluru, Karnataka',
    });
    expect(offerResult.success).toBe(true);
    if (offerResult.success) {
      expect(offerResult.data.currency).toBe('INR');
    }

    expect(updateStudentProfileSchema.safeParse({ cgpa: 12.5 }).success).toBe(false);
    expect(updateStudentProfileSchema.safeParse({ activeBacklogs: 0 }).success).toBe(true);
    expect(
      createDeletionRequestSchema.safeParse({
        reason: 'Please archive my placement data following graduation.',
      }).success,
    ).toBe(true);
    expect(updateDeletionRequestSchema.safeParse({ status: 'completed' }).success).toBe(true);
  });

  it('validates v3 company, interview scheduling, eligibility rules, audit query, and CSV schemas', () => {
    const companyRes = createCompanySchema.safeParse({
      name: 'Atlassian India',
      industry: 'Enterprise Collaboration',
      headquarters: 'Bengaluru, Karnataka',
      overview: 'Global engineering hub building developer collaboration tooling.',
      engineeringCulture: 'Async architecture RFCs and automated CI testing.',
      benefitsSummary: 'Comprehensive health insurance, ESOPs, and relocation allowance.',
      contactName: 'Meera Krishnan',
      contactEmail: 'meera@atlassian.example.com',
      contactPhone: '+91 80 4400 2200',
    });
    expect(companyRes.success).toBe(true);
    expect(updateCompanySchema.safeParse({ tier: 'Dream Tier 1' }).success).toBe(true);

    expect(
      createInterviewSchema.safeParse({
        applicationId: 1,
        roundNumber: 2,
        roundTitle: 'System Design Panel',
        scheduledAt: '2026-11-28T10:30:00.000Z',
        durationMinutes: 60,
        mode: 'virtual',
        locationOrLink: 'https://meet.kletech.ac.in/room-1',
        interviewerName: 'Vikramaditya Rao',
      }).success,
    ).toBe(true);

    expect(
      updateInterviewStatusSchema.safeParse({
        status: 'confirmed',
      }).success,
    ).toBe(true);

    expect(
      eligibilityRulesSchema.safeParse({
        minCgpa: 7.5,
        maxBacklogs: 0,
        allowedDepartments: ['Computer Science & Engineering'],
        allowedGraduationYears: [2026],
        minVerifiedProjects: 1,
        requiredSkills: ['TypeScript'],
      }).success,
    ).toBe(true);

    expect(csvImportStudentsSchema.safeParse({ csvText: 'fullName,email\nA,a@b.edu' }).success).toBe(true);
    expect(auditLogListQuerySchema.safeParse({ page: '2', pageSize: '15' }).success).toBe(true);

    expect(
      guidanceChatRequestSchema.safeParse({
        message: 'How do my skills match Razorpay?',
        history: [
          { role: 'user', text: 'Hi' },
          { role: 'model', text: 'Hello! Let us review your skills.' },
        ],
        model: 'gemini-4-hydrogen',
        focusMode: 'gap_analysis',
        driveId: 1,
      }).success,
    ).toBe(true);

    expect(
      guidanceChatRequestSchema.safeParse({
        message: '   ',
      }).success,
    ).toBe(false);

    expect(
      guidanceChatRequestSchema.safeParse({
        message: 'Check fit',
        model: 'gemini-1.5-flash',
      }).success,
    ).toBe(false);
  });

  it('validates placement policy, waiver, and bulk operation Zod schemas', () => {
    expect(
      updatePlacementPolicySchema.safeParse({
        standardMaxInr: 999_999,
        dreamMinInr: 1_000_000,
        superDreamMinInr: 2_000_000,
        maxActiveApplications: 5,
        upgradeMultiplier: 1.4,
        allowDreamUpgradeFromStandard: true,
        allowSuperDreamUpgradeFromDream: true,
        lockOnSuperDream: true,
      }).success,
    ).toBe(true);

    // Rejects overlapping tier thresholds
    const invalidDreamThreshold = updatePlacementPolicySchema.safeParse({
      standardMaxInr: 1_200_000,
      dreamMinInr: 1_000_000,
      superDreamMinInr: 2_000_000,
      maxActiveApplications: 5,
      upgradeMultiplier: 1.4,
      allowDreamUpgradeFromStandard: true,
      allowSuperDreamUpgradeFromDream: true,
      lockOnSuperDream: true,
    });
    expect(invalidDreamThreshold.success).toBe(false);

    const invalidSuperDreamThreshold = updatePlacementPolicySchema.safeParse({
      standardMaxInr: 900_000,
      dreamMinInr: 2_000_000,
      superDreamMinInr: 2_000_000,
      maxActiveApplications: 5,
      upgradeMultiplier: 1.4,
      allowDreamUpgradeFromStandard: true,
      allowSuperDreamUpgradeFromDream: true,
      lockOnSuperDream: true,
    });
    expect(invalidSuperDreamThreshold.success).toBe(false);

    expect(
      createStudentWaiverSchema.safeParse({
        studentId: 3,
        extraApplicationsAllowed: 2,
        allowUpgradeBypass: false,
        reason: 'National hackathon finalist granted extra application slots.',
      }).success,
    ).toBe(true);

    expect(
      createStudentWaiverSchema.safeParse({
        studentId: 3,
        extraApplicationsAllowed: 2,
        allowUpgradeBypass: false,
        reason: 'Too short',
      }).success,
    ).toBe(false);

    expect(
      bulkUpdateApplicationsSchema.safeParse({
        applicationIds: [1, 2, 3],
        status: 'shortlisted',
        staffNotes: 'Shortlisted after coding screening.',
      }).success,
    ).toBe(true);
    expect(
      bulkUpdateApplicationsSchema.safeParse({
        applicationIds: [],
        status: 'shortlisted',
      }).success,
    ).toBe(false);

    expect(
      bulkScheduleInterviewsSchema.safeParse({
        applicationIds: [1, 2],
        roundNumber: 2,
        roundTitle: 'Technical Panel',
        firstSlotAt: '2026-12-05T10:00:00.000Z',
        durationMinutes: 45,
        gapMinutes: 15,
        mode: 'virtual',
        locationOrLink: 'https://meet.placify.edu.in/batch-1',
        interviewerName: 'Panel A',
      }).success,
    ).toBe(true);

    expect(
      bulkIssueOffersSchema.safeParse({
        applicationIds: [4, 5],
        packageAmount: 1850000,
        joiningDate: '2026-07-01',
        location: 'Bengaluru',
      }).success,
    ).toBe(true);

    expect(
      bulkVerifyPortfolioSchema.safeParse({
        items: [
          { itemType: 'project', itemId: 1 },
          { itemType: 'achievement', itemId: 2 },
          { itemType: 'document', itemId: 3 },
          { itemType: 'academic', itemId: 4 },
        ],
        verificationStatus: 'verified',
        verificationNote: 'Faculty reviewed artifacts, transcripts, and academic marks.',
      }).success,
    ).toBe(true);

    expect(
      updatePlatformSettingsSchema.safeParse({
        enableGuidanceBot: false,
        enableStudentSelfSignup: true,
        maintenanceBanner: 'Placement cell audit maintenance window at 22:00 IST.',
      }).success,
    ).toBe(true);

    expect(
      createUxFeedbackSchema.safeParse({
        routePath: '/verifications',
        category: 'ux_improvement',
        message: 'PDF side-by-side preview makes academic transcript checks much faster.',
      }).success,
    ).toBe(true);

    expect(
      updateUxFeedbackSchema.safeParse({
        status: 'shipped',
        adminNotes: 'Integrated into Faculty Verification Desk.',
      }).success,
    ).toBe(true);
  });

  it('computes compensation tiers, tiered upgrade rules, Super-Dream locks, and waiver overrides in policy engine', () => {
    const policy: PlacementPolicyConfig = {
      id: 1,
      standardMaxInr: 999_999,
      dreamMinInr: 1_000_000,
      superDreamMinInr: 2_000_000,
      maxActiveApplications: 5,
      upgradeMultiplier: 1.4,
      allowDreamUpgradeFromStandard: true,
      allowSuperDreamUpgradeFromDream: true,
      lockOnSuperDream: true,
      updatedByName: 'Training & Placement Cell',
      updatedAt: '2026-11-18T00:00:00.000Z',
    };

    expect(classifyCompensationTier(750_000, policy)).toBe('standard');
    expect(classifyCompensationTier(1_000_000, policy)).toBe('dream');
    expect(classifyCompensationTier(1_999_999, policy)).toBe('dream');
    expect(classifyCompensationTier(2_000_000, policy)).toBe('super_dream');

    // Standard placed (7.0 LPA) -> Dream eligible with >= 1.4x (9.8 LPA)
    const standardSnapshot = computeStudentPolicySnapshot({
      policy,
      acceptedOffer: { offerId: 10, companyName: 'Infosys SP', packageAmount: 700_000 },
      activeApplicationsCount: 3,
      activeWaivers: [],
    });
    expect(standardSnapshot.currentTier).toBe('standard');
    expect(standardSnapshot.eligibleTargetTiers).toEqual(['dream', 'super_dream']);
    expect(standardSnapshot.requiredMinCtcForUpgrade).toBe(980_000);
    expect(standardSnapshot.remainingApplicationSlots).toBe(2);

    const standardToLowDream = evaluateDrivePolicyEligibility({
      policy,
      snapshot: standardSnapshot,
      drivePackageMax: 950_000,
    });
    expect(standardToLowDream.allowed).toBe(false);

    const standardToLowMultiplierDream = evaluateDrivePolicyEligibility({
      policy,
      snapshot: standardSnapshot,
      drivePackageMax: 1_000_000, // Dream tier (10 LPA), >= 9.8 LPA -> allowed!
    });
    expect(standardToLowMultiplierDream.allowed).toBe(true);

    const standardAt9LpaSnapshot = computeStudentPolicySnapshot({
      policy,
      acceptedOffer: { offerId: 11, companyName: 'Wipro Turbo', packageAmount: 900_000 },
      activeApplicationsCount: 2,
      activeWaivers: [],
    });
    // 9 LPA * 1.4 = 12.6 LPA -> 11 LPA Dream drive fails 1.40x multiplier floor
    const blockedByMultiplier = evaluateDrivePolicyEligibility({
      policy,
      snapshot: standardAt9LpaSnapshot,
      drivePackageMax: 1_100_000,
    });
    expect(blockedByMultiplier.allowed).toBe(false);
    expect(blockedByMultiplier.reasons[0]).toContain('1.40x upgrade floor');

    // Offer upgrade delta check
    const rejectedOfferDelta = computeOfferUpgradeDelta({
      policy,
      offerId: 20,
      offerPackageAmount: 1_100_000,
      acceptedOffer: { offerId: 11, companyName: 'Wipro Turbo', packageAmount: 900_000 },
      hasUpgradeBypassWaiver: false,
    });
    expect(rejectedOfferDelta?.meetsUpgradeRule).toBe(false);

    const acceptedOfferDelta = computeOfferUpgradeDelta({
      policy,
      offerId: 21,
      offerPackageAmount: 1_400_000,
      acceptedOffer: { offerId: 11, companyName: 'Wipro Turbo', packageAmount: 900_000 },
      hasUpgradeBypassWaiver: false,
    });
    expect(acceptedOfferDelta?.meetsUpgradeRule).toBe(true);
    expect(acceptedOfferDelta?.blocksFutureApplications).toBe(false);

    // Super-Dream lock
    const superDreamSnapshot = computeStudentPolicySnapshot({
      policy,
      acceptedOffer: { offerId: 30, companyName: 'Atlassian', packageAmount: 2_800_000 },
      activeApplicationsCount: 1,
      activeWaivers: [],
    });
    expect(superDreamSnapshot.isLockedBySuperDream).toBe(true);
    expect(superDreamSnapshot.eligibleTargetTiers).toEqual([]);
    const lockedDriveCheck = evaluateDrivePolicyEligibility({
      policy,
      snapshot: superDreamSnapshot,
      drivePackageMax: 3_500_000,
    });
    expect(lockedDriveCheck.allowed).toBe(false);
    expect(lockedDriveCheck.reasons[0]).toContain('Super-Dream lock active');

    // Talent eligibility flag checks
    expect(
      computeTalentEligibilityFlag({ policy, snapshot: superDreamSnapshot }).tierStatus,
    ).toBe('capped');

    // Waiver unlocks extra slots + upgrade bypass
    const waiverSnapshot = computeStudentPolicySnapshot({
      policy,
      acceptedOffer: { offerId: 30, companyName: 'Atlassian', packageAmount: 2_800_000 },
      activeApplicationsCount: 5,
      activeWaivers: [
        {
          extraApplicationsAllowed: 2,
          allowUpgradeBypass: true,
          reason: 'Special T&P Cell approval for international track.',
        },
      ],
    });
    expect(waiverSnapshot.effectiveApplicationCap).toBe(7);
    expect(waiverSnapshot.isLockedBySuperDream).toBe(false);
    expect(
      evaluateDrivePolicyEligibility({
        policy,
        snapshot: waiverSnapshot,
        drivePackageMax: 3_500_000,
      }).allowed,
    ).toBe(true);
  });

  it('validates document PDF uploads, interview scorecards, announcements, invites, user governance, and drive updates', () => {
    // Reject admin self-signup
    expect(
      registerRequestSchema.safeParse({
        email: 'rogue.admin@kletech.ac.in',
        password: 'StrongPassword@2026',
        fullName: 'Rogue Admin',
        role: 'admin',
      }).success,
    ).toBe(false);

    // PDF document uploads
    expect(
      uploadStudentDocumentSchema.safeParse({
        docType: 'resume',
        fileName: 'ananya_resume.pdf',
        mimeType: 'application/pdf',
        contentBase64: 'JVBERi0xLjQKMSAwIG9iago8PC9UeXBlL0NhdGFsb2c+Pg==',
      }).success,
    ).toBe(true);
    expect(
      uploadStudentDocumentSchema.safeParse({
        docType: 'resume',
        fileName: 'resume.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        contentBase64: 'JVBERi0xLjQKMSAwIG9iago8PC9UeXBlL0NhdGFsb2c+Pg==',
      }).success,
    ).toBe(false);

    // Interview scorecard
    expect(
      createInterviewScorecardSchema.safeParse({
        technicalScore: 5,
        problemSolvingScore: 4,
        communicationScore: 5,
        overallRecommendation: 'strong_hire',
        feedbackSummary: 'Deep understanding of PostgreSQL MVCC, transaction isolation, and clean API error handling.',
        markCompleted: true,
      }).success,
    ).toBe(true);
    expect(
      createInterviewScorecardSchema.safeParse({
        technicalScore: 6,
        problemSolvingScore: 4,
        communicationScore: 5,
        overallRecommendation: 'hire',
        feedbackSummary: 'Too short',
      }).success,
    ).toBe(false);

    // Drive updates with 10th/12th cutoffs
    expect(
      updateDriveSchema.safeParse({
        status: 'closing_soon',
        eligibilityRules: {
          minCgpa: 7.5,
          minTenthPercent: 80,
          minTwelfthPercent: 80,
          maxBacklogs: 0,
          allowedDepartments: ['Computer Science & Engineering'],
          allowedGraduationYears: [2026],
          minVerifiedProjects: 1,
          requiredSkills: ['TypeScript'],
        },
      }).success,
    ).toBe(true);

    // Shortlists & Direct Drive Invites
    expect(toggleShortlistSchema.safeParse({ studentId: 1, note: 'Strong OSS track record' }).success).toBe(
      true,
    );
    expect(
      createCandidateInviteSchema.safeParse({
        studentId: 1,
        driveId: 2,
        message: 'We loved your distributed ledger project and invite you to apply.',
      }).success,
    ).toBe(true);

    // Announcements & User Governance
    expect(
      createAnnouncementSchema.safeParse({
        title: 'Pre-Placement Talk Room Change',
        message: 'Tomorrow morning PPT is shifted to Auditorium Hall B at 9:30 AM sharp.',
        priority: 'important',
        targetScope: 'department',
        targetDepartment: 'Computer Science & Engineering',
        pinned: true,
      }).success,
    ).toBe(true);

    expect(
      updateUserGovernanceSchema.safeParse({
        accountStatus: 'active',
        role: 'staff',
        assignedDepartment: 'Computer Science & Engineering',
      }).success,
    ).toBe(true);
  });

  it('validates college ledger sync, discrepancy resolution, HR roster sign-off schemas, and DPDP PII redaction', () => {
    expect(
      ledgerSyncRequestSchema.safeParse({
        adapter: 'mock_erp',
        batchYear: 2027,
        dryRun: true,
      }).success,
    ).toBe(true);

    expect(
      ledgerSyncRequestSchema.safeParse({
        adapter: 'registrar_csv',
        batchYear: 2027,
        csvText: 'rollNumber,department,graduationYear,cgpa,tenthPercentage,twelfthPercentage,activeBacklogs\nSYN27CSE001,CSE,2027,9.18,92,91,0',
      }).success,
    ).toBe(true);

    // Approve override must require >= 10 char audit justification note
    expect(
      resolveDiscrepancySchema.safeParse({
        action: 'approve_override',
        resolutionNote: 'too short',
      }).success,
    ).toBe(false);

    expect(
      resolveDiscrepancySchema.safeParse({
        action: 'approve_override',
        resolutionNote: 'Verified signed university provisional grade card in Exam Cell register.',
      }).success,
    ).toBe(true);

    expect(
      resolveDiscrepancySchema.safeParse({
        action: 'sync_to_ledger',
      }).success,
    ).toBe(true);

    expect(
      bulkResolveDiscrepanciesSchema.safeParse({
        discrepancyIds: [1, 2, 3],
        action: 'sync_to_ledger',
      }).success,
    ).toBe(true);

    expect(
      bulkResolveDiscrepanciesSchema.safeParse({
        discrepancyIds: [1],
        action: 'dismiss',
      }).success,
    ).toBe(false);

    expect(
      studentDiscrepancyResponseSchema.safeParse({
        action: 'accept_ledger',
      }).success,
    ).toBe(true);

    expect(
      studentDiscrepancyResponseSchema.safeParse({
        action: 'submit_correction',
        correctedValue: '8.92',
        explanation: 'Revaluation marksheet updated last week at controller of examinations.',
      }).success,
    ).toBe(true);

    expect(
      studentDiscrepancyResponseSchema.safeParse({
        action: 'submit_correction',
        correctedValue: '',
        explanation: 'short',
      }).success,
    ).toBe(false);

    expect(
      driveHrSignoffSchema.safeParse({
        excludeBlockedWithReason: true,
        note: 'All discrepancies notified to students; sharing verified list with HR.',
      }).success,
    ).toBe(true);

    const samplePdfText = [
      'KLE Technological University Provisional Transcript',
      'Candidate: Aarav Kulkarni',
      'USN: 01FE23BCS001 / SYN27ECE002',
      'Email: aarav.deshmukh@demo.placify.local',
      'Phone: +91 9876543210',
      'Aadhaar: 1234 5678 9012',
      'CGPA: 8.74 | 10th: 91.50% | 12th: 89.00% | Active Backlogs: 0',
    ].join('\n');

    const redacted = redactAcademicDocumentPii(samplePdfText, 'Aarav Kulkarni', '01FE23BCS001');
    expect(redacted.piiRedactedCount).toBeGreaterThanOrEqual(5);
    expect(redacted.redactedText).not.toContain('Aarav Kulkarni');
    expect(redacted.redactedText).not.toContain('01FE23BCS001');
    expect(redacted.redactedText).not.toContain('SYN27ECE002');
    expect(redacted.redactedText).not.toContain('aarav.deshmukh@demo.placify.local');
    expect(redacted.redactedText).not.toContain('9876543210');
    expect(redacted.redactedText).not.toContain('1234 5678 9012');
    expect(redacted.redactedText).toContain('[REDACTED_NAME]');
    expect(redacted.redactedText).toContain('[REDACTED_USN]');
    expect(redacted.redactedText).toContain('[REDACTED_EMAIL]');
    expect(redacted.redactedText).toContain('[REDACTED_PHONE]');
    expect(redacted.redactedText).toContain('[REDACTED_GOV_ID]');
    expect(redacted.redactedText).toContain('CGPA: 8.74');
  });
});


