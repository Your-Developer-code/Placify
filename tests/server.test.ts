import crypto from 'node:crypto';
import type { Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server.ts';
import type { PlacementDrive, StudentProfile, StudentProjectRecord } from '../src/contracts/index.ts';
import { db } from '../src/db/index.ts';
import { applications, interviews, offers, studentDocuments, students, users } from '../src/db/schema.ts';
import { formatInr, formatLpa, formatLpaRange } from '../src/lib/format-inr.ts';
import { parseStudentUsn } from '../src/lib/usn.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../src/server/errors.ts';
import { getSessionSecret, signSessionToken, verifySessionToken } from '../src/server/middleware/auth.ts';
import { hashPassword, verifyPassword } from '../src/server/password.ts';
import {
  broadcastDriveEvent,
  getConnectedSseClientCount,
  registerDriveSseClient,
} from '../src/server/realtime/drive-events.ts';
import {
  computeProfileCompletion,
  escapeCsvCell,
  evaluateStudentDriveEligibility,
} from '../src/server/repositories/operations-repository.ts';
import { computeSkillGapAnalysis } from '../src/server/repositories/placement-repository.ts';
import { verifyGroundTruthSeedInDb } from '../src/db/placify-ground-truth.ts';
import {
  FEMALE_STUDENT_PORTRAITS,
  MALE_STUDENT_PORTRAITS,
  OFFICER_AVATARS,
  resolveGenderPortraitForName,
} from '../src/db/kletech-enrichment.ts';

describe('Server Errors, Password & Session Security, Eligibility Rules, Profile Completion, SSE, and Express API', () => {
  beforeAll(() => {
    // Ground-truth dataset is seeded automatically on API startup/public config
  });
  it('formats Indian Rupee CTC and LPA figures accurately', () => {
    expect(formatInr(2150000)).toBe('₹21,50,000');
    expect(formatLpa(2150000)).toBe('₹21.50 LPA');
    expect(formatLpaRange(1800000, 2400000)).toBe('₹18.0–24.0 LPA');
  });

  it('computes accurate skill-gap readiness, eligibility rules, and weighted profile completion', () => {
    const profile: StudentProfile = {
      id: 1,
      userId: 1,
      fullName: 'Aarav Kulkarni',
      email: 'aarav.deshmukh@demo.placify.local',
      avatarUrl: null,
      rollNumber: 'SYN27CSE001',
      department: 'CSE',
      graduationYear: 2027,
      cgpa: 9.18,
      tenthPercentage: 92,
      twelfthPercentage: 91,
      activeBacklogs: 0,
      academicVerificationStatus: 'verified',
      openDiscrepancyCount: 0,
      verificationSource: 'college_ledger',
      skills: ['TypeScript', 'PostgreSQL', 'Node.js', 'React'],
      resumeUrl: 'https://demo.placify.local/resumes/syn27cse001.pdf',
      transcriptUrl: 'https://demo.placify.local/transcripts/syn27cse001.pdf',
      isEligible: true,
      phone: '+91 90000 00000',
      bio: 'Final-year CSE engineer focused on distributed systems.',
      updatedAt: '2026-11-16T00:00:00.000Z',
    };

    const verifiedProject: StudentProjectRecord = {
      id: 10,
      studentId: 1,
      title: 'Campus Event Scheduler',
      role: 'Backend Lead',
      techStack: ['Redis', 'Docker'],
      summary: 'Distributed event platform',
      impactMetric: null,
      repoUrl: null,
      liveUrl: null,
      verificationStatus: 'verified',
      verifiedByName: 'Kavita Hegde',
      verificationNote: 'Verified',
      verifiedAt: '2026-11-16T00:00:00.000Z',
      createdAt: '2026-11-16T00:00:00.000Z',
      updatedAt: '2026-11-16T00:00:00.000Z',
    };

    const drive: PlacementDrive = {
      id: 1,
      companyId: 1,
      companyName: 'Infosys',
      roleTitle: 'Specialist Programmer - L1',
      location: 'Bengaluru',
      workMode: 'hybrid',
      packageMin: 1100000,
      packageMax: 1100000,
      currency: 'INR',
      minCgpa: 8.0,
      eligibleDepartments: ['CSE'],
      deadline: '2027-06-30T00:00:00.000Z',
      status: 'open',
      description: 'Specialist engineering track',
      ctcBreakdown: null,
      requiredSkills: ['TypeScript', 'PostgreSQL', 'Distributed Systems'],
      preferredSkills: ['Redis', 'Kafka'],
      selectionRounds: [],
      eligibilityRules: {
        minCgpa: 8.0,
        minTenthPercent: 60,
        minTwelfthPercent: 60,
        maxBacklogs: 0,
        allowedDepartments: ['CSE'],
        allowedGraduationYears: [2027],
        minVerifiedProjects: 1,
        requiredSkills: ['TypeScript', 'PostgreSQL', 'Distributed Systems'],
      },
      backlogPolicy: 'Zero active backlogs',
      bondDetails: 'No bond',
      createdAt: '2026-11-16T00:00:00.000Z',
    };

    const analysis = computeSkillGapAnalysis({
      profile,
      projects: [verifiedProject],
      achievements: [],
      drive,
    });

    expect(analysis.cgpaEligible).toBe(true);
    expect(analysis.departmentEligible).toBe(true);
    expect(analysis.backlogsEligible).toBe(true);
    expect(analysis.matchedRequiredSkills).toEqual(['TypeScript', 'PostgreSQL']);
    expect(analysis.missingRequiredSkills).toEqual(['Distributed Systems']);
    expect(analysis.matchedPreferredSkills).toEqual(['Redis']);
    expect(analysis.missingPreferredSkills).toEqual(['Kafka']);
    expect(analysis.verifiedProjectsCount).toBe(1);
    expect(analysis.readinessPercent).toBe(71);

    const eligibleEval = evaluateStudentDriveEligibility({
      profile,
      studentSkillsAndStack: [...profile.skills, ...verifiedProject.techStack],
      verifiedProjectsCount: 1,
      drive,
    });
    expect(eligibleEval.eligible).toBe(true);
    expect(eligibleEval.failedRules).toEqual([]);
    expect(eligibleEval.matchScore).toBeGreaterThan(60);

    const backlogStudent: StudentProfile = { ...profile, activeBacklogs: 1, cgpa: 7.2 };
    const blockedEval = evaluateStudentDriveEligibility({
      profile: backlogStudent,
      studentSkillsAndStack: profile.skills,
      verifiedProjectsCount: 0,
      drive,
    });
    expect(blockedEval.eligible).toBe(false);
    expect(blockedEval.failedRules.length).toBe(3);

    const partialCompletion = computeProfileCompletion(profile, 1, 0);
    expect(partialCompletion.percentage).toBe(85);
    expect(partialCompletion.completedCount).toBe(4);
    expect(computeProfileCompletion(profile, 1, 1).percentage).toBe(100);
  });

  it('escapes RFC-4180 CSV cells safely and broadcasts SSE drive events to active subscribers', () => {
    expect(escapeCsvCell('Infosys, India')).toBe('"Infosys, India"');
    expect(escapeCsvCell('Quote "test"')).toBe('"Quote ""test"""');
    expect(escapeCsvCell(null)).toBe('');

    const written: string[] = [];
    const mockRes = {
      writableEnded: false,
      write: vi.fn((chunk: string) => {
        written.push(chunk);
        return true;
      }),
    } as unknown as Response;

    const unregister = registerDriveSseClient(mockRes);
    expect(getConnectedSseClientCount()).toBeGreaterThanOrEqual(1);

    broadcastDriveEvent({
      type: 'drive:created',
      timestamp: '2026-11-16T12:00:00.000Z',
      drive: {
        id: 99,
        companyId: 1,
        companyName: 'Infosys',
        roleTitle: 'System Engineer',
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 360000,
        packageMax: 1100000,
        currency: 'INR',
        minCgpa: 7.5,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        status: 'open',
        description: 'Live SSE broadcast test role',
        ctcBreakdown: null,
        requiredSkills: ['TypeScript'],
        preferredSkills: [],
        selectionRounds: [],
        backlogPolicy: 'None',
        bondDetails: 'None',
        createdAt: '2026-11-16T12:00:00.000Z',
      },
    });

    expect(written[0]).toContain('event: drive:created');
    expect(written[0]).toContain('"Infosys"');
    unregister();
  });

  it('hashes and verifies per-user passwords using scrypt timing-safe comparison', () => {
    const hash = hashPassword('Student@2027');
    expect(verifyPassword('Student@2027', hash)).toBe(true);
    expect(verifyPassword('WrongPass@2027', hash)).toBe(false);
    expect(verifyPassword('Student@2027', null)).toBe(false);
    expect(verifyPassword('Student@2027', 'malformed-hash')).toBe(false);
  });

  it('formats standard API error envelopes across AppError subclasses', () => {
    const errors = [
      new BadRequestError('Invalid field'),
      new UnauthorizedError(),
      new ForbiddenError(),
      new NotFoundError(),
      new ConflictError('Duplicate entry'),
    ];
    for (const err of errors) {
      const env = err.toEnvelope('/api/test');
      expect(env.statusCode).toBe(err.statusCode);
      expect(env.path).toBe('/api/test');
      expect(env.timestamp).toBeTruthy();
    }
  });

  it('signs and verifies HMAC session tokens while rejecting tampered payloads', () => {
    const token = signSessionToken('placify-gt-recruiter-infosys', 'recruiter');
    const verified = verifySessionToken(token);
    expect(verified).toEqual({ uid: 'placify-gt-recruiter-infosys', role: 'recruiter' });

    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifySessionToken(tampered)).toBeNull();
    expect(verifySessionToken('malformed')).toBeNull();
  });

  it('serves /health, /api/health, rejects unauthenticated endpoints, and returns 404 JSON', async () => {
    const app = createApp();

    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('ok');

    const apiHealth = await request(app).get('/api/health');
    expect(apiHealth.status).toBe(200);
    expect(apiHealth.body.service).toBe('placify-api');
    expect(apiHealth.body.database?.connected).toBe(true);
    expect(apiHealth.body.auth?.passwordAuthEnabled).toBe(true);
    expect(typeof apiHealth.body.ai?.guidanceBotConfigured).toBe('boolean');

    const unauthMe = await request(app).get('/api/auth/me');
    expect(unauthMe.status).toBe(401);

    const unauthTalent = await request(app).get('/api/talent');
    expect(unauthTalent.status).toBe(401);

    const unauthEvents = await request(app).get('/api/events/drives');
    expect(unauthEvents.status).toBe(401);

    const notFound = await request(app).get('/api/does-not-exist');
    expect(notFound.status).toBe(404);
    expect(notFound.body.statusCode).toBe(404);
    expect(notFound.body.error).toBe('Not Found');

    const unauthGuidance = await request(app).get('/api/guidance/context');
    expect(unauthGuidance.status).toBe(401);
  });

  it('seeds the synthetic campus dataset on public config and authenticates seeded admin persona without demoMode gating', async () => {
    const app = createApp();
    const publicRes = await request(app).get('/api/platform/public');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body).not.toHaveProperty('demoMode');
    expect(typeof publicRes.body.enableGuidanceBot).toBe('boolean');
    expect(typeof publicRes.body.enableStudentSelfSignup).toBe('boolean');

    const userCount = await db.select({ cnt: sql<number>`count(*)::int` }).from(users);
    expect(userCount[0]?.cnt).toBeGreaterThan(0);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');
    expect(adminLogin.body.user.fullName).toBe('Dr. Arvind Deshpande');
  });

  it('supports bare synthetic USN login, local HTTP cookies under production mode, drive bookmarks, and guidance sessions', async () => {
    const app = createApp();
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const publicRes = await request(app).get('/api/platform/public');
      expect(publicRes.status).toBe(200);

      const bareUsnRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'SYN27CSE001', password: 'Student@2027' });
      expect(bareUsnRes.status).toBe(200);
      expect(bareUsnRes.body.user.email).toBe('aarav.deshmukh@demo.placify.local');

      const setCookie = bareUsnRes.headers['set-cookie']?.[0] ?? '';
      expect(setCookie).toContain('cf_session=');
      expect(setCookie).not.toContain('; Secure');

      const token = bareUsnRes.body.sessionToken as string;

      const drivesBefore = await request(app)
        .get('/api/drives')
        .set('Authorization', `Bearer ${token}`);
      expect(drivesBefore.status).toBe(200);
      const openDrive = (drivesBefore.body.items as Array<{ id: number; status: string }>).find(
        (d) => d.status === 'open',
      );
      expect(openDrive).toBeDefined();
      const targetDriveId = openDrive!.id;

      const bookmarkAdd = await request(app)
        .post(`/api/drives/${targetDriveId}/bookmark`)
        .set('Authorization', `Bearer ${token}`);
      expect(bookmarkAdd.status).toBe(200);
      expect(bookmarkAdd.body).toEqual({ driveId: targetDriveId, bookmarked: true });

      const drivesList = await request(app)
        .get('/api/drives')
        .set('Authorization', `Bearer ${token}`);
      expect(drivesList.status).toBe(200);
      const bookmarkedDrive = (drivesList.body.items as Array<{ id: number; isBookmarked?: boolean }>).find(
        (d) => d.id === targetDriveId,
      );
      expect(bookmarkedDrive?.isBookmarked).toBe(true);

      const bookmarkRemove = await request(app)
        .delete(`/api/drives/${targetDriveId}/bookmark`)
        .set('Authorization', `Bearer ${token}`);
      expect(bookmarkRemove.status).toBe(200);
      expect(bookmarkRemove.body).toEqual({ driveId: targetDriveId, bookmarked: false });

      const sessionsList = await request(app)
        .get('/api/guidance/sessions')
        .set('Authorization', `Bearer ${token}`);
      expect(sessionsList.status).toBe(200);
      expect(Array.isArray(sessionsList.body.items)).toBe(true);

      const missingSession = await request(app)
        .delete('/api/guidance/sessions/99999')
        .set('Authorization', `Bearer ${token}`);
      expect(missingSession.status).toBe(404);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('enforces RBAC on /api/guidance/* and loads real student skills, achievements, and drive JDs', async () => {
    const app = createApp();

    const studentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.deshmukh@demo.placify.local', password: 'Student@2027' });
    expect(studentLogin.status).toBe(200);
    const studentToken = studentLogin.body.sessionToken as string;

    const studentContext = await request(app)
      .get('/api/guidance/context')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentContext.status).toBe(200);
    expect(studentContext.body.student?.rollNumber).toBe('SYN27CSE001');
    expect(studentContext.body.student?.skills?.length).toBeGreaterThan(0);
    expect(studentContext.body.student?.achievements?.length).toBeGreaterThan(0);
    expect(studentContext.body.drives?.length).toBeGreaterThan(0);
    expect(studentContext.body.cohortStudents).toEqual([]);

    const recruiterLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'neha.sharma@demo.placify.local', password: 'Infosys@2027' });
    expect(recruiterLogin.status).toBe(200);
    const recruiterToken = recruiterLogin.body.sessionToken as string;

    const recruiterDenied = await request(app)
      .get('/api/guidance/context')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(recruiterDenied.status).toBe(403);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.sessionToken as string;

    const adminDenied = await request(app)
      .post('/api/guidance/chat')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Help' });
    expect(adminDenied.status).toBe(403);

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    expect(staffLogin.status).toBe(200);
    const staffToken = staffLogin.body.sessionToken as string;

    const staffDeniedGuidance = await request(app)
      .get('/api/guidance/context')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffDeniedGuidance.status).toBe(403);

    const previousKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const missingKeyRes = await request(app)
        .post('/api/guidance/chat')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ message: 'Evaluate my fit for Infosys', driveId: 1 });
      expect(missingKeyRes.status).toBe(503);
      expect(missingKeyRes.body.message).toContain('Settings > Secrets');
    } finally {
      if (previousKey !== undefined) {
        process.env.GEMINI_API_KEY = previousKey;
      }
    }
  });

  it('parses college USNs and synthetic USNs with branch department and graduationYear', () => {
    const synCse = parseStudentUsn('SYN27CSE001');
    expect(synCse).not.toBeNull();
    expect(synCse?.department).toBe('CSE');
    expect(synCse?.graduationYear).toBe(2027);
    expect(synCse?.email).toBe('syn27cse001@demo.placify.local');

    const cse = parseStudentUsn('01FE23BCS001');
    expect(cse).not.toBeNull();
    expect(cse?.department).toBe('Computer Science & Engineering');
    expect(cse?.admissionYear).toBe(2023);
    expect(cse?.graduationYear).toBe(2026);
    expect(cse?.email).toBe('01fe23bcs001@kletech.ac.in');

    const bds = parseStudentUsn('01fe23bds007@kletech.ac.in');
    expect(bds).not.toBeNull();
    expect(bds?.department).toBe('Data Science & AI');
    expect(bds?.graduationYear).toBe(2026);
  });

  it('verifies ground-truth seed integrity (84 drives, 3,740 offers, zero officer name reuse), roster scoping, 48-company analytics, and student campusTrends', async () => {
    const app = createApp();

    const report = await verifyGroundTruthSeedInDb();
    expect(report.totalDrives).toBe(84);
    expect(report.totalOffers).toBe(3740);
    expect(report.allMatched).toBe(true);
    expect(report.officerNameReuseCount).toBe(0);
    expect(report.studentsWithMultipleAcceptedFullTimeOffers).toBe(0);
    expect(report.internshipFullTimeLeakCount).toBe(0);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.sessionToken as string;

    const adminRoster = await request(app)
      .get('/api/roster/placements')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRoster.status).toBe(200);
    expect(adminRoster.body.summary.totalStudents).toBeGreaterThanOrEqual(300);
    expect(adminRoster.body.summary.placedCount).toBeGreaterThan(50);
    expect(adminRoster.body.summary.totalApplications).toBeGreaterThan(50);
    expect(adminRoster.body.items.length).toBeGreaterThanOrEqual(300);

    const demoCseItem = (
      adminRoster.body.items as Array<{
        rollNumber: string;
        applications: unknown[];
        offers: unknown[];
      }>
    ).find((item) => item.rollNumber === 'SYN27CSE001');
    expect(demoCseItem).toBeDefined();

    const anyPlacedItem = (
      adminRoster.body.items as Array<{
        rollNumber: string;
        applications: unknown[];
        offers: unknown[];
      }>
    ).find((item) => item.offers.length >= 1 && item.applications.length >= 1);
    expect(anyPlacedItem).toBeDefined();

    const patilLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    expect(patilLogin.status).toBe(200);
    const patilToken = patilLogin.body.sessionToken as string;

    const cseRoster = await request(app)
      .get('/api/roster/placements')
      .set('Authorization', `Bearer ${patilToken}`);
    expect(cseRoster.status).toBe(200);
    expect(cseRoster.body.assignedDepartment).toBe('CSE');
    expect(cseRoster.body.items.length).toBeGreaterThan(0);
    for (const row of cseRoster.body.items as Array<{ department: string }>) {
      expect(row.department).toBe('CSE');
    }

    const cseCsv = await request(app)
      .get('/api/roster/placements/export')
      .set('Authorization', `Bearer ${patilToken}`);
    expect(cseCsv.status).toBe(200);
    expect(cseCsv.headers['content-type']).toContain('text/csv');
    expect(cseCsv.text).toContain('USN,StudentName,Email');
    expect(cseCsv.text).toContain('SYN27CSE001');
    expect(cseCsv.text).not.toContain('SYN27ECE002');

    // Staff can access analytics & see all 48 verified campus companies + NIRF benchmarks
    const analyticsRes = await request(app)
      .get('/api/analytics/past')
      .set('Authorization', `Bearer ${patilToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.companies.length).toBe(48);
    expect(analyticsRes.body.nirfBenchmarks.length).toBeGreaterThanOrEqual(3);
    expect(analyticsRes.body.companySelectionFunnel.length).toBeGreaterThanOrEqual(10);
    const totalFunnelOffers = (
      analyticsRes.body.companySelectionFunnel as Array<{ offersExtended: number }>
    ).reduce((sum, item) => sum + item.offersExtended, 0);
    expect(totalFunnelOffers).toBeGreaterThan(50);

    const recruiterLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'neha.sharma@demo.placify.local', password: 'Infosys@2027' });
    const recruiterToken = recruiterLogin.body.sessionToken as string;
    const recruiterDeniedRoster = await request(app)
      .get('/api/roster/placements')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(recruiterDeniedRoster.status).toBe(403);

    const studentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.deshmukh@demo.placify.local', password: 'Student@2027' });
    const studentToken = studentLogin.body.sessionToken as string;
    const studentDeniedRoster = await request(app)
      .get('/api/roster/placements')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentDeniedRoster.status).toBe(403);

    const drivesForStudent = await request(app)
      .get('/api/drives')
      .set('Authorization', `Bearer ${studentToken}`);
    const openDriveId = (
      drivesForStudent.body.items as Array<{ id: number; status: string }>
    ).find((d) => d.status === 'open')!.id;

    // Bookmark an open Batch 2027 drive and verify student dashboard reflects bookmarkedDrives & campusTrends
    await request(app)
      .post(`/api/drives/${openDriveId}/bookmark`)
      .set('Authorization', `Bearer ${studentToken}`);
    const studentDash = await request(app)
      .get('/api/dashboard/student')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentDash.status).toBe(200);
    expect(
      (studentDash.body.bookmarkedDrives as Array<{ id: number }>).some((d) => d.id === openDriveId),
    ).toBe(true);
    expect(studentDash.body.campusTrends.totalTrackedOffers).toBe(3740);
    expect(studentDash.body.campusTrends.totalDrivesTracked).toBe(84);
    expect(studentDash.body.campusTrends.distinctRecruitersCount).toBe(48);
    expect(studentDash.body.campusTrends.previousRecruitments.length).toBe(84);
    expect(studentDash.body.campusTrends.nirfBenchmarks.length).toBeGreaterThanOrEqual(3);
    expect(studentDash.body.campusTrends.knownConflicts.length).toBeGreaterThanOrEqual(1);
    await request(app)
      .delete(`/api/drives/${openDriveId}/bookmark`)
      .set('Authorization', `Bearer ${studentToken}`);
  });

  it('supports changing account password via POST /api/auth/change-password', async () => {
    const app = createApp();
    const uniqueSuffix = Date.now().toString().slice(-3);
    const tempEmail = `syn27cse8${uniqueSuffix}@demo.placify.local`;

    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Password Test Student',
      email: tempEmail,
      password: 'TempPass@2027',
      role: 'student',
      department: 'CSE',
    });
    expect(regRes.status).toBe(201);
    const token = regRes.body.sessionToken as string;

    const changeRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'TempPass@2027', newPassword: 'UpdatedPass@2027' });
    expect(changeRes.status).toBe(200);
    expect(changeRes.body.success).toBe(true);

    const oldLoginFail = await request(app)
      .post('/api/auth/login')
      .send({ email: tempEmail, password: 'TempPass@2027' });
    expect(oldLoginFail.status).toBe(401);

    const newLoginOk = await request(app)
      .post('/api/auth/login')
      .send({ email: tempEmail, password: 'UpdatedPass@2027' });
    expect(newLoginOk.status).toBe(200);
  });

  it('manages campus placement policies and student waivers with strict admin RBAC and audit logging', async () => {
    const app = createApp();

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.sessionToken as string;

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    const staffToken = staffLogin.body.sessionToken as string;

    const studentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.deshmukh@demo.placify.local', password: 'Student@2027' });
    const studentToken = studentLogin.body.sessionToken as string;

    const recruiterLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'neha.sharma@demo.placify.local', password: 'Infosys@2027' });
    const recruiterToken = recruiterLogin.body.sessionToken as string;

    // Non-admin roles can read /api/policy but cannot manage policy or view /api/policy/admin
    expect(
      (await request(app).get('/api/policy').set('Authorization', `Bearer ${studentToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/policy/admin').set('Authorization', `Bearer ${staffToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/policy/admin').set('Authorization', `Bearer ${recruiterToken}`)).status,
    ).toBe(403);

    const overviewRes = await request(app)
      .get('/api/policy/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.impactStats.totalStudents).toBeGreaterThanOrEqual(300);
    expect(overviewRes.body.students.length).toBeGreaterThanOrEqual(300);

    const originalPolicy = overviewRes.body.policy as {
      standardMaxInr: number;
      dreamMinInr: number;
      superDreamMinInr: number;
      maxActiveApplications: number;
      upgradeMultiplier: number;
      allowDreamUpgradeFromStandard: boolean;
      allowSuperDreamUpgradeFromDream: boolean;
      lockOnSuperDream: boolean;
    };

    const staffPatchDenied = await request(app)
      .patch('/api/policy')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        ...originalPolicy,
        maxActiveApplications: 6,
      });
    expect(staffPatchDenied.status).toBe(403);

    let grantedWaiverId: number | null = null;
    try {
      const patchRes = await request(app)
        .patch('/api/policy')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          standardMaxInr: originalPolicy.standardMaxInr,
          dreamMinInr: originalPolicy.dreamMinInr,
          superDreamMinInr: originalPolicy.superDreamMinInr,
          maxActiveApplications: 6,
          upgradeMultiplier: 1.5,
          allowDreamUpgradeFromStandard: true,
          allowSuperDreamUpgradeFromDream: true,
          lockOnSuperDream: true,
        });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.maxActiveApplications).toBe(6);
      expect(patchRes.body.upgradeMultiplier).toBe(1.5);

      const targetStudentId = (overviewRes.body.students as Array<{ id: number }>)[0]?.id ?? 1;
      const waiverCreateRes = await request(app)
        .post('/api/policy/waivers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          studentId: targetStudentId,
          extraApplicationsAllowed: 2,
          allowUpgradeBypass: false,
          reason: 'Approved additional drive slots for capstone leadership.',
        });
      expect(waiverCreateRes.status).toBe(201);
      expect(waiverCreateRes.body.isActive).toBe(true);
      grantedWaiverId = waiverCreateRes.body.id as number;

      const waiverRevokeRes = await request(app)
        .delete(`/api/policy/waivers/${grantedWaiverId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(waiverRevokeRes.status).toBe(200);
      expect(waiverRevokeRes.body.isActive).toBe(false);
      grantedWaiverId = null;

      const auditRes = await request(app)
        .get('/api/audit-logs?page=1&pageSize=25')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditRes.status).toBe(200);
      const actions = (auditRes.body.items as Array<{ action: string }>).map((a) => a.action);
      expect(actions).toContain('PLACEMENT_POLICY_UPDATED');
      expect(actions).toContain('POLICY_WAIVER_GRANTED');
      expect(actions).toContain('POLICY_WAIVER_REVOKED');
    } finally {
      if (grantedWaiverId !== null) {
        await request(app)
          .delete(`/api/policy/waivers/${grantedWaiverId}`)
          .set('Authorization', `Bearer ${adminToken}`);
      }
      await request(app)
        .patch('/api/policy')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          standardMaxInr: originalPolicy.standardMaxInr,
          dreamMinInr: originalPolicy.dreamMinInr,
          superDreamMinInr: originalPolicy.superDreamMinInr,
          maxActiveApplications: originalPolicy.maxActiveApplications,
          upgradeMultiplier: originalPolicy.upgradeMultiplier,
          allowDreamUpgradeFromStandard: originalPolicy.allowDreamUpgradeFromStandard,
          allowSuperDreamUpgradeFromDream: originalPolicy.allowSuperDreamUpgradeFromDream,
          lockOnSuperDream: originalPolicy.lockOnSuperDream,
        });
    }
  });

  it('enforces application caps, internship non-locking, waiver slot overrides, tiered offer upgrade rules, and Super-Dream locks', async () => {
    const app = createApp();

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    const adminToken = adminLogin.body.sessionToken as string;

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    const staffToken = staffLogin.body.sessionToken as string;

    // Register a fresh CSE student so cohort fixture counts stay deterministic
    const suffix = Date.now().toString().slice(-3);
    const freshEmail = `syn27cse7${suffix}@demo.placify.local`;
    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Policy Integration Student',
      email: freshEmail,
      password: 'PolicyUser@2027',
      role: 'student',
      department: 'CSE',
    });
    expect(regRes.status).toBe(201);
    const studentToken = regRes.body.sessionToken as string;

    // Boost CGPA and skills so open CSE drives are academically eligible
    const profilePatch = await request(app)
      .patch('/api/students/me/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        cgpa: 9.4,
        activeBacklogs: 0,
        skills: ['TypeScript', 'PostgreSQL', 'Python', 'React', 'Node.js', 'Go', 'Kubernetes', 'Docker', 'Java', 'Distributed Systems'],
      });
    expect(profilePatch.status).toBe(200);
    const freshStudentId = profilePatch.body.id as number;

    // Staff (Faculty Verifier) cannot publish drives; Admin & Recruiter publish drives
    const staffDriveDenied = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        companyName: 'Infosys',
        roleTitle: `Blocked Staff Drive ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 750000,
        packageMax: 900000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Faculty verifiers should not have drive creation access.',
        requiredSkills: ['TypeScript'],
      });
    expect(staffDriveDenied.status).toBe(403);

    // Publish an Internship drive (0 CTC / type=internship), Standard (9 LPA), Dream (11 LPA), Super-Dream (24 LPA), and Follow-up Super-Dream (30 LPA)
    const internDriveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        companyName: 'Texas Instruments',
        roleTitle: `Layout Intern ${suffix}`,
        location: 'Bengaluru',
        workMode: 'onsite',
        packageMin: 0,
        packageMax: 0,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'type=internship; stipend_inr_per_month=45000; source=synthetic',
        requiredSkills: ['TypeScript'],
      });
    expect(internDriveRes.status).toBe(201);
    const internDriveId = internDriveRes.body.id as number;

    const stdDriveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        companyName: 'Infosys',
        roleTitle: `Standard SWE ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 750000,
        packageMax: 900000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Campus graduate engineering cohort for core product delivery.',
        requiredSkills: ['TypeScript'],
      });
    expect(stdDriveRes.status).toBe(201);
    const stdDriveId = stdDriveRes.body.id as number;

    const dreamDriveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        companyName: 'Bosch',
        roleTitle: `Dream SDE ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 1000000,
        packageMax: 1100000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Dream tier engineering track for distributed systems teams.',
        requiredSkills: ['TypeScript'],
      });
    expect(dreamDriveRes.status).toBe(201);
    const dreamDriveId = dreamDriveRes.body.id as number;

    const superDriveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        companyName: 'Amazon',
        roleTitle: `Super-Dream Architect ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 2200000,
        packageMax: 2400000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Super-Dream systems engineering role.',
        requiredSkills: ['TypeScript'],
      });
    expect(superDriveRes.status).toBe(201);
    const superDriveId = superDriveRes.body.id as number;

    const extraDriveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        companyName: 'Akamai',
        roleTitle: `Cloud Platform SWE ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 2600000,
        packageMax: 3000000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Follow-up Super-Dream role to confirm campus policy lock.',
        requiredSkills: ['TypeScript'],
      });
    expect(extraDriveRes.status).toBe(201);
    const extraDriveId = extraDriveRes.body.id as number;

    // Verify accepting an Internship offer does NOT lock full-time eligibility
    const internApp = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        driveId: internDriveId,
        coverNote: 'Interested in summer internship selection track.',
      });
    expect(internApp.status).toBe(201);
    const internOffer = await request(app)
      .post('/api/offers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        applicationId: internApp.body.id,
        packageAmount: 0,
        joiningDate: '2027-01-15',
        location: 'Bengaluru',
      });
    expect(internOffer.status).toBe(201);
    expect(internOffer.body.letterReference).toContain('type=internship');
    const acceptIntern = await request(app)
      .patch(`/api/offers/${internOffer.body.id}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'accepted' });
    expect(acceptIntern.status).toBe(200);

    const dashAfterIntern = await request(app)
      .get('/api/dashboard/student')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(dashAfterIntern.body.policySnapshot.currentTier).toBe('unplaced');
    expect(dashAfterIntern.body.policySnapshot.isLockedBySuperDream).toBe(false);

    const overviewBefore = await request(app)
      .get('/api/policy/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    const originalPolicy = overviewBefore.body.policy;

    let createdWaiverId: number | null = null;
    try {
      // Lower cap temporarily to 3 (internApp + stdApp + dreamApp = 3) to verify cap blocking & waiver unlock
      await request(app)
        .patch('/api/policy')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          standardMaxInr: originalPolicy.standardMaxInr,
          dreamMinInr: originalPolicy.dreamMinInr,
          superDreamMinInr: originalPolicy.superDreamMinInr,
          maxActiveApplications: 3,
          upgradeMultiplier: originalPolicy.upgradeMultiplier,
          allowDreamUpgradeFromStandard: true,
          allowSuperDreamUpgradeFromDream: true,
          lockOnSuperDream: true,
        });

      const app1 = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          driveId: stdDriveId,
          coverNote: 'Strong TypeScript and PostgreSQL systems background for Standard SWE.',
        });
      expect(app1.status).toBe(201);
      const app1Id = app1.body.id as number;

      const app2 = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          driveId: dreamDriveId,
          coverNote: 'Built scalable distributed systems and real-time analytics.',
        });
      expect(app2.status).toBe(201);
      const app2Id = app2.body.id as number;

      // 4th application must be rejected because active cap = 3
      const blockedCap = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          driveId: superDriveId,
          coverNote: 'Applying for Super-Dream systems architect role.',
        });
      expect(blockedCap.status).toBe(400);
      expect(blockedCap.body.message).toContain('Active application cap reached');

      // Grant +2 waiver -> 4th application allowed, then test offer upgrade rules
      const waiverRes = await request(app)
        .post('/api/policy/waivers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          studentId: freshStudentId,
          extraApplicationsAllowed: 2,
          allowUpgradeBypass: false,
          reason: 'Extra application slots approved for multi-track verification.',
        });
      expect(waiverRes.status).toBe(201);
      createdWaiverId = waiverRes.body.id as number;

      // Issue and accept 9.0 LPA Standard offer on app1
      const stdOffer = await request(app)
        .post('/api/offers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          applicationId: app1Id,
          packageAmount: 900000,
          joiningDate: '2027-07-01',
          location: 'Bengaluru',
        });
      expect(stdOffer.status).toBe(201);

      const acceptStd = await request(app)
        .patch(`/api/offers/${stdOffer.body.id}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ status: 'accepted' });
      expect(acceptStd.status).toBe(200);

      // Issue 11.0 LPA Dream offer on app2 (< 1.40 * 9.0 LPA = 12.6 LPA) -> accept blocked!
      const dreamOffer = await request(app)
        .post('/api/offers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          applicationId: app2Id,
          packageAmount: 1100000,
          joiningDate: '2027-07-01',
          location: 'Bengaluru',
        });
      expect(dreamOffer.status).toBe(201);

      const acceptBlockedDream = await request(app)
        .patch(`/api/offers/${dreamOffer.body.id}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ status: 'accepted' });
      expect(acceptBlockedDream.status).toBe(400);
      expect(acceptBlockedDream.body.message).toContain('upgrade policy');

      // Apply & accept Super-Dream (24 LPA) -> then confirm Super-Dream lock blocks further drives
      const app3 = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          driveId: superDriveId,
          coverNote: 'Super-Dream upgrade candidate with strong distributed systems skills.',
        });
      expect(app3.status).toBe(201);

      const superOffer = await request(app)
        .post('/api/offers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          applicationId: app3.body.id,
          packageAmount: 2400000,
          joiningDate: '2027-07-01',
          location: 'Bengaluru',
        });
      expect(superOffer.status).toBe(201);
      expect(superOffer.body.upgradeDelta?.meetsUpgradeRule).toBe(true);
      expect(superOffer.body.upgradeDelta?.blocksFutureApplications).toBe(true);

      const acceptSuper = await request(app)
        .patch(`/api/offers/${superOffer.body.id}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ status: 'accepted' });
      expect(acceptSuper.status).toBe(200);

      // Verify student dashboard policySnapshot & GET /api/drives policyCheck reflect Super-Dream lock
      const dashRes = await request(app)
        .get('/api/dashboard/student')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(dashRes.status).toBe(200);
      expect(dashRes.body.policySnapshot.isLockedBySuperDream).toBe(true);
      expect(dashRes.body.policySnapshot.currentTier).toBe('super_dream');

      const drivesForLocked = await request(app)
        .get('/api/drives')
        .set('Authorization', `Bearer ${studentToken}`);
      const lockedDriveEntry = (
        drivesForLocked.body.items as Array<{
          id: number;
          policyCheck?: { allowed: boolean; reasons: string[] };
        }>
      ).find((d) => d.id === extraDriveId);
      expect(lockedDriveEntry?.policyCheck?.allowed).toBe(false);
      expect(lockedDriveEntry?.policyCheck?.reasons[0]).toContain('Super-Dream lock active');

      // Attempting another eligible open CSE drive while Super-Dream locked fails with policy lock message
      const extraDrive = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          driveId: extraDriveId,
          coverNote: 'Testing Super-Dream lock enforcement on subsequent drive.',
        });
      expect(extraDrive.status).toBe(400);
      expect(extraDrive.body.message).toContain('Super-Dream lock active');
    } finally {
      if (createdWaiverId !== null) {
        await request(app)
          .delete(`/api/policy/waivers/${createdWaiverId}`)
          .set('Authorization', `Bearer ${adminToken}`);
      }
      await request(app)
        .patch('/api/policy')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          standardMaxInr: originalPolicy.standardMaxInr,
          dreamMinInr: originalPolicy.dreamMinInr,
          superDreamMinInr: originalPolicy.superDreamMinInr,
          maxActiveApplications: originalPolicy.maxActiveApplications,
          upgradeMultiplier: originalPolicy.upgradeMultiplier,
          allowDreamUpgradeFromStandard: originalPolicy.allowDreamUpgradeFromStandard,
          allowSuperDreamUpgradeFromDream: originalPolicy.allowSuperDreamUpgradeFromDream,
          lockOnSuperDream: originalPolicy.lockOnSuperDream,
        });
    }
  });

  it('supports scoped bulk status transitions, staggered interview scheduling, bulk offers, bulk verifications, talent filters, and selected CSV export', async () => {
    const app = createApp();
    const suffix = Date.now().toString().slice(-4);

    const recruiterLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'neha.sharma@demo.placify.local', password: 'Infosys@2027' });
    expect(recruiterLogin.status).toBe(200);
    const recruiterToken = recruiterLogin.body.sessionToken as string;

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    expect(staffLogin.status).toBe(200);
    const staffToken = staffLogin.body.sessionToken as string;

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    const adminToken = adminLogin.body.sessionToken as string;

    const tiLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'vikram.nair@demo.placify.local', password: 'Texas@2027' });
    expect(tiLogin.status).toBe(200);
    const tiToken = tiLogin.body.sessionToken as string;

    const staffAppsDenied = await request(app)
      .get('/api/applications?page=1&pageSize=20')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffAppsDenied.status).toBe(403);

    // Create fresh Infosys & Texas Instruments drives + fresh CSE student applications so bulkOffer never collides with seeded 3,740 offers
    const freshInfosysDrive = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        companyName: 'Infosys',
        roleTitle: `Bulk Ops Engineer ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 700000,
        packageMax: 1100000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Fresh Batch 2027 drive for bulk pipeline verification.',
        requiredSkills: ['TypeScript'],
      });
    expect(freshInfosysDrive.status).toBe(201);
    const infosysTestDriveId = freshInfosysDrive.body.id as number;

    const freshTiDrive = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${tiToken}`)
      .send({
        companyName: 'Texas Instruments',
        roleTitle: `Analog Test Engineer ${suffix}`,
        location: 'Bengaluru',
        workMode: 'onsite',
        packageMin: 1800000,
        packageMax: 1800000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Out-of-scope TI drive for recruiter scope checks.',
        requiredSkills: ['TypeScript'],
      });
    expect(freshTiDrive.status).toBe(201);
    const tiTestDriveId = freshTiDrive.body.id as number;

    const bulkStudents: string[] = [];
    for (let idx = 1; idx <= 2; idx += 1) {
      const reg = await request(app).post('/api/auth/register').send({
        fullName: `Bulk Candidate ${idx}`,
        email: `syn27cse6${suffix.slice(-2)}${idx}@demo.placify.local`,
        password: 'BulkUser@2027',
        role: 'student',
        department: 'CSE',
      });
      expect(reg.status).toBe(201);
      const tok = reg.body.sessionToken as string;
      await request(app)
        .patch('/api/students/me/profile')
        .set('Authorization', `Bearer ${tok}`)
        .send({ cgpa: 8.6, activeBacklogs: 0, skills: ['TypeScript', 'PostgreSQL'] });
      bulkStudents.push(tok);
    }

    const appInfosys1 = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${bulkStudents[0]!}`)
      .send({ driveId: infosysTestDriveId, coverNote: 'Candidate 1 applying to Infosys bulk test drive.' });
    expect(appInfosys1.status).toBe(201);

    const appInfosys2 = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${bulkStudents[1]!}`)
      .send({ driveId: infosysTestDriveId, coverNote: 'Candidate 2 applying to Infosys bulk test drive.' });
    expect(appInfosys2.status).toBe(201);

    const appTiOutOfScope = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${bulkStudents[0]!}`)
      .send({ driveId: tiTestDriveId, coverNote: 'Candidate 1 applying to TI drive for scope test.' });
    expect(appTiOutOfScope.status).toBe(201);

    const freshAppIds = [appInfosys1.body.id as number, appInfosys2.body.id as number];
    const nonInfosysAppId = appTiOutOfScope.body.id as number;

    // Recruiter bulk-status with 1 in-scope Infosys app + 1 out-of-scope TI app -> partial success
    const bulkStatusRes = await request(app)
      .post('/api/applications/bulk-status')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationIds: [freshAppIds[0]!, nonInfosysAppId],
        status: 'shortlisted',
        staffNotes: 'Batch coding evaluation shortlist.',
      });
    expect(bulkStatusRes.status).toBe(200);
    expect(bulkStatusRes.body.succeededCount).toBe(1);
    expect(bulkStatusRes.body.skippedCount).toBe(1);
    expect(bulkStatusRes.body.skipped[0].reason).toContain('Out of recruiter company scope');

    // 2. Recruiter staggered bulk interview schedule
    const bulkInterviewRes = await request(app)
      .post('/api/interviews/bulk-schedule')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationIds: freshAppIds,
        roundNumber: 2,
        roundTitle: `Bulk Technical Calibration ${suffix}`,
        firstSlotAt: '2027-03-10T10:00:00.000Z',
        durationMinutes: 45,
        gapMinutes: 15,
        mode: 'virtual',
        locationOrLink: 'https://demo.placify.local/meet/infosys-panel',
        interviewerName: 'Panel Lead',
      });
    expect(bulkInterviewRes.status).toBe(201);
    expect(bulkInterviewRes.body.succeededCount).toBe(2);

    const interviewsListRes = await request(app)
      .get('/api/interviews')
      .set('Authorization', `Bearer ${recruiterToken}`);
    const scheduledBatch = (
      interviewsListRes.body.items as Array<{ roundTitle: string; scheduledAt: string }>
    )
      .filter((iv) => iv.roundTitle === `Bulk Technical Calibration ${suffix}`)
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    expect(scheduledBatch.length).toBe(2);
    const diffMs =
      new Date(scheduledBatch[1]!.scheduledAt).getTime() -
      new Date(scheduledBatch[0]!.scheduledAt).getTime();
    expect(diffMs).toBe(60 * 60_000); // 45m + 15m gap = 60m

    // 3. Recruiter can bulk-issue offers strictly within own company drives (skips out-of-scope); Faculty Verifier (staff) is blocked
    const recruiterBulkOfferRes = await request(app)
      .post('/api/offers/bulk-issue')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationIds: [freshAppIds[0]!, nonInfosysAppId],
        packageAmount: 1100000,
        joiningDate: '2027-07-01',
        location: 'Bengaluru',
      });
    expect(recruiterBulkOfferRes.status).toBe(201);
    expect(recruiterBulkOfferRes.body.succeededCount).toBe(1);
    expect(recruiterBulkOfferRes.body.skippedCount).toBe(1);
    expect(recruiterBulkOfferRes.body.skipped[0].reason).toContain('Out of recruiter company scope');

    // Recruiter single offer on out-of-scope company still returns 403
    const recruiterSingleOfferDenied = await request(app)
      .post('/api/offers')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationId: nonInfosysAppId,
        packageAmount: 1950000,
        joiningDate: '2027-07-01',
        location: 'Bengaluru',
      });
    expect(recruiterSingleOfferDenied.status).toBe(403);

    const staffBulkOfferDenied = await request(app)
      .post('/api/offers/bulk-issue')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        applicationIds: [nonInfosysAppId],
        packageAmount: 1550000,
        joiningDate: '2027-07-01',
        location: 'Bengaluru',
      });
    expect(staffBulkOfferDenied.status).toBe(403);

    // 4. Bulk portfolio verification respects CSE staff department scope
    const cseQueue = await request(app)
      .get('/api/verifications')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(cseQueue.status).toBe(200);
    const cseProject = (cseQueue.body.projects as Array<{ id: number }>)[0];
    expect(cseProject).toBeDefined();

    const adminTalent = await request(app)
      .get('/api/talent')
      .set('Authorization', `Bearer ${adminToken}`);
    const nonCseProject = (
      adminTalent.body.items as Array<{
        profile: { department: string };
        projects: Array<{ id: number }>;
      }>
    ).find((d) => d.profile.department !== 'CSE' && d.projects.length > 0)?.projects[0];
    expect(nonCseProject).toBeDefined();

    const bulkVerifyRes = await request(app)
      .post('/api/verifications/bulk')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        items: [
          { itemType: 'project', itemId: cseProject!.id },
          { itemType: 'project', itemId: nonCseProject!.id },
        ],
        verificationStatus: 'verified',
        verificationNote: 'Faculty batch verified for cohort dossier.',
      });
    expect(bulkVerifyRes.status).toBe(200);
    expect(bulkVerifyRes.body.succeededCount).toBe(1);
    expect(bulkVerifyRes.body.skippedCount).toBe(1);
    expect(bulkVerifyRes.body.skipped[0].reason).toContain('Out of department scope');

    // 5. Talent directory eligibilityFilter + selected CSV export
    const unplacedTalentRes = await request(app)
      .get('/api/talent?eligibilityFilter=unplaced')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(unplacedTalentRes.status).toBe(200);
    for (const dossier of unplacedTalentRes.body.items as Array<{
      placementEligibilityFlag?: { tierStatus: string };
    }>) {
      expect(dossier.placementEligibilityFlag?.tierStatus).toBe('unplaced');
    }

    const upgradeTalentRes = await request(app)
      .get('/api/talent?eligibilityFilter=upgrade_eligible')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(upgradeTalentRes.status).toBe(200);
    for (const dossier of upgradeTalentRes.body.items as Array<{
      placementEligibilityFlag?: { eligibleForUpgrade: boolean };
    }>) {
      expect(dossier.placementEligibilityFlag?.eligibleForUpgrade).toBe(true);
    }

    const exportSelectedCsv = await request(app)
      .get(`/api/applications/export.csv?ids=${freshAppIds[0]!}`)
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(exportSelectedCsv.status).toBe(200);
    expect(exportSelectedCsv.headers['content-type']).toContain('text/csv');
    const csvLines = exportSelectedCsv.text.trim().split('\n');
    expect(csvLines.length).toBe(2);

    // Confirm audit logs captured batch operations
    const auditLogs = await request(app)
      .get('/api/audit-logs?page=1&pageSize=20')
      .set('Authorization', `Bearer ${adminToken}`);
    const actions = (auditLogs.body.items as Array<{ action: string }>).map((l) => l.action);
    expect(actions).toContain('APPLICATIONS_BULK_UPDATED');
    expect(actions).toContain('INTERVIEWS_BULK_SCHEDULED');
    expect(actions).toContain('OFFERS_BULK_ISSUED');
    expect(actions).toContain('PORTFOLIO_BULK_VERIFIED');
  });

  it('enforces admin approval on staff/recruiter signups, drive edit + 10th/12th cutoffs, PDF uploads, interview conflicts/scorecards, shortlists/invites, offer letters, and announcements', async () => {
    const app = createApp();
    const suffix = Date.now().toString().slice(-4);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    const adminToken = adminLogin.body.sessionToken as string;

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    const staffToken = staffLogin.body.sessionToken as string;

    const recruiterLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'neha.sharma@demo.placify.local', password: 'Infosys@2027' });
    const recruiterToken = recruiterLogin.body.sessionToken as string;

    // 1. Admin approval queue on staff/recruiter signup & admin self-signup block
    const adminSignupBlocked = await request(app).post('/api/auth/register').send({
      fullName: 'Blocked Admin',
      email: `blocked.admin.${suffix}@demo.placify.local`,
      password: 'Password@2027',
      role: 'admin',
    });
    expect(adminSignupBlocked.status).toBe(400);

    const pendingStaffEmail = `pending.staff.${suffix}@demo.placify.local`;
    const pendingReg = await request(app).post('/api/auth/register').send({
      fullName: 'Pending Faculty Coordinator',
      email: pendingStaffEmail,
      password: 'PendingPass@2027',
      role: 'staff',
      department: 'CSE',
    });
    expect(pendingReg.status).toBe(201);
    expect(pendingReg.body.pendingApproval).toBe(true);
    expect(pendingReg.body.sessionToken).toBeUndefined();
    const pendingUserId = pendingReg.body.user.id as number;

    const blockedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: pendingStaffEmail, password: 'PendingPass@2027' });
    expect(blockedLogin.status).toBe(403);

    const approveRes = await request(app)
      .patch(`/api/admin/users/${pendingUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountStatus: 'active',
        assignedDepartment: 'CSE',
        staffTitle: 'CSE Placement Coordinator',
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.accountStatus).toBe('active');

    const approvedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: pendingStaffEmail, password: 'PendingPass@2027' });
    expect(approvedLogin.status).toBe(200);

    // 2. Register student, update 10th/12th marks, upload PDF, and verify drive PATCH + 10th/12th eligibility gate
    const studentEmail = `syn27cse9${suffix.slice(-2)}@demo.placify.local`;
    const studentReg = await request(app).post('/api/auth/register').send({
      fullName: 'Cutoff Check Student',
      email: studentEmail,
      password: 'StudentPass@2027',
      role: 'student',
      department: 'CSE',
    });
    expect(studentReg.status).toBe(201);
    const studentToken = studentReg.body.sessionToken as string;

    const profileRes = await request(app)
      .patch('/api/students/me/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        cgpa: 8.8,
        tenthPercentage: 78,
        twelfthPercentage: 76,
        activeBacklogs: 0,
        skills: ['TypeScript', 'PostgreSQL', 'React'],
      });
    expect(profileRes.status).toBe(200);
    const studentProfileId = profileRes.body.id as number;

    // Upload real PDF bytes and download back as authenticated recruiter
    const samplePdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n').toString(
      'base64',
    );
    const uploadDocRes = await request(app)
      .put('/api/students/me/documents')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        docType: 'resume',
        fileName: 'cutoff_student_resume.pdf',
        mimeType: 'application/pdf',
        contentBase64: samplePdfBase64,
      });
    expect(uploadDocRes.status).toBe(200);
    expect(uploadDocRes.body.fileName).toBe('cutoff_student_resume.pdf');

    // Fresh student defaults to DPDP employerSharingOptIn: false -> recruiter download blocked until opt-in or application
    const downloadBlocked = await request(app)
      .get(`/api/students/${studentProfileId}/documents/resume`)
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(downloadBlocked.status).toBe(403);

    const optInRes = await request(app)
      .post('/api/privacy/consent')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        analyticsOptIn: true,
        employerSharingOptIn: true,
        communicationsOptIn: true,
        aiProcessingOptIn: true,
      });
    expect(optInRes.status).toBe(200);

    const downloadDocRes = await request(app)
      .get(`/api/students/${studentProfileId}/documents/resume`)
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(downloadDocRes.status).toBe(200);
    expect(downloadDocRes.headers['content-type']).toContain('application/pdf');

    // Create drive via Infosys recruiter, edit via PATCH /api/drives/:id to enforce 85% 10th/12th cutoff
    const driveCreateRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        companyName: 'Infosys',
        roleTitle: `Specialist Cutoff SDE ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 1100000,
        packageMax: 1100000,
        minCgpa: 7.5,
        eligibleDepartments: ['CSE'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Distributed engineering cohort.',
        requiredSkills: ['TypeScript'],
      });
    expect(driveCreateRes.status).toBe(201);
    const driveId = driveCreateRes.body.id as number;

    const drivePatchRes = await request(app)
      .patch(`/api/drives/${driveId}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        status: 'closing_soon',
        eligibilityRules: {
          minCgpa: 7.5,
          minTenthPercent: 85,
          minTwelfthPercent: 85,
          maxBacklogs: 0,
          allowedDepartments: ['CSE'],
          allowedGraduationYears: [2027],
          minVerifiedProjects: 0,
          requiredSkills: ['TypeScript'],
        },
      });
    expect(drivePatchRes.status).toBe(200);
    expect(drivePatchRes.body.status).toBe('closing_soon');
    expect(drivePatchRes.body.eligibilityRules?.minTenthPercent).toBe(85);

    const applyBlocked = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        driveId,
        coverNote: 'Strong TypeScript engineering experience across distributed backends.',
      });
    expect(applyBlocked.status).toBe(400);
    expect(applyBlocked.body.message).toContain('10th percentage');

    // Raise student marks to 90%, apply -> succeeds
    await request(app)
      .patch('/api/students/me/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ tenthPercentage: 90, twelfthPercentage: 90 });

    const applyOk = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        driveId,
        coverNote: 'Updated 10th and 12th academic scores and strong TypeScript portfolio.',
      });
    expect(applyOk.status).toBe(201);
    const appId = applyOk.body.id as number;

    // 3. Interview scheduling overlap 409 + allowConflictOverride + reschedule resolution + scorecard
    const ivSlot = '2027-02-22T10:00:00.000Z';
    const iv1 = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationId: appId,
        roundNumber: 1,
        roundTitle: 'Architecture Deep Dive',
        scheduledAt: ivSlot,
        durationMinutes: 60,
        mode: 'virtual',
        locationOrLink: 'https://demo.placify.local/meet/arch-1',
        interviewerName: 'Panel Lead',
      });
    expect(iv1.status).toBe(201);
    const iv1Id = iv1.body.id as number;

    const overlapConflict = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationId: appId,
        roundNumber: 2,
        roundTitle: 'Overlapping Panel',
        scheduledAt: '2027-02-22T10:15:00.000Z',
        durationMinutes: 45,
        mode: 'virtual',
        locationOrLink: 'https://demo.placify.local/meet/arch-2',
        interviewerName: 'Panel Lead',
      });
    expect(overlapConflict.status).toBe(409);
    expect(overlapConflict.body.details.conflicts.length).toBeGreaterThan(0);

    // Student requests reschedule -> Recruiter resolves with new slot -> Records scorecard
    const reqReschedule = await request(app)
      .patch(`/api/interviews/${iv1Id}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        status: 'reschedule_requested',
        notes: 'Academic lab exam clash at 10 AM.',
      });
    expect(reqReschedule.status).toBe(200);
    expect(reqReschedule.body.status).toBe('reschedule_requested');

    const resolveReschedule = await request(app)
      .patch(`/api/interviews/${iv1Id}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        status: 'scheduled',
        scheduledAt: '2027-02-23T11:00:00.000Z',
        notes: 'Moved to Feb 23 morning slot per student request.',
      });
    expect(resolveReschedule.status).toBe(200);
    expect(resolveReschedule.body.status).toBe('scheduled');

    const scorecardRes = await request(app)
      .post(`/api/interviews/${iv1Id}/scorecard`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        technicalScore: 5,
        problemSolvingScore: 5,
        communicationScore: 4,
        overallRecommendation: 'strong_hire',
        feedbackSummary: 'Clean database modeling, strong concurrency reasoning, and articulate design trade-offs.',
        markCompleted: true,
      });
    expect(scorecardRes.status).toBe(201);
    expect(scorecardRes.body.overallRecommendation).toBe('strong_hire');

    // 4. Shortlist toggle, direct invite, student response, recruiter analytics & offer letter
    const shortlistRes = await request(app)
      .post('/api/talent/shortlists/toggle')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ studentId: studentProfileId, note: 'Strong systems interview' });
    expect(shortlistRes.status).toBe(200);
    expect(shortlistRes.body.shortlisted).toBe(true);

    const inviteRes = await request(app)
      .post('/api/invites')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        studentId: studentProfileId,
        driveId,
        message: 'Congratulations on clearing Round 1; please keep your profile updated for final round.',
      });
    expect(inviteRes.status).toBe(201);
    const inviteId = inviteRes.body.id as number;

    const studentInvites = await request(app)
      .get('/api/invites')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentInvites.status).toBe(200);
    expect((studentInvites.body.items as Array<{ id: number }>).some((i) => i.id === inviteId)).toBe(
      true,
    );

    const respondInvite = await request(app)
      .patch(`/api/invites/${inviteId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'accepted' });
    expect(respondInvite.status).toBe(200);
    expect(respondInvite.body.status).toBe('accepted');

    const offerCreate = await request(app)
      .post('/api/offers')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationId: appId,
        packageAmount: 1100000,
        joiningDate: '2027-07-01',
        location: 'Bengaluru',
      });
    expect(offerCreate.status).toBe(201);

    const offerLetter = await request(app)
      .get(`/api/offers/${offerCreate.body.id}`)
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(offerLetter.status).toBe(200);
    expect(offerLetter.body.letterReference).toContain('PLACIFY/2027/OFFER-');

    const recruiterAnalytics = await request(app)
      .get('/api/analytics/past')
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(recruiterAnalytics.status).toBe(200);

    // 5. Targeted announcements + notification center mark-all-read + document delete
    const announceRes = await request(app)
      .post('/api/announcements')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        title: `Infosys Drive Room Update ${suffix}`,
        message: 'All shortlisted CSE candidates report to Block A Seminar Hall 15 minutes early.',
        priority: 'important',
        targetScope: 'department',
        targetDepartment: 'CSE',
        pinned: true,
      });
    expect(announceRes.status).toBe(201);
    expect(announceRes.body.notifiedCount).toBeGreaterThan(0);

    const notifList = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(notifList.status).toBe(200);
    expect(
      (notifList.body.items as Array<{ title: string }>).some((n) =>
        n.title.includes(`Infosys Drive Room Update ${suffix}`),
      ),
    ).toBe(true);

    const markAllRes = await request(app)
      .post('/api/notifications/mark-all-read')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(markAllRes.status).toBe(200);

    const deleteDocRes = await request(app)
      .delete('/api/students/me/documents/resume')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(deleteDocRes.status).toBe(200);
  });

  it('supports Faculty Verifier PDF & academic verification + automatic pending reset, and Admin Platform Studio toggles & UX feedback triage', async () => {
    const app = createApp();
    const suffix = Date.now().toString().slice(-4);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    const adminToken = adminLogin.body.sessionToken as string;

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    const staffToken = staffLogin.body.sessionToken as string;

    const studentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.deshmukh@demo.placify.local', password: 'Student@2027' });
    const studentToken = studentLogin.body.sessionToken as string;

    // 1. Faculty Verifier inspects documents + academic claims and verifies them
    const queueBefore = await request(app)
      .get('/api/verifications')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(queueBefore.status).toBe(200);
    expect(Array.isArray(queueBefore.body.documents)).toBe(true);
    expect(Array.isArray(queueBefore.body.academicClaims)).toBe(true);
    expect(queueBefore.body.documents.length).toBeGreaterThan(0);
    expect(queueBefore.body.academicClaims.length).toBeGreaterThan(0);

    const docClaim = (queueBefore.body.documents as Array<{ id: number; studentId: number }>)[0]!;
    const verifyDocRes = await request(app)
      .patch(`/api/verifications/document/${docClaim.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        verificationStatus: 'verified',
        verificationNote: 'Faculty checked signed PDF against registrar copy.',
      });
    expect(verifyDocRes.status).toBe(200);
    expect(verifyDocRes.body.verificationStatus).toBe('verified');

    const acadClaim =
      (
        queueBefore.body.academicClaims as Array<{
          studentId: number;
          studentRollNumber: string;
          cgpa: number;
          academicVerificationStatus: string;
        }>
      ).find((c) => c.studentRollNumber === 'SYN27CSE001') ??
      queueBefore.body.academicClaims[0]!;
    const verifyAcadRes = await request(app)
      .patch(`/api/verifications/academic/${acadClaim.studentId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        verificationStatus: 'verified',
        verificationNote: 'University marksheet matches 6th-sem ledger.',
      });
    expect(verifyAcadRes.status).toBe(200);
    expect(verifyAcadRes.body.academicVerificationStatus).toBe('verified');

    // Editing CGPA as student resets academicVerificationStatus back to pending
    const origProfileRes = await request(app)
      .get('/api/students/me/profile')
      .set('Authorization', `Bearer ${studentToken}`);
    const origCgpa = origProfileRes.body.cgpa as number;
    const bumpedCgpa = origCgpa >= 9.5 ? Number((origCgpa - 0.1).toFixed(2)) : Number((origCgpa + 0.05).toFixed(2));
    try {
      const editCgpaRes = await request(app)
        .patch('/api/students/me/profile')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ cgpa: bumpedCgpa });
      expect(editCgpaRes.status).toBe(200);
      expect(editCgpaRes.body.academicVerificationStatus).toBe('pending');
    } finally {
      await request(app)
        .patch('/api/students/me/profile')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ cgpa: origCgpa });
    }

    // 2. Platform Studio: non-admins are blocked from /api/platform/studio; admins toggle flags and triage UX feedback
    const staffStudioDenied = await request(app)
      .get('/api/platform/studio')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffStudioDenied.status).toBe(403);

    const publicBefore = await request(app).get('/api/platform/public');
    expect(publicBefore.status).toBe(200);
    expect(typeof publicBefore.body.enableGuidanceBot).toBe('boolean');

    const studioOverview = await request(app)
      .get('/api/platform/studio')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(studioOverview.status).toBe(200);
    expect(studioOverview.body.diagnostics?.dbEngine).toBeTruthy();

    const originalSettings = studioOverview.body.settings as {
      enableGuidanceBot: boolean;
      enableStudentSelfSignup: boolean;
      enableRecruiterInvites: boolean;
      maintenanceBanner: string | null;
    };

    try {
      const toggleOff = await request(app)
        .patch('/api/platform/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          enableGuidanceBot: false,
          enableStudentSelfSignup: false,
          maintenanceBanner: `Scheduled audit window ${suffix}`,
        });
      expect(toggleOff.status).toBe(200);
      expect(toggleOff.body.enableGuidanceBot).toBe(false);
      expect(toggleOff.body.enableStudentSelfSignup).toBe(false);

      // Guidance chat & student signup are gated when disabled
      const gatedGuidance = await request(app)
        .post('/api/guidance/chat')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ message: 'Test guidance while paused' });
      expect(gatedGuidance.status).toBe(403);

      const gatedSignup = await request(app).post('/api/auth/register').send({
        fullName: 'Paused Signup Student',
        email: 'syn27cse998@demo.placify.local',
        password: 'StudentPass@2027',
        role: 'student',
        department: 'CSE',
      });
      expect(gatedSignup.status).toBe(403);

      // Submit UX feedback from student and triage as admin
      const fbCreate = await request(app)
        .post('/api/platform/feedback')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          routePath: '/pipeline',
          category: 'ux_improvement',
          message: `Unified pipeline tabs reduced clicks during interviews ${suffix}.`,
        });
      expect(fbCreate.status).toBe(201);
      const fbId = fbCreate.body.id as number;

      const fbUpdate = await request(app)
        .patch(`/api/platform/feedback/${fbId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: 'planned',
          adminNotes: 'Prioritized for next campus sprint.',
        });
      expect(fbUpdate.status).toBe(200);
      expect(fbUpdate.body.status).toBe('planned');
    } finally {
      await request(app)
        .patch('/api/platform/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          enableGuidanceBot: originalSettings.enableGuidanceBot,
          enableStudentSelfSignup: originalSettings.enableStudentSelfSignup,
          enableRecruiterInvites: originalSettings.enableRecruiterInvites,
          maintenanceBanner: originalSettings.maintenanceBanner,
        });
    }
  });

  it('runs automated college ledger sync, department-scoped discrepancy queue, student self-correction, verification-gated HR roster sign-off/export, and PII-redacted OCR check', async () => {
    const app = createApp();
    const suffix = Date.now().toString().slice(-4);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.sessionToken as string;

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    expect(staffLogin.status).toBe(200);
    const staffToken = staffLogin.body.sessionToken as string;

    const recruiterLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'neha.sharma@demo.placify.local', password: 'Infosys@2027' });
    expect(recruiterLogin.status).toBe(200);
    const recruiterToken = recruiterLogin.body.sessionToken as string;

    const cseStudentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.deshmukh@demo.placify.local', password: 'Student@2027' });
    expect(cseStudentLogin.status).toBe(200);
    const cseStudentToken = cseStudentLogin.body.sessionToken as string;

    const eceStudentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'meera.kulkarni@demo.placify.local', password: 'Student@2027' });
    expect(eceStudentLogin.status).toBe(200);
    const eceStudentToken = eceStudentLogin.body.sessionToken as string;

    const mecStudentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rohan.joshi@demo.placify.local', password: 'Student@2027' });
    expect(mecStudentLogin.status).toBe(200);
    const mecStudentToken = mecStudentLogin.body.sessionToken as string;

    // 1. Strict RBAC: students and recruiters cannot sync ledgers, inspect discrepancies, or view HR roster signoff
    expect(
      (
        await request(app)
          .post('/api/verifications/ledger-sync')
          .set('Authorization', `Bearer ${cseStudentToken}`)
          .send({ adapter: 'mock_erp', batchYear: 2027 })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/verifications/discrepancies')
          .set('Authorization', `Bearer ${recruiterToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/drives/1/hr-roster')
          .set('Authorization', `Bearer ${recruiterToken}`)
      ).status,
    ).toBe(403);

    // 2. Registrar CSV dry-run returns diff preview without mutating DB
    const dryRunRes = await request(app)
      .post('/api/verifications/ledger-sync')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        adapter: 'registrar_csv',
        batchYear: 2027,
        dryRun: true,
        csvText:
          'rollNumber,department,graduationYear,cgpa,tenthPercentage,twelfthPercentage,activeBacklogs\nSYN27CSE001,CSE,2027,8.10,92,91,0',
      });
    expect(dryRunRes.status).toBe(200);
    expect(dryRunRes.body.dryRun).toBe(true);
    expect(dryRunRes.body.syncRun.id).toBe(0);
    expect(dryRunRes.body.syncRun.discrepancyCount).toBeGreaterThanOrEqual(1);

    // 3. Full Mock ERP batch sync auto-verifies SYN27CSE001 and flags SYN27ECE002 & SYN27MEC003
    const syncRes = await request(app)
      .post('/api/verifications/ledger-sync')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ adapter: 'mock_erp', batchYear: 2027, dryRun: false });
    expect(syncRes.status).toBe(201);
    expect(syncRes.body.dryRun).toBe(false);
    expect(syncRes.body.syncRun.id).toBeGreaterThan(0);
    expect(syncRes.body.syncRun.autoVerifiedCount).toBeGreaterThan(100);
    expect(syncRes.body.syncRun.discrepancyCount).toBeGreaterThan(5);

    const cseProfileAfterSync = await request(app)
      .get('/api/students/me/profile')
      .set('Authorization', `Bearer ${cseStudentToken}`);
    expect(cseProfileAfterSync.status).toBe(200);
    expect(cseProfileAfterSync.body.academicVerificationStatus).toBe('verified');
    expect(cseProfileAfterSync.body.openDiscrepancyCount).toBe(0);

    const eceDiscrepanciesRes = await request(app)
      .get('/api/students/me/discrepancies')
      .set('Authorization', `Bearer ${eceStudentToken}`);
    expect(eceDiscrepanciesRes.status).toBe(200);
    const eceOpenDisc = (
      eceDiscrepanciesRes.body.items as Array<{
        id: number;
        fieldName: string;
        status: string;
        ledgerOfficialValue: string;
      }>
    ).find((d) => d.fieldName === 'cgpa' && d.status === 'open');
    expect(eceOpenDisc).toBeDefined();
    const eceDiscId = eceOpenDisc!.id;

    // 4. Department coordinator scoping: CSE coordinator sees only CSE discrepancies and cannot resolve ECE
    const staffQueue = await request(app)
      .get('/api/verifications/discrepancies?status=all')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffQueue.status).toBe(200);
    for (const d of staffQueue.body.discrepancies as Array<{ studentDepartment: string }>) {
      expect(d.studentDepartment).toBe('CSE');
    }

    const crossDeptDenied = await request(app)
      .patch(`/api/verifications/discrepancies/${eceDiscId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ action: 'sync_to_ledger' });
    expect(crossDeptDenied.status).toBe(403);

    // Override without >= 10 char note is rejected
    const shortOverrideDenied = await request(app)
      .patch(`/api/verifications/discrepancies/${eceDiscId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'approve_override', resolutionNote: 'ok' });
    expect(shortOverrideDenied.status).toBe(400);

    // 5. Student self-correction flow: submit_correction -> student_submitted_fix -> accept_ledger -> verified
    const submitFixRes = await request(app)
      .post(`/api/students/me/discrepancies/${eceDiscId}/respond`)
      .set('Authorization', `Bearer ${eceStudentToken}`)
      .send({
        action: 'submit_correction',
        correctedValue: eceOpenDisc!.ledgerOfficialValue,
        explanation: 'Checked 6th-semester provisional grade card and submitted updated CGPA.',
      });
    expect(submitFixRes.status).toBe(200);
    expect(submitFixRes.body.status).toBe('student_submitted_fix');

    const acceptLedgerRes = await request(app)
      .post(`/api/students/me/discrepancies/${eceDiscId}/respond`)
      .set('Authorization', `Bearer ${eceStudentToken}`)
      .send({ action: 'accept_ledger' });
    expect(acceptLedgerRes.status).toBe(200);
    expect(acceptLedgerRes.body.status).toBe('resolved_synced_to_ledger');

    const eceProfileResolved = await request(app)
      .get('/api/students/me/profile')
      .set('Authorization', `Bearer ${eceStudentToken}`);
    expect(eceProfileResolved.status).toBe(200);
    expect(eceProfileResolved.body.academicVerificationStatus).toBe('verified');
    expect(eceProfileResolved.body.openDiscrepancyCount).toBe(0);

    // 6. Verification-Gated HR Roster Sign-Off & CSV Export (plus DPDP opt-out exclusion)
    const optOutEmail = `syn27cse6${suffix}@demo.placify.local`;
    const optOutReg = await request(app).post('/api/auth/register').send({
      fullName: 'DPDP OptOut Student',
      email: optOutEmail,
      password: 'OptOutPass@2027',
      role: 'student',
      department: 'CSE',
    });
    expect(optOutReg.status).toBe(201);
    const optOutToken = optOutReg.body.sessionToken as string;
    const optOutProfile = await request(app)
      .patch('/api/students/me/profile')
      .set('Authorization', `Bearer ${optOutToken}`)
      .send({ cgpa: 8.9, activeBacklogs: 0 });
    expect(optOutProfile.status).toBe(200);
    const optOutRoll = optOutProfile.body.rollNumber as string;

    const optOutConsent = await request(app)
      .post('/api/privacy/consent')
      .set('Authorization', `Bearer ${optOutToken}`)
      .send({
        analyticsOptIn: true,
        employerSharingOptIn: false,
        communicationsOptIn: true,
      });
    expect(optOutConsent.status).toBe(200);

    const hrDriveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        companyName: 'Bosch',
        roleTitle: `Embedded Systems Graduate ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 1100000,
        packageMax: 1250000,
        minCgpa: 5.0,
        eligibleDepartments: ['CSE', 'ECE', 'Mechanical'],
        deadline: '2027-06-30T00:00:00.000Z',
        description: 'Campus verification gate integration drive.',
        requiredSkills: [],
        eligibilityRules: {
          minCgpa: 5.0,
          maxBacklogs: 5,
          allowedDepartments: ['CSE', 'ECE', 'Mechanical'],
          allowedGraduationYears: [2027],
          minVerifiedProjects: 0,
          requiredSkills: [],
        },
      });
    expect(hrDriveRes.status).toBe(201);
    const hrDriveId = hrDriveRes.body.id as number;

    // Verified SYN27CSE001 and DPDP opt-out student apply; Discrepant SYN27MEC003 is blocked; pending Mechanical student applies & lands in HR blocked partition
    const pendingMecEmail = `syn27mec7${suffix}@demo.placify.local`;
    const pendingMecReg = await request(app).post('/api/auth/register').send({
      fullName: 'Pending Verification Mechanical Student',
      email: pendingMecEmail,
      password: 'PendingMec@2027',
      role: 'student',
      department: 'Mechanical',
    });
    expect(pendingMecReg.status).toBe(201);
    const pendingMecToken = pendingMecReg.body.sessionToken as string;
    const pendingMecProfile = await request(app)
      .patch('/api/students/me/profile')
      .set('Authorization', `Bearer ${pendingMecToken}`)
      .send({ cgpa: 8.4, activeBacklogs: 0 });
    expect(pendingMecProfile.status).toBe(200);
    const pendingMecRoll = pendingMecProfile.body.rollNumber as string;

    await request(app)
      .post('/api/privacy/consent')
      .set('Authorization', `Bearer ${pendingMecToken}`)
      .send({
        analyticsOptIn: true,
        employerSharingOptIn: true,
        communicationsOptIn: true,
        aiProcessingOptIn: false,
      });

    expect(
      (
        await request(app)
          .post('/api/applications')
          .set('Authorization', `Bearer ${cseStudentToken}`)
          .send({
            driveId: hrDriveId,
            coverNote: 'Verified CSE candidate interested in Bosch embedded graduate track.',
          })
      ).status,
    ).toBe(201);

    const blockedApplyRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${mecStudentToken}`)
      .send({
        driveId: hrDriveId,
        coverNote: 'Mechanical candidate attempting to apply while ledger discrepancy is open.',
      });
    expect(blockedApplyRes.status).toBe(400);
    expect(String(blockedApplyRes.body.message ?? '').toLowerCase()).toContain('requires revision');

    expect(
      (
        await request(app)
          .post('/api/applications')
          .set('Authorization', `Bearer ${pendingMecToken}`)
          .send({
            driveId: hrDriveId,
            coverNote: 'Mechanical candidate awaiting initial academic verification.',
          })
      ).status,
    ).toBe(201);

    expect(
      (
        await request(app)
          .post('/api/applications')
          .set('Authorization', `Bearer ${optOutToken}`)
          .send({
            driveId: hrDriveId,
            coverNote: 'Applying with DPDP employer sharing opt-out active.',
          })
      ).status,
    ).toBe(201);

    const rosterBefore = await request(app)
      .get(`/api/drives/${hrDriveId}/hr-roster`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rosterBefore.status).toBe(200);
    expect(rosterBefore.body.canExportHr).toBe(false);
    expect(
      (rosterBefore.body.readyCandidates as Array<{ rollNumber: string }>).some(
        (c) => c.rollNumber === 'SYN27CSE001',
      ),
    ).toBe(true);
    expect(
      (rosterBefore.body.blockedCandidates as Array<{ rollNumber: string }>).some(
        (c) => c.rollNumber === pendingMecRoll,
      ),
    ).toBe(true);
    expect(
      (rosterBefore.body.excludedCandidates as Array<{ rollNumber: string }>).some(
        (c) => c.rollNumber === optOutRoll,
      ),
    ).toBe(true);

    // Export blocked while unsigned
    const lockedExportRes = await request(app)
      .get(`/api/drives/${hrDriveId}/hr-roster/export.csv`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(lockedExportRes.status).toBe(409);

    // Signoff without explicit blocked exclusion rejected
    const signoffBlockedRejected = await request(app)
      .post(`/api/drives/${hrDriveId}/hr-roster/signoff`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ excludeBlockedWithReason: false });
    expect(signoffBlockedRejected.status).toBe(409);

    // Signoff with explicit blocked exclusion succeeds and unlocks CSV export
    const signoffOk = await request(app)
      .post(`/api/drives/${hrDriveId}/hr-roster/signoff`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        excludeBlockedWithReason: true,
        note: 'Notified MEC candidate; exporting verified Round-1 shortlist only.',
      });
    expect(signoffOk.status).toBe(201);
    expect(signoffOk.body.eligibleCount).toBe(1);
    expect(signoffOk.body.excludedCount).toBe(2);

    const exportOk = await request(app)
      .get(`/api/drives/${hrDriveId}/hr-roster/export.csv`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(exportOk.status).toBe(200);
    expect(exportOk.headers['content-type']).toContain('text/csv');
    expect(exportOk.text).toContain('SYN27CSE001');
    expect(exportOk.text).toContain('VERIFIED_COLLEGE_RECORD');
    expect(exportOk.text).not.toContain(pendingMecRoll);
    expect(exportOk.text).not.toContain(optOutRoll);

    // 7. Audit logs contain verification lifecycle events with structured metadata
    const auditRes = await request(app)
      .get('/api/audit-logs?page=1&pageSize=30')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    const auditItems = auditRes.body.items as Array<{
      action: string;
      metadata: Record<string, unknown> | null;
    }>;
    const actions = auditItems.map((a) => a.action);
    expect(actions).toContain('COLLEGE_LEDGER_SYNCED');
    expect(actions).toContain('STUDENT_SUBMITTED_CORRECTION');
    expect(actions).toContain('STUDENT_ACCEPTED_LEDGER_VALUE');
    expect(actions).toContain('HR_ROSTER_SIGNED_OFF');
    expect(actions).toContain('HR_ROSTER_EXPORTED');
    const signoffAudit = auditItems.find((a) => a.action === 'HR_ROSTER_SIGNED_OFF');
    expect(signoffAudit?.metadata).toBeTruthy();

    // 8. PII-redacted OCR assist cleanly returns 503 when GEMINI_API_KEY is unset
    const pdfPayload = Buffer.from('%PDF-1.4 Candidate: Aarav Kulkarni USN: SYN27CSE001 CGPA: 9.18').toString(
      'base64',
    );
    const uploadDoc = await request(app)
      .put('/api/students/me/documents')
      .set('Authorization', `Bearer ${cseStudentToken}`)
      .send({
        docType: 'transcript',
        fileName: `sem6_grade_card_${suffix}.pdf`,
        mimeType: 'application/pdf',
        contentBase64: pdfPayload,
      });
    expect(uploadDoc.status).toBe(200);
    const docId = uploadDoc.body.id as number;

    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const ocrMissingKey = await request(app)
        .post(`/api/verifications/documents/${docId}/ocr-assist`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(ocrMissingKey.status).toBe(503);
      expect(ocrMissingKey.body.message).toContain('Settings > Secrets');
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });

  it('supports mass discrepancy alerts, KLE Tech credential proof previews, and Placement Officer corporate outreach conversion', async () => {
    const app = createApp();
    const suffix = Date.now().toString().slice(-4);

    const officerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'kavita.hegde@demo.placify.local', password: 'Officer@2027' });
    expect(officerLogin.status).toBe(200);
    const officerToken = officerLogin.body.sessionToken as string;

    const deptCoordLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' });
    expect(deptCoordLogin.status).toBe(200);
    const deptCoordToken = deptCoordLogin.body.sessionToken as string;

    const cseStudentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.deshmukh@demo.placify.local', password: 'Student@2027' });
    expect(cseStudentLogin.status).toBe(200);
    const cseStudentToken = cseStudentLogin.body.sessionToken as string;

    const eceStudentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'meera.kulkarni@demo.placify.local', password: 'Student@2027' });
    expect(eceStudentLogin.status).toBe(200);
    const eceStudentToken = eceStudentLogin.body.sessionToken as string;

    // 1. Mass Discrepancy Alert Preview & Dispatch (includes SYN27MEC003 with blocking warning)
    const massPreviewRes = await request(app)
      .get('/api/verifications/discrepancies/mass-preview')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(massPreviewRes.status).toBe(200);
    expect(massPreviewRes.body.totalStudents).toBeGreaterThanOrEqual(1);
    expect(massPreviewRes.body.digestText).toContain('SYN27MEC003');
    expect(massPreviewRes.body.mailtoHref).toContain('mailto:');

    const massNotifyRes = await request(app)
      .post('/api/verifications/discrepancies/mass-notify')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        includeStudentFixSubmitted: true,
        subject: `[URGENT] KLE Tech Discrepancy Alert ${suffix}`,
      });
    expect(massNotifyRes.status).toBe(201);
    expect(massNotifyRes.body.notifiedStudentsCount).toBeGreaterThanOrEqual(1);
    expect(massNotifyRes.body.recipientEmails).toContain('rohan.joshi@demo.placify.local');

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.sessionToken as string;

    const auditMassRes = await request(app)
      .get('/api/audit-logs?action=MASS_LEDGER_DISCREPANCY_NOTIFIED&page=1&pageSize=10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditMassRes.status).toBe(200);
    expect(
      (auditMassRes.body.items as Array<{ action: string }>).some(
        (a) => a.action === 'MASS_LEDGER_DISCREPANCY_NOTIFIED',
      ),
    ).toBe(true);

    // 2. KLE Tech-Affiliated Certification + Proof Upload & Protected Preview
    const proofBase64 = Buffer.from(
      `%PDF-1.4 KLE Technological University C-Lite Certificate #KLETU-CLITE-${suffix}`,
    ).toString('base64');

    const achCreateRes = await request(app)
      .post('/api/students/me/achievements')
      .set('Authorization', `Bearer ${cseStudentToken}`)
      .send({
        title: `KLE Tech C-Lite Full Stack Fellow ${suffix}`,
        category: 'certification',
        issuer: 'KLE Technological University',
        issuerAffiliation: 'kle_tech_affiliated',
        affiliationBody: 'KLE Tech C-Lite (Center for Learning & Teaching)',
        credentialId: `KLETU-CLITE-${suffix}`,
        achievedDate: '2026-10-15',
        proofFileName: `clite_cert_${suffix}.pdf`,
        proofMimeType: 'application/pdf',
        proofContentBase64: proofBase64,
        description: 'Completed 120-hour KLE Tech C-Lite honors systems engineering fellowship.',
      });
    expect(achCreateRes.status).toBe(201);
    expect(achCreateRes.body.issuerAffiliation).toBe('kle_tech_affiliated');
    expect(achCreateRes.body.proofFileName).toBe(`clite_cert_${suffix}.pdf`);
    expect(achCreateRes.body.proofDownloadUrl).toBe(`/api/verifications/achievements/${achCreateRes.body.id}/proof`);
    const achId = achCreateRes.body.id as number;

    const ownerProofRes = await request(app)
      .get(`/api/verifications/achievements/${achId}/proof`)
      .set('Authorization', `Bearer ${cseStudentToken}`);
    expect(ownerProofRes.status).toBe(200);
    expect(ownerProofRes.headers['content-type']).toContain('application/pdf');

    const coordProofRes = await request(app)
      .get(`/api/verifications/achievements/${achId}/proof`)
      .set('Authorization', `Bearer ${deptCoordToken}`);
    expect(coordProofRes.status).toBe(200);

    const otherStudentProofRes = await request(app)
      .get(`/api/verifications/achievements/${achId}/proof`)
      .set('Authorization', `Bearer ${eceStudentToken}`);
    expect(otherStudentProofRes.status).toBe(403);

    // 3. Placement Officer Corporate Outreach Tracker + Coordinator 403 + Convert-to-Drive
    const coordOutreachDenied = await request(app)
      .get('/api/outreach')
      .set('Authorization', `Bearer ${deptCoordToken}`);
    expect(coordOutreachDenied.status).toBe(403);

    const outreachCreateRes = await request(app)
      .post('/api/outreach')
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        companyName: `Sanket Microelectronics ${suffix}`,
        industry: 'Semiconductors & Embedded',
        hrContactName: 'Meera Deshpande',
        hrEmail: `meera.deshpande+${suffix}@example.com`,
        hrPhone: '+91-9845011223',
        stage: 'jd_received',
        targetRoles: ['Embedded Firmware Engineer'],
        expectedCtcMinInr: 1200000,
        expectedCtcMaxInr: 1500000,
        nextFollowUpDate: '2027-02-10',
        notes: 'Confirmed Hubballi campus pre-placement talk and online test slot.',
      });
    expect(outreachCreateRes.status).toBe(201);
    const outreachId = outreachCreateRes.body.id as number;

    const outreachPatchRes = await request(app)
      .patch(`/api/outreach/${outreachId}`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ stage: 'drive_scheduled' });
    expect(outreachPatchRes.status).toBe(200);
    expect(outreachPatchRes.body.stage).toBe('drive_scheduled');

    const convertRes = await request(app)
      .post(`/api/outreach/${outreachId}/convert-to-drive`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        roleTitle: `Embedded Firmware Engineer ${suffix}`,
        location: 'Bengaluru / Hubballi',
        workMode: 'hybrid',
        packageMin: 1200000,
        packageMax: 1500000,
        minCgpa: 7.5,
        eligibleDepartments: ['ECE', 'CSE'],
        deadline: '2027-05-15T00:00:00.000Z',
        description: 'Campus recruitment drive converted from T&P corporate outreach pipeline.',
        requiredSkills: ['Embedded C', 'RTOS'],
      });
    expect(convertRes.status).toBe(201);
    expect(convertRes.body.outreach.driveId).toBe(convertRes.body.drive.id);
    expect(convertRes.body.outreach.stage).toBe('drive_scheduled');
  });

  it('assigns gender-accurate Indian portraits across all officers, recruiters, and students without legacy mismatches', async () => {
    const app = createApp();

    // Resolver enforces strict male/female separation
    const maleSet = new Set<string>(MALE_STUDENT_PORTRAITS);
    const femaleSet = new Set<string>(FEMALE_STUDENT_PORTRAITS);
    expect(maleSet.has(resolveGenderPortraitForName('Aarav Kulkarni', 0))).toBe(true);
    expect(maleSet.has(resolveGenderPortraitForName('Rohan Deshpande', 3))).toBe(true);
    expect(femaleSet.has(resolveGenderPortraitForName('Aditi Kulkarni', 0))).toBe(true);
    expect(femaleSet.has(resolveGenderPortraitForName('Sneha Joshi', 2))).toBe(true);

    // Every officer/recruiter login returns its exact gender-matched Indian portrait
    const officerLogins: Array<[string, string]> = [
      ['arvind.deshpande@demo.placify.local', 'Admin@2027'],
      ['kavita.hegde@demo.placify.local', 'Officer@2027'],
      ['suresh.kamath@demo.placify.local', 'Coordinator@2027'],
      ['pramod.bhat@demo.placify.local', 'Faculty@2027'],
      ['neha.sharma@demo.placify.local', 'Infosys@2027'],
      ['vikram.nair@demo.placify.local', 'Texas@2027'],
    ];

    let adminToken = '';
    for (const [email, password] of officerLogins) {
      const loginRes = await request(app).post('/api/auth/login').send({ email, password });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.user.avatarUrl).toBe(OFFICER_AVATARS[email]);
      expect(loginRes.body.user.avatarUrl).not.toContain('avatar_staff_marcus');
      expect(loginRes.body.user.avatarUrl).not.toContain('avatar_admin_elena');
      if (email === 'arvind.deshpande@demo.placify.local') {
        adminToken = loginRes.body.sessionToken as string;
      }
    }

    // Check roster students have accurate gender portraits
    const rosterRes = await request(app)
      .get('/api/roster/placements')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rosterRes.status).toBe(200);
    const items = rosterRes.body.items as Array<{
      fullName: string;
      avatarUrl: string | null;
    }>;
    expect(items.length).toBeGreaterThan(0);

    for (const row of items.slice(0, 40)) {
      expect(row.avatarUrl).toBeTruthy();
      expect(row.avatarUrl).not.toContain('avatar_admin_elena');
      expect(row.avatarUrl).not.toContain('avatar_staff_marcus');
      const expectedPool = resolveGenderPortraitForName(row.fullName, 0);
      if (femaleSet.has(expectedPool)) {
        expect(femaleSet.has(row.avatarUrl!)).toBe(true);
      } else {
        expect(maleSet.has(row.avatarUrl!)).toBe(true);
      }
    }
  });

  it('enforces session 7-day TTL, coordinator gatekeeper blocks, CSV random passwords, application/offer/interview state integrity, scorecard isolation, feedback/appeals, AI consent gates, and DPDP deletion anonymization', async () => {
    const app = createApp();
    const suffix = Date.now().toString().slice(-5);

    // 1. Ephemeral CSPRNG session secret & 7-day iat TTL enforcement
    const prevSecret = process.env.SESSION_SECRET;
    delete process.env.SESSION_SECRET;
    try {
      const secret = getSessionSecret();
      expect(secret.length).toBeGreaterThanOrEqual(32);

      const expiredPayload = Buffer.from(
        JSON.stringify({
          uid: 'placify-gt-admin',
          role: 'admin',
          iat: Date.now() - 8 * 24 * 60 * 60 * 1000,
        }),
        'utf8',
      ).toString('base64url');
      const expiredSig = crypto.createHmac('sha256', secret).update(expiredPayload).digest('base64url');
      expect(verifySessionToken(`cf1.${expiredPayload}.${expiredSig}`)).toBeNull();
    } finally {
      if (prevSecret !== undefined) {
        process.env.SESSION_SECRET = prevSecret;
      }
    }

    const [adminLogin, officerLogin, coordLogin, recruiterLogin] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'arvind.deshpande@demo.placify.local', password: 'Admin@2027' }),
      request(app).post('/api/auth/login').send({ email: 'kavita.hegde@demo.placify.local', password: 'Officer@2027' }),
      request(app).post('/api/auth/login').send({ email: 'suresh.kamath@demo.placify.local', password: 'Coordinator@2027' }),
      request(app).post('/api/auth/login').send({ email: 'neha.sharma@demo.placify.local', password: 'Infosys@2027' }),
    ]);
    const adminToken = adminLogin.body.sessionToken as string;
    const officerToken = officerLogin.body.sessionToken as string;
    const coordToken = coordLogin.body.sessionToken as string;
    const recruiterToken = recruiterLogin.body.sessionToken as string;

    // 2. Fresh student defaults all 4 DPDP consents to false & CSV import uses random temp passwords (no Placify@2026)
    const freshEmail = `syn27cse8${suffix.slice(-2)}@demo.placify.local`;
    const freshReg = await request(app).post('/api/auth/register').send({
      fullName: 'Hardening Test Student',
      email: freshEmail,
      password: 'HardeningPass@2027',
      role: 'student',
      department: 'CSE',
    });
    expect(freshReg.status).toBe(201);
    const freshToken = freshReg.body.sessionToken as string;
    const freshUserId = freshReg.body.user.id as number;

    const freshConsentRes = await request(app)
      .get('/api/privacy/consent')
      .set('Authorization', `Bearer ${freshToken}`);
    expect(freshConsentRes.status).toBe(200);
    expect(freshConsentRes.body.analyticsOptIn).toBe(false);
    expect(freshConsentRes.body.employerSharingOptIn).toBe(false);
    expect(freshConsentRes.body.communicationsOptIn).toBe(false);
    expect(freshConsentRes.body.aiProcessingOptIn).toBe(false);

    // AI consent gate on Guidance Chat & OCR assist when aiProcessingOptIn is false
    const guidanceBlocked = await request(app)
      .post('/api/guidance/chat')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ message: 'Help me prepare for coding rounds' });
    expect(guidanceBlocked.status).toBe(403);

    const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n').toString('base64');
    const freshDocUpload = await request(app)
      .put('/api/students/me/documents')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({
        docType: 'transcript',
        fileName: `hardening_transcript_${suffix}.pdf`,
        mimeType: 'application/pdf',
        contentBase64: samplePdf,
      });
    expect(freshDocUpload.status).toBe(200);
    const freshDocId = freshDocUpload.body.id as number;

    const ocrOptOutDenied = await request(app)
      .post(`/api/verifications/documents/${freshDocId}/ocr-assist`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ocrOptOutDenied.status).toBe(403);

    const csvEmail = `syn27cse7${suffix.slice(-2)}@demo.placify.local`;
    const csvRes = await request(app)
      .post('/api/students/import-csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        csvText: `fullName,email,rollNumber,department,graduationYear,cgpa,activeBacklogs,skills\nCSV Random Student,${csvEmail},SYN27CSE7${suffix.slice(-2)},CSE,2027,8.5,0,TypeScript;SQL`,
      });
    expect(csvRes.status).toBe(201);
    expect(csvRes.body.importedCount).toBe(1);

    const staticPwdBlocked = await request(app)
      .post('/api/auth/login')
      .send({ email: csvEmail, password: 'Placify@2026' });
    expect(staticPwdBlocked.status).toBe(401);

    // 3. Create test drive & enforce needs_revision academic block, eligibilitySnapshot, transition rules, & withdrawal audit
    const profilePatch = await request(app)
      .patch('/api/students/me/profile')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ cgpa: 8.7, tenthPercentage: 88, twelfthPercentage: 87, activeBacklogs: 0, skills: ['TypeScript', 'PostgreSQL'] });
    expect(profilePatch.status).toBe(200);
    const freshStudentProfileId = profilePatch.body.id as number;

    const driveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        companyName: 'Infosys',
        roleTitle: `Integrity Suite SDE ${suffix}`,
        location: 'Bengaluru',
        workMode: 'hybrid',
        packageMin: 1100000,
        packageMax: 1100000,
        minCgpa: 7.5,
        eligibleDepartments: ['CSE'],
        deadline: '2027-07-01T00:00:00.000Z',
        description: 'End-to-end verification and state integrity suite.',
        requiredSkills: ['TypeScript'],
      });
    expect(driveRes.status).toBe(201);
    const driveId = driveRes.body.id as number;

    // Flagging academic status -> needs_revision blocks application
    await request(app)
      .patch(`/api/verifications/academic/${freshStudentProfileId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ verificationStatus: 'needs_revision', verificationNote: 'Upload signed sem-6 mark sheet.' });

    const needsRevBlocked = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ driveId, coverNote: 'Should fail while academic verification is needs_revision.' });
    expect(needsRevBlocked.status).toBe(400);

    await request(app)
      .patch(`/api/verifications/academic/${freshStudentProfileId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ verificationStatus: 'verified', verificationNote: 'Verified official ledger marks.' });

    const appCreate = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ driveId, coverNote: 'Academic verification complete; applying for Integrity Suite SDE.' });
    expect(appCreate.status).toBe(201);
    const appId = appCreate.body.id as number;
    expect(appCreate.body.eligibilitySnapshot).toBeTruthy();
    expect(appCreate.body.eligibilitySnapshot.eligible).toBe(true);
    expect(appCreate.body.eligibilitySnapshot.academicVerificationStatus).toBe('verified');

    // Department Coordinator (staff) blocked from applications, signoff, offers, feedback release, and appeal resolution
    expect((await request(app).get('/api/applications').set('Authorization', `Bearer ${coordToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/applications/${appId}`).set('Authorization', `Bearer ${coordToken}`)).status).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/drives/${driveId}/hr-roster/signoff`)
          .set('Authorization', `Bearer ${coordToken}`)
          .send({ excludeBlockedWithReason: true })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/offers')
          .set('Authorization', `Bearer ${coordToken}`)
          .send({ applicationId: appId, packageAmount: 1100000, joiningDate: '2027-07-01', location: 'Bengaluru' })
      ).status,
    ).toBe(403);

    // Application transition matrix: applied -> shortlisted succeeds; shortlisted -> applied rejected
    const shortlistOk = await request(app)
      .patch(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ status: 'shortlisted' });
    expect(shortlistOk.status).toBe(200);

    const invalidRevert = await request(app)
      .patch(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ status: 'applied' });
    expect(invalidRevert.status).toBe(400);

    // Create a second application on an open admin drive to test student withdrawal audit logging
    const withdrawDriveRes = await request(app)
      .post('/api/drives')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        companyName: 'Texas Instruments',
        roleTitle: `Withdrawal Check Role ${suffix}`,
        location: 'Bengaluru',
        workMode: 'onsite',
        packageMin: 1800000,
        packageMax: 1800000,
        minCgpa: 7.0,
        eligibleDepartments: ['CSE'],
        deadline: '2027-07-01T00:00:00.000Z',
        description: 'Withdrawal audit verification role.',
        requiredSkills: ['TypeScript'],
      });
    expect(withdrawDriveRes.status).toBe(201);
    const withdrawApp = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ driveId: withdrawDriveRes.body.id, coverNote: 'Applying prior to testing withdrawal audit.' });
    expect(withdrawApp.status).toBe(201);

    const withdrawDel = await request(app)
      .delete(`/api/applications/${withdrawApp.body.id}`)
      .set('Authorization', `Bearer ${freshToken}`);
    expect(withdrawDel.status).toBe(200);

    // 4. Interviews: reschedule cutoff + max 1 limit, scorecard isolation, terminal lock, released feedback + appeal
    const nearSlotIso = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const nearIv = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationId: appId,
        roundNumber: 1,
        roundTitle: 'Cutoff Check Round',
        scheduledAt: nearSlotIso,
        durationMinutes: 45,
        mode: 'virtual',
        locationOrLink: 'https://demo.placify.local/meet/cutoff-1',
        interviewerName: 'Panel A',
      });
    expect(nearIv.status).toBe(201);

    const cutoffBlocked = await request(app)
      .patch(`/api/interviews/${nearIv.body.id}`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ status: 'reschedule_requested', notes: 'Too close to cutoff window' });
    expect(cutoffBlocked.status).toBe(400);

    const farSlotIso = new Date(Date.now() + 96 * 3_600_000).toISOString();
    const farIv = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationId: appId,
        roundNumber: 2,
        roundTitle: 'Systems & Reschedule Round',
        scheduledAt: farSlotIso,
        durationMinutes: 45,
        mode: 'virtual',
        locationOrLink: 'https://demo.placify.local/meet/sys-2',
        interviewerName: 'Panel B',
        allowConflictOverride: true,
      });
    expect(farIv.status).toBe(201);
    const farIvId = farIv.body.id as number;

    const firstReschedule = await request(app)
      .patch(`/api/interviews/${farIvId}`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ status: 'reschedule_requested', notes: 'First reschedule request' });
    expect(firstReschedule.status).toBe(200);

    await request(app)
      .patch(`/api/interviews/${farIvId}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ status: 'scheduled', scheduledAt: new Date(Date.now() + 120 * 3_600_000).toISOString() });

    const secondRescheduleBlocked = await request(app)
      .patch(`/api/interviews/${farIvId}`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ status: 'reschedule_requested', notes: 'Second reschedule should be blocked' });
    expect(secondRescheduleBlocked.status).toBe(400);

    // Scorecard saved & hidden from student; completed interview becomes terminal; feedback release + appeal flow
    const scorecardCreate = await request(app)
      .post(`/api/interviews/${farIvId}/scorecard`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        technicalScore: 4,
        problemSolvingScore: 4,
        communicationScore: 5,
        overallRecommendation: 'hire',
        feedbackSummary: 'Private interviewer note hidden from student',
        markCompleted: true,
      });
    expect(scorecardCreate.status).toBe(201);

    const studentInterviews = await request(app)
      .get('/api/interviews')
      .set('Authorization', `Bearer ${freshToken}`);
    expect(studentInterviews.status).toBe(200);
    const stuRound = (studentInterviews.body.items as Array<{ id: number; scorecard: unknown }>).find(
      (r) => r.id === farIvId,
    );
    expect(stuRound?.scorecard).toBeNull();

    const terminalPatchBlocked = await request(app)
      .patch(`/api/interviews/${farIvId}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ status: 'scheduled' });
    expect(terminalPatchBlocked.status).toBe(400);

    // Coordinator blocked from feedback release & appeal resolution
    expect(
      (
        await request(app)
          .patch(`/api/interviews/${farIvId}/release-feedback`)
          .set('Authorization', `Bearer ${coordToken}`)
          .send({ releasedTags: ['System Design'], studentVisibleSummary: 'Focus on caching layers.' })
      ).status,
    ).toBe(403);

    const releaseOk = await request(app)
      .patch(`/api/interviews/${farIvId}/release-feedback`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        releasedTags: ['System Design', 'SQL Indexing'],
        studentVisibleSummary: 'Strong clarity; deepen partitioning and SQL query plans.',
      });
    expect(releaseOk.status).toBe(200);
    expect(releaseOk.body.releasedTags).toEqual(['System Design', 'SQL Indexing']);

    const appealCreate = await request(app)
      .post(`/api/interviews/${farIvId}/appeal`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ reason: 'Requesting rubric verification on the distributed caching question timing.' });
    expect(appealCreate.status).toBe(201);
    const appealId = appealCreate.body.id as number;

    expect(
      (
        await request(app)
          .patch(`/api/interviews/appeals/${appealId}`)
          .set('Authorization', `Bearer ${coordToken}`)
          .send({ status: 'resolved_dismissed', officerNote: 'Coordinator should not resolve appeals.' })
      ).status,
    ).toBe(403);

    const appealResolve = await request(app)
      .patch(`/api/interviews/appeals/${appealId}`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ status: 'resolved_accepted', officerNote: 'Placement Officer reviewed recording and updated feedback.' });
    expect(appealResolve.status).toBe(200);
    expect(appealResolve.body.status).toBe('resolved_accepted');

    // 5. Offer validity window, expired guard, officer extension, student-only respond & decline -> withdrawn
    const offerRes = await request(app)
      .post('/api/offers')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        applicationId: appId,
        packageAmount: 1100000,
        joiningDate: '2027-07-01',
        location: 'Bengaluru',
      });
    expect(offerRes.status).toBe(201);
    const offerId = offerRes.body.id as number;
    expect(offerRes.body.expiresAt).toBeTruthy();

    // Non-student blocked on respond
    expect(
      (
        await request(app)
          .patch(`/api/offers/${offerId}`)
          .set('Authorization', `Bearer ${recruiterToken}`)
          .send({ status: 'accepted' })
      ).status,
    ).toBe(403);

    // Coordinator blocked on extend
    expect(
      (
        await request(app)
          .patch(`/api/offers/${offerId}/extend`)
          .set('Authorization', `Bearer ${coordToken}`)
          .send({ extendDays: 5, reason: 'Coordinator extension should be denied.' })
      ).status,
    ).toBe(403);

    // Backdate expiresAt to simulate expired offer -> blocked on respond -> extend restores validity -> student declines -> app withdrawn
    await db
      .update(offers)
      .set({ expiresAt: new Date(Date.now() - 86_400_000) })
      .where(eq(offers.id, offerId));

    const expiredRespond = await request(app)
      .patch(`/api/offers/${offerId}`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ status: 'accepted' });
    expect(expiredRespond.status).toBe(400);

    const extendOk = await request(app)
      .patch(`/api/offers/${offerId}/extend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ extendDays: 7, reason: 'Granted 7-day student family decision extension.' });
    expect(extendOk.status).toBe(200);
    expect(extendOk.body.extensionCount).toBe(1);

    const declineOk = await request(app)
      .patch(`/api/offers/${offerId}`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ status: 'declined' });
    expect(declineOk.status).toBe(200);
    expect(declineOk.body.status).toBe('declined');

    const appRowsAfterDecline = await db
      .select({ status: applications.status })
      .from(applications)
      .where(eq(applications.id, appId))
      .limit(1);
    expect(appRowsAfterDecline[0]?.status).toBe('withdrawn');

    // Audit log check for APPLICATION_WITHDRAWN & OFFER_VALIDITY_EXTENDED
    const auditLogsRes = await request(app)
      .get('/api/audit-logs?page=1&pageSize=30')
      .set('Authorization', `Bearer ${adminToken}`);
    const auditActions = (auditLogsRes.body.items as Array<{ action: string }>).map((a) => a.action);
    expect(auditActions).toContain('APPLICATION_WITHDRAWN');
    expect(auditActions).toContain('OFFER_VALIDITY_EXTENDED');

    // 6. DPDP deletion anonymization wipes user PII, suspends login, and removes documents
    const delReq = await request(app)
      .post('/api/privacy/deletion-request')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ reason: 'Please permanently erase all personal records under DPDP compliance.' });
    expect(delReq.status).toBe(201);

    const delComplete = await request(app)
      .patch(`/api/privacy/deletion-requests/${delReq.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'completed' });
    expect(delComplete.status).toBe(200);

    const anonymizedUsers = await db.select().from(users).where(eq(users.id, freshUserId)).limit(1);
    expect(anonymizedUsers[0]?.deletedAt).not.toBeNull();
    expect(anonymizedUsers[0]?.accountStatus).toBe('suspended');
    expect(anonymizedUsers[0]?.email).toBe(`deleted-user-${freshUserId}@anonymized.local`);

    const deletedDocs = await db
      .select()
      .from(studentDocuments)
      .where(eq(studentDocuments.studentId, freshStudentProfileId));
    expect(deletedDocs.length).toBe(0);

    const loginAfterDelete = await request(app)
      .post('/api/auth/login')
      .send({ email: freshEmail, password: 'HardeningPass@2027' });
    expect([401, 403]).toContain(loginAfterDelete.status);

    // Silence unused imports lint check for interviews/students if referenced in helper assertions
    expect(interviews).toBeTruthy();
    expect(students).toBeTruthy();
  });
});



