import { and, desc, eq, ilike, inArray, isNull, ne } from 'drizzle-orm';
import type {
  AdminUserRecord,
  AnnouncementRecord,
  CandidateInviteRecord,
  CandidateShortlistRecord,
  CreateAnnouncementInput,
  CreateFeedbackAppealInput,
  CreateInterviewScorecardInput,
  DocumentType,
  FeedbackAppealRecord,
  InterviewConflictDetail,
  InterviewScorecardRecord,
  ReleasedInterviewFeedback,
  ReleaseInterviewFeedbackInput,
  ResolveFeedbackAppealInput,
  StudentDocumentMeta,
  UpdateUserGovernanceInput,
  UploadStudentDocumentInput,
  UserSummary,
} from '../../contracts/index.ts';
import { db } from '../../db/index.ts';
import {
  announcements,
  applications,
  candidateInvites,
  candidateShortlists,
  drives,
  feedbackAppeals,
  interviewScorecards,
  interviews,
  notifications,
  privacyConsents,
  recruiterProfiles,
  studentDocuments,
  students,
  users,
} from '../../db/schema.ts';
import { CACHE_KEYS, serverCache } from '../cache.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
} from '../errors.ts';
import { logger } from '../logger.ts';
import { hashPassword } from '../password.ts';

function toStudentDocumentMeta(
  row: typeof studentDocuments.$inferSelect,
  studentMeta?: { name: string; rollNumber: string; department: string },
): StudentDocumentMeta {
  return {
    id: row.id,
    studentId: row.studentId,
    studentName: studentMeta?.name,
    studentRollNumber: studentMeta?.rollNumber,
    studentDepartment: studentMeta?.department,
    docType: row.docType,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    downloadUrl: `/api/students/${row.studentId}/documents/${row.docType}`,
    verificationStatus: row.verificationStatus ?? 'pending',
    verifiedByName: row.verifiedByName ?? null,
    verificationNote: row.verificationNote ?? null,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getStudentDocumentMetaMapForStudents(
  studentIds: number[],
): Promise<Map<number, { resume: StudentDocumentMeta | null; transcript: StudentDocumentMeta | null }>> {
  const result = new Map<
    number,
    { resume: StudentDocumentMeta | null; transcript: StudentDocumentMeta | null }
  >();
  if (studentIds.length === 0) return result;

  try {
    const rows = await db
      .select()
      .from(studentDocuments)
      .where(inArray(studentDocuments.studentId, studentIds));

    for (const row of rows) {
      const entry = result.get(row.studentId) ?? { resume: null, transcript: null };
      const meta = toStudentDocumentMeta(row);
      if (row.docType === 'resume') {
        entry.resume = meta;
      } else {
        entry.transcript = meta;
      }
      result.set(row.studentId, entry);
    }
    return result;
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getStudentDocumentMetaMapForStudents');
    return result;
  }
}

export async function upsertStudentDocumentRecord(
  studentId: number,
  input: UploadStudentDocumentInput,
): Promise<StudentDocumentMeta> {
  try {
    const stripped = input.contentBase64.replace(/^data:application\/pdf;base64,/, '').trim();
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.byteLength === 0) {
      throw new BadRequestError('Uploaded PDF file was empty');
    }
    if (buffer.byteLength > 5 * 1024 * 1024) {
      throw new BadRequestError('PDF file size must not exceed 5 MB');
    }
    const header = buffer.subarray(0, 4).toString('utf8');
    if (header !== '%PDF') {
      throw new BadRequestError('Uploaded file does not have a valid PDF signature (%PDF)');
    }

    const safeFileName = input.fileName.replace(/[^\w.\- ()]/g, '_').slice(0, 180);
    const now = new Date();

    const rows = await db
      .insert(studentDocuments)
      .values({
        studentId,
        docType: input.docType,
        fileName: safeFileName,
        mimeType: input.mimeType,
        sizeBytes: buffer.byteLength,
        contentBase64: stripped,
        verificationStatus: 'pending',
        verifiedByUserId: null,
        verifiedByName: null,
        verificationNote: null,
        verifiedAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [studentDocuments.studentId, studentDocuments.docType],
        set: {
          fileName: safeFileName,
          mimeType: input.mimeType,
          sizeBytes: buffer.byteLength,
          contentBase64: stripped,
          verificationStatus: 'pending',
          verifiedByUserId: null,
          verifiedByName: null,
          verificationNote: null,
          verifiedAt: null,
          updatedAt: now,
        },
      })
      .returning();

    const row = rows[0];
    if (!row) {
      throw new InternalServerError('Failed to save PDF document');
    }
    return toStudentDocumentMeta(row);
  } catch (err: unknown) {
    if (err instanceof BadRequestError || err instanceof InternalServerError) throw err;
    logger.error({ err, studentId }, 'Database query failed in upsertStudentDocumentRecord');
    throw new InternalServerError('Unable to store student PDF document', { cause: err });
  }
}

export async function getStudentDocumentBinary(
  studentId: number,
  docType: DocumentType,
): Promise<{ fileName: string; mimeType: string; buffer: Buffer } | null> {
  try {
    const rows = await db
      .select()
      .from(studentDocuments)
      .where(and(eq(studentDocuments.studentId, studentId), eq(studentDocuments.docType, docType)))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      fileName: row.fileName,
      mimeType: row.mimeType,
      buffer: Buffer.from(row.contentBase64, 'base64'),
    };
  } catch (err: unknown) {
    logger.error({ err, studentId, docType }, 'Database query failed in getStudentDocumentBinary');
    throw new InternalServerError('Unable to read stored student document', { cause: err });
  }
}

export async function deleteStudentDocumentRecord(
  studentId: number,
  docType: DocumentType,
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(studentDocuments)
      .where(and(eq(studentDocuments.studentId, studentId), eq(studentDocuments.docType, docType)))
      .returning({ id: studentDocuments.id });
    return deleted.length > 0;
  } catch (err: unknown) {
    logger.error({ err, studentId, docType }, 'Database query failed in deleteStudentDocumentRecord');
    throw new InternalServerError('Unable to remove student document', { cause: err });
  }
}

export async function findInterviewConflicts(params: {
  studentId: number;
  interviewerName: string;
  scheduledAt: Date;
  durationMinutes: number;
  excludeInterviewId?: number;
}): Promise<InterviewConflictDetail[]> {
  try {
    const startMs = params.scheduledAt.getTime();
    const endMs = startMs + params.durationMinutes * 60_000;
    const normInterviewer = params.interviewerName.trim().toLowerCase();

    const rows = await db
      .select({
        interview: interviews,
        drive: drives,
        user: users,
      })
      .from(interviews)
      .innerJoin(drives, eq(interviews.driveId, drives.id))
      .innerJoin(students, eq(interviews.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .where(
        params.excludeInterviewId !== undefined
          ? ne(interviews.id, params.excludeInterviewId)
          : undefined,
      );

    const conflicts: InterviewConflictDetail[] = [];
    for (const r of rows) {
      if (r.interview.status === 'cancelled' || r.interview.status === 'completed') {
        continue;
      }
      const ivStart = r.interview.scheduledAt.getTime();
      const ivEnd = ivStart + r.interview.durationMinutes * 60_000;
      const overlaps = startMs < ivEnd && endMs > ivStart;
      if (!overlaps) continue;

      if (r.interview.studentId === params.studentId) {
        conflicts.push({
          interviewId: r.interview.id,
          conflictType: 'student',
          companyName: r.drive.companyName,
          studentName: r.user.fullName,
          interviewerName: r.interview.interviewerName,
          scheduledAt: r.interview.scheduledAt.toISOString(),
          durationMinutes: r.interview.durationMinutes,
        });
      } else if (
        normInterviewer.length > 0 &&
        r.interview.interviewerName.trim().toLowerCase() === normInterviewer
      ) {
        conflicts.push({
          interviewId: r.interview.id,
          conflictType: 'interviewer',
          companyName: r.drive.companyName,
          studentName: r.user.fullName,
          interviewerName: r.interview.interviewerName,
          scheduledAt: r.interview.scheduledAt.toISOString(),
          durationMinutes: r.interview.durationMinutes,
        });
      }
    }

    return conflicts;
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in findInterviewConflicts');
    return [];
  }
}

function toScorecardRecord(
  row: typeof interviewScorecards.$inferSelect,
): InterviewScorecardRecord {
  return {
    id: row.id,
    interviewId: row.interviewId,
    evaluatorUserId: row.evaluatorUserId,
    evaluatorName: row.evaluatorName,
    technicalScore: row.technicalScore,
    problemSolvingScore: row.problemSolvingScore,
    communicationScore: row.communicationScore,
    overallRecommendation: row.overallRecommendation,
    feedbackSummary: row.feedbackSummary,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getScorecardsByInterviewIds(
  interviewIds: number[],
): Promise<Map<number, InterviewScorecardRecord>> {
  const map = new Map<number, InterviewScorecardRecord>();
  if (interviewIds.length === 0) return map;
  try {
    const rows = await db
      .select()
      .from(interviewScorecards)
      .where(inArray(interviewScorecards.interviewId, interviewIds));
    for (const row of rows) {
      map.set(row.interviewId, toScorecardRecord(row));
    }
    return map;
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getScorecardsByInterviewIds');
    return map;
  }
}

function toFeedbackAppealRecord(
  row: typeof feedbackAppeals.$inferSelect,
): FeedbackAppealRecord {
  return {
    id: row.id,
    interviewId: row.interviewId,
    studentId: row.studentId,
    reason: row.reason,
    status: row.status,
    officerNote: row.officerNote ?? null,
    resolvedByName: row.resolvedByName ?? null,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

export async function getInterviewFeedbackArtifactsByIds(interviewIds: number[]): Promise<{
  scorecards: Map<number, InterviewScorecardRecord>;
  releasedFeedback: Map<number, ReleasedInterviewFeedback>;
  appeals: Map<number, FeedbackAppealRecord>;
}> {
  const scorecards = new Map<number, InterviewScorecardRecord>();
  const releasedFeedback = new Map<number, ReleasedInterviewFeedback>();
  const appeals = new Map<number, FeedbackAppealRecord>();
  if (interviewIds.length === 0) {
    return { scorecards, releasedFeedback, appeals };
  }
  try {
    const [scRows, appealRows] = await Promise.all([
      db
        .select()
        .from(interviewScorecards)
        .where(inArray(interviewScorecards.interviewId, interviewIds)),
      db
        .select()
        .from(feedbackAppeals)
        .where(inArray(feedbackAppeals.interviewId, interviewIds))
        .orderBy(desc(feedbackAppeals.createdAt)),
    ]);

    for (const row of scRows) {
      scorecards.set(row.interviewId, toScorecardRecord(row));
      if (row.feedbackReleaseStatus === 'released' && row.feedbackReleasedAt) {
        releasedFeedback.set(row.interviewId, {
          releasedTags: row.releasedFeedbackTags ?? [],
          studentVisibleSummary: row.studentVisibleSummary ?? null,
          releasedAt: row.feedbackReleasedAt.toISOString(),
        });
      }
    }

    for (const row of appealRows) {
      if (!appeals.has(row.interviewId)) {
        appeals.set(row.interviewId, toFeedbackAppealRecord(row));
      }
    }
    return { scorecards, releasedFeedback, appeals };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getInterviewFeedbackArtifactsByIds');
    return { scorecards, releasedFeedback, appeals };
  }
}

export async function releaseInterviewFeedbackRecord(params: {
  interviewId: number;
  input: ReleaseInterviewFeedbackInput;
}): Promise<ReleasedInterviewFeedback> {
  try {
    const existingRows = await db
      .select()
      .from(interviewScorecards)
      .where(eq(interviewScorecards.interviewId, params.interviewId))
      .limit(1);
    if (!existingRows[0]) {
      throw new BadRequestError(
        'Submit an interview scorecard before releasing student-visible feedback tags',
      );
    }

    const now = new Date();
    const updatedRows = await db
      .update(interviewScorecards)
      .set({
        releasedFeedbackTags: params.input.releasedTags,
        studentVisibleSummary: params.input.studentVisibleSummary.trim(),
        feedbackReleaseStatus: 'released',
        feedbackReleasedAt: now,
        updatedAt: now,
      })
      .where(eq(interviewScorecards.interviewId, params.interviewId))
      .returning();

    const row = updatedRows[0];
    if (!row) {
      throw new InternalServerError('Failed to release interview feedback');
    }

    return {
      releasedTags: row.releasedFeedbackTags ?? [],
      studentVisibleSummary: row.studentVisibleSummary ?? null,
      releasedAt: (row.feedbackReleasedAt ?? now).toISOString(),
    };
  } catch (err: unknown) {
    if (err instanceof BadRequestError || err instanceof InternalServerError) throw err;
    logger.error({ err, interviewId: params.interviewId }, 'Failed in releaseInterviewFeedbackRecord');
    throw new InternalServerError('Unable to release interview feedback', { cause: err });
  }
}

export async function createFeedbackAppealRecord(params: {
  interviewId: number;
  studentId: number;
  input: CreateFeedbackAppealInput;
}): Promise<FeedbackAppealRecord> {
  try {
    const ivRows = await db
      .select({ id: interviews.id, studentId: interviews.studentId })
      .from(interviews)
      .where(eq(interviews.id, params.interviewId))
      .limit(1);
    const iv = ivRows[0];
    if (!iv) {
      throw new NotFoundError('Interview slot not found');
    }
    if (iv.studentId !== params.studentId) {
      throw new ForbiddenError('Students may only submit appeals for their own interviews');
    }

    const scRows = await db
      .select({
        id: interviewScorecards.id,
        feedbackReleaseStatus: interviewScorecards.feedbackReleaseStatus,
      })
      .from(interviewScorecards)
      .where(eq(interviewScorecards.interviewId, params.interviewId))
      .limit(1);
    if (!scRows[0] || scRows[0].feedbackReleaseStatus !== 'released') {
      throw new BadRequestError(
        'Appeals can only be submitted after interview feedback has been released',
      );
    }

    const existingAppeal = await db
      .select({ id: feedbackAppeals.id })
      .from(feedbackAppeals)
      .where(
        and(
          eq(feedbackAppeals.interviewId, params.interviewId),
          eq(feedbackAppeals.studentId, params.studentId),
        ),
      )
      .limit(1);
    if (existingAppeal[0]) {
      throw new ConflictError('An appeal has already been filed for this interview feedback');
    }

    const inserted = await db
      .insert(feedbackAppeals)
      .values({
        interviewId: params.interviewId,
        studentId: params.studentId,
        reason: params.input.reason.trim(),
        status: 'pending',
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Failed to create feedback appeal');
    }
    return toFeedbackAppealRecord(row);
  } catch (err: unknown) {
    if (
      err instanceof NotFoundError ||
      err instanceof ForbiddenError ||
      err instanceof BadRequestError ||
      err instanceof ConflictError ||
      err instanceof InternalServerError
    ) {
      throw err;
    }
    logger.error({ err, interviewId: params.interviewId }, 'Failed in createFeedbackAppealRecord');
    throw new InternalServerError('Unable to submit feedback appeal', { cause: err });
  }
}

export async function resolveFeedbackAppealRecord(params: {
  appealId: number;
  officer: UserSummary;
  input: ResolveFeedbackAppealInput;
}): Promise<FeedbackAppealRecord> {
  try {
    const existingRows = await db
      .select()
      .from(feedbackAppeals)
      .where(eq(feedbackAppeals.id, params.appealId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Feedback appeal record not found');
    }
    if (existing.status !== 'pending') {
      throw new ConflictError('This feedback appeal has already been resolved');
    }

    const now = new Date();
    const updatedRows = await db
      .update(feedbackAppeals)
      .set({
        status: params.input.status,
        officerNote: params.input.officerNote.trim(),
        resolvedByUserId: params.officer.id,
        resolvedByName: params.officer.fullName,
        resolvedAt: now,
      })
      .where(eq(feedbackAppeals.id, params.appealId))
      .returning();

    const row = updatedRows[0];
    if (!row) {
      throw new InternalServerError('Failed to update feedback appeal');
    }
    return toFeedbackAppealRecord(row);
  } catch (err: unknown) {
    if (
      err instanceof NotFoundError ||
      err instanceof ConflictError ||
      err instanceof InternalServerError
    ) {
      throw err;
    }
    logger.error({ err, appealId: params.appealId }, 'Failed in resolveFeedbackAppealRecord');
    throw new InternalServerError('Unable to resolve feedback appeal', { cause: err });
  }
}

export async function upsertInterviewScorecardRecord(params: {
  interviewId: number;
  evaluator: UserSummary;
  input: CreateInterviewScorecardInput;
}): Promise<InterviewScorecardRecord> {
  try {
    const now = new Date();
    const rows = await db
      .insert(interviewScorecards)
      .values({
        interviewId: params.interviewId,
        evaluatorUserId: params.evaluator.id,
        evaluatorName: params.evaluator.fullName,
        technicalScore: params.input.technicalScore,
        problemSolvingScore: params.input.problemSolvingScore,
        communicationScore: params.input.communicationScore,
        overallRecommendation: params.input.overallRecommendation,
        feedbackSummary: params.input.feedbackSummary.trim(),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: interviewScorecards.interviewId,
        set: {
          evaluatorUserId: params.evaluator.id,
          evaluatorName: params.evaluator.fullName,
          technicalScore: params.input.technicalScore,
          problemSolvingScore: params.input.problemSolvingScore,
          communicationScore: params.input.communicationScore,
          overallRecommendation: params.input.overallRecommendation,
          feedbackSummary: params.input.feedbackSummary.trim(),
          updatedAt: now,
        },
      })
      .returning();

    const row = rows[0];
    if (!row) {
      throw new InternalServerError('Scorecard save returned empty result');
    }

    if (params.input.markCompleted !== false) {
      await db
        .update(interviews)
        .set({ status: 'completed', updatedAt: now })
        .where(eq(interviews.id, params.interviewId));
    }

    return toScorecardRecord(row);
  } catch (err: unknown) {
    if (err instanceof InternalServerError) throw err;
    logger.error({ err, interviewId: params.interviewId }, 'Database query failed in upsertInterviewScorecardRecord');
    throw new InternalServerError('Unable to save interview scorecard', { cause: err });
  }
}

export async function listRecruiterShortlists(
  recruiterUserId: number,
): Promise<CandidateShortlistRecord[]> {
  try {
    const rows = await db
      .select()
      .from(candidateShortlists)
      .where(eq(candidateShortlists.recruiterUserId, recruiterUserId))
      .orderBy(desc(candidateShortlists.createdAt));

    return rows.map((r) => ({
      id: r.id,
      recruiterUserId: r.recruiterUserId,
      companyName: r.companyName,
      studentId: r.studentId,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err: unknown) {
    logger.error({ err, recruiterUserId }, 'Database query failed in listRecruiterShortlists');
    throw new InternalServerError('Unable to load candidate shortlists', { cause: err });
  }
}

export async function toggleRecruiterShortlistRecord(params: {
  recruiterUserId: number;
  companyName: string;
  studentId: number;
  note?: string;
}): Promise<{ shortlisted: boolean; item: CandidateShortlistRecord | null }> {
  try {
    const existing = await db
      .select()
      .from(candidateShortlists)
      .where(
        and(
          eq(candidateShortlists.recruiterUserId, params.recruiterUserId),
          eq(candidateShortlists.studentId, params.studentId),
        ),
      )
      .limit(1);

    if (existing[0]) {
      await db
        .delete(candidateShortlists)
        .where(eq(candidateShortlists.id, existing[0].id));
      return { shortlisted: false, item: null };
    }

    const inserted = await db
      .insert(candidateShortlists)
      .values({
        recruiterUserId: params.recruiterUserId,
        companyName: params.companyName,
        studentId: params.studentId,
        note: params.note?.trim() || null,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Shortlist toggle failed');
    }

    return {
      shortlisted: true,
      item: {
        id: row.id,
        recruiterUserId: row.recruiterUserId,
        companyName: row.companyName,
        studentId: row.studentId,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
      },
    };
  } catch (err: unknown) {
    if (err instanceof InternalServerError) throw err;
    logger.error({ err }, 'Database query failed in toggleRecruiterShortlistRecord');
    throw new InternalServerError('Unable to update candidate shortlist', { cause: err });
  }
}

export async function listCandidateInvites(options: {
  recruiterUserId?: number;
  studentId?: number;
}): Promise<CandidateInviteRecord[]> {
  try {
    const conditions = [];
    if (options.recruiterUserId !== undefined) {
      conditions.push(eq(candidateInvites.recruiterUserId, options.recruiterUserId));
    }
    if (options.studentId !== undefined) {
      conditions.push(eq(candidateInvites.studentId, options.studentId));
    }

    const rows = await db
      .select({
        invite: candidateInvites,
        drive: drives,
        student: students,
        user: users,
      })
      .from(candidateInvites)
      .innerJoin(drives, eq(candidateInvites.driveId, drives.id))
      .innerJoin(students, eq(candidateInvites.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(candidateInvites.createdAt));

    return rows.map((r) => ({
      id: r.invite.id,
      recruiterUserId: r.invite.recruiterUserId,
      recruiterName: r.invite.recruiterName,
      companyName: r.invite.companyName,
      driveId: r.drive.id,
      driveRoleTitle: r.drive.roleTitle,
      drivePackageMax: r.drive.packageMax,
      studentId: r.student.id,
      studentName: r.user.fullName,
      studentRollNumber: r.student.rollNumber,
      studentDepartment: r.student.department,
      message: r.invite.message,
      status: r.invite.status,
      createdAt: r.invite.createdAt.toISOString(),
      respondedAt: r.invite.respondedAt ? r.invite.respondedAt.toISOString() : null,
    }));
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listCandidateInvites');
    throw new InternalServerError('Unable to load candidate invites', { cause: err });
  }
}

export async function createCandidateInviteRecord(params: {
  recruiter: UserSummary;
  companyName: string;
  driveId: number;
  studentId: number;
  message: string;
}): Promise<CandidateInviteRecord> {
  try {
    const rows = await db
      .insert(candidateInvites)
      .values({
        recruiterUserId: params.recruiter.id,
        recruiterName: params.recruiter.fullName,
        companyName: params.companyName,
        driveId: params.driveId,
        studentId: params.studentId,
        message: params.message.trim(),
        status: 'pending',
      })
      .onConflictDoUpdate({
        target: [
          candidateInvites.recruiterUserId,
          candidateInvites.driveId,
          candidateInvites.studentId,
        ],
        set: {
          message: params.message.trim(),
          status: 'pending',
          respondedAt: null,
        },
      })
      .returning();

    const row = rows[0];
    if (!row) {
      throw new InternalServerError('Failed to create candidate invite');
    }

    const hydrated = await listCandidateInvites({
      recruiterUserId: params.recruiter.id,
      studentId: params.studentId,
    });
    const match = hydrated.find((i) => i.id === row.id);
    if (!match) {
      throw new InternalServerError('Newly created invite could not be hydrated');
    }
    return match;
  } catch (err: unknown) {
    if (err instanceof InternalServerError) throw err;
    logger.error({ err }, 'Database query failed in createCandidateInviteRecord');
    throw new InternalServerError('Unable to send candidate drive invitation', { cause: err });
  }
}

export async function respondCandidateInviteRecord(params: {
  inviteId: number;
  studentId: number;
  status: 'accepted' | 'declined';
}): Promise<CandidateInviteRecord> {
  try {
    const existingRows = await db
      .select()
      .from(candidateInvites)
      .where(eq(candidateInvites.id, params.inviteId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Candidate invitation not found');
    }
    if (existing.studentId !== params.studentId) {
      throw new NotFoundError('Candidate invitation not found');
    }

    await db
      .update(candidateInvites)
      .set({
        status: params.status,
        respondedAt: new Date(),
      })
      .where(eq(candidateInvites.id, params.inviteId));

    const hydrated = await listCandidateInvites({ studentId: params.studentId });
    const match = hydrated.find((i) => i.id === params.inviteId);
    if (!match) {
      throw new NotFoundError('Candidate invitation not found');
    }
    return match;
  } catch (err: unknown) {
    if (err instanceof NotFoundError) throw err;
    logger.error({ err, inviteId: params.inviteId }, 'Database query failed in respondCandidateInviteRecord');
    throw new InternalServerError('Unable to update invitation response', { cause: err });
  }
}

export async function listVisibleAnnouncements(params: {
  user: UserSummary;
  studentDepartment?: string | null;
  recruiterCompany?: string | null;
}): Promise<AnnouncementRecord[]> {
  try {
    const [rows, driveRows] = await Promise.all([
      db
        .select()
        .from(announcements)
        .orderBy(desc(announcements.pinned), desc(announcements.createdAt)),
      db.select({ id: drives.id, companyName: drives.companyName, roleTitle: drives.roleTitle }).from(drives),
    ]);

    const driveLabelById = new Map(
      driveRows.map((d) => [d.id, `${d.companyName} — ${d.roleTitle}`]),
    );
    const driveCompanyById = new Map(
      driveRows.map((d) => [d.id, d.companyName.toLowerCase()]),
    );

    return rows
      .filter((r) => {
        if (params.user.role === 'admin') return true;
        if (params.user.role === 'staff') {
          if (!params.user.assignedDepartment) return true;
          if (r.targetScope !== 'department') return true;
          return r.targetDepartment === params.user.assignedDepartment;
        }
        if (params.user.role === 'recruiter') {
          if (r.authorUserId === params.user.id) return true;
          if (r.targetScope === 'all') return true;
          if (r.targetScope === 'drive' && r.targetDriveId && params.recruiterCompany) {
            return driveCompanyById.get(r.targetDriveId) === params.recruiterCompany.toLowerCase();
          }
          return false;
        }
        // Student
        if (r.targetScope === 'department' && r.targetDepartment) {
          return params.studentDepartment === r.targetDepartment;
        }
        return true;
      })
      .map((r) => ({
        id: r.id,
        authorUserId: r.authorUserId,
        authorName: r.authorName,
        authorRole: r.authorRole,
        companyName: r.companyName,
        title: r.title,
        message: r.message,
        priority: r.priority,
        targetScope: r.targetScope,
        targetDepartment: r.targetDepartment,
        targetDriveId: r.targetDriveId,
        targetDriveLabel: r.targetDriveId ? (driveLabelById.get(r.targetDriveId) ?? null) : null,
        actionUrl: r.actionUrl,
        pinned: r.pinned,
        createdAt: r.createdAt.toISOString(),
      }));
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listVisibleAnnouncements');
    throw new InternalServerError('Unable to load campus announcements', { cause: err });
  }
}

export async function createAnnouncementWithNotifications(params: {
  actor: UserSummary;
  companyName: string | null;
  input: CreateAnnouncementInput;
}): Promise<{ announcement: AnnouncementRecord; notifiedCount: number }> {
  try {
    let targetDriveLabel: string | null = null;
    if (params.input.targetScope === 'drive' && params.input.targetDriveId) {
      const dRows = await db
        .select()
        .from(drives)
        .where(eq(drives.id, params.input.targetDriveId))
        .limit(1);
      if (!dRows[0]) {
        throw new NotFoundError('Referenced target drive not found');
      }
      targetDriveLabel = `${dRows[0].companyName} — ${dRows[0].roleTitle}`;
    }

    const inserted = await db
      .insert(announcements)
      .values({
        authorUserId: params.actor.id,
        authorName: params.actor.fullName,
        authorRole: params.actor.role,
        companyName: params.companyName,
        title: params.input.title.trim(),
        message: params.input.message.trim(),
        priority: params.input.priority,
        targetScope: params.input.targetScope,
        targetDepartment:
          params.input.targetScope === 'department' ? (params.input.targetDepartment ?? null) : null,
        targetDriveId:
          params.input.targetScope === 'drive' ? (params.input.targetDriveId ?? null) : null,
        actionUrl: params.input.actionUrl?.trim() || (params.input.targetDriveId ? '/drives' : '/notifications'),
        pinned: Boolean(params.input.pinned),
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Announcement insert returned no record');
    }

    // Determine recipient user IDs
    const activeUsers = await db
      .select({
        id: users.id,
        role: users.role,
        accountStatus: users.accountStatus,
        assignedDepartment: users.assignedDepartment,
      })
      .from(users)
      .where(isNull(users.deletedAt));

    const allStudents = await db.select({ userId: students.userId, department: students.department }).from(students);
    const deptByStudentUserId = new Map(allStudents.map((s) => [s.userId, s.department]));

    const recipientIds: number[] = [];
    for (const u of activeUsers) {
      if (u.accountStatus !== 'active') continue;
      if (u.id === params.actor.id) continue;

      if (row.targetScope === 'all') {
        recipientIds.push(u.id);
      } else if (row.targetScope === 'department' && row.targetDepartment) {
        if (
          deptByStudentUserId.get(u.id) === row.targetDepartment ||
          u.assignedDepartment === row.targetDepartment ||
          u.role === 'admin'
        ) {
          recipientIds.push(u.id);
        }
      } else if (row.targetScope === 'drive') {
        if (u.role === 'student' || u.role === 'staff' || u.role === 'admin') {
          recipientIds.push(u.id);
        }
      }
    }

    if (recipientIds.length > 0) {
      const prefix = row.priority === 'urgent' ? '[Urgent] ' : '';
      await db.insert(notifications).values(
        recipientIds.map((uid) => ({
          userId: uid,
          category: 'announcement' as const,
          title: `${prefix}${row.title}`,
          message: `${row.message.slice(0, 180)}${row.message.length > 180 ? '…' : ''}`,
          actionUrl: row.actionUrl ?? '/notifications',
        })),
      );
    }

    return {
      announcement: {
        id: row.id,
        authorUserId: row.authorUserId,
        authorName: row.authorName,
        authorRole: row.authorRole,
        companyName: row.companyName,
        title: row.title,
        message: row.message,
        priority: row.priority,
        targetScope: row.targetScope,
        targetDepartment: row.targetDepartment,
        targetDriveId: row.targetDriveId,
        targetDriveLabel,
        actionUrl: row.actionUrl,
        pinned: row.pinned,
        createdAt: row.createdAt.toISOString(),
      },
      notifiedCount: recipientIds.length,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof InternalServerError) throw err;
    logger.error({ err }, 'Database query failed in createAnnouncementWithNotifications');
    throw new InternalServerError('Unable to publish campus announcement', { cause: err });
  }
}

export async function listAdminUsers(filters?: {
  status?: string;
  role?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminUserRecord[]> {
  try {
    const [allUsers, rpRows] = await Promise.all([
      db.select().from(users).where(isNull(users.deletedAt)).orderBy(desc(users.createdAt)),
      db.select().from(recruiterProfiles),
    ]);

    const rpByUserId = new Map(rpRows.map((rp) => [rp.userId, rp]));
    const searchLower = filters?.search?.trim().toLowerCase() ?? '';

    const filtered = allUsers
      .filter((u) => {
        if (filters?.status && filters.status !== 'all' && u.accountStatus !== filters.status) {
          return false;
        }
        if (filters?.role && filters.role !== 'all' && u.role !== filters.role) {
          return false;
        }
        if (searchLower.length > 0) {
          const rp = rpByUserId.get(u.id);
          const hay = [
            u.fullName,
            u.email,
            u.role,
            u.assignedDepartment ?? '',
            rp?.companyName ?? '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .map((u) => {
        const rp = rpByUserId.get(u.id);
        return {
          id: u.id,
          uid: u.uid,
          email: u.email,
          fullName: u.fullName,
          role: u.role,
          accountStatus: u.accountStatus,
          assignedDepartment: u.assignedDepartment ?? null,
          staffTitle: u.staffTitle ?? null,
          companyName: rp?.companyName ?? null,
          designation: rp?.designation ?? null,
          reviewedByName: u.reviewedByName ?? null,
          reviewedAt: u.reviewedAt ? u.reviewedAt.toISOString() : null,
          rejectionReason: u.rejectionReason ?? null,
          createdAt: u.createdAt.toISOString(),
        };
      })
      .sort((a, b) => {
        // Pending approvals first
        if (a.accountStatus === 'pending_approval' && b.accountStatus !== 'pending_approval') return -1;
        if (b.accountStatus === 'pending_approval' && a.accountStatus !== 'pending_approval') return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });

    if (filters?.page && filters?.pageSize) {
      const start = Math.max(0, (filters.page - 1) * filters.pageSize);
      return filtered.slice(start, start + filters.pageSize);
    }
    return filtered;
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listAdminUsers');
    throw new InternalServerError('Unable to load user directory', { cause: err });
  }
}

export async function updateUserGovernanceRecord(params: {
  targetUserId: number;
  reviewer: UserSummary;
  input: UpdateUserGovernanceInput;
}): Promise<AdminUserRecord> {
  try {
    const existingRows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, params.targetUserId), isNull(users.deletedAt)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('User account not found');
    }

    const updateSet: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (params.input.accountStatus !== undefined) {
      updateSet.accountStatus = params.input.accountStatus;
      updateSet.reviewedByUserId = params.reviewer.id;
      updateSet.reviewedByName = params.reviewer.fullName;
      updateSet.reviewedAt = new Date();
      if (params.input.accountStatus === 'active') {
        updateSet.rejectionReason = null;
      }
    }
    if (params.input.rejectionReason !== undefined) {
      updateSet.rejectionReason = params.input.rejectionReason?.trim() || null;
    }
    if (params.input.role !== undefined) {
      updateSet.role = params.input.role;
    }
    if (params.input.assignedDepartment !== undefined) {
      updateSet.assignedDepartment = params.input.assignedDepartment?.trim() || null;
    }
    if (params.input.staffTitle !== undefined) {
      updateSet.staffTitle = params.input.staffTitle?.trim() || null;
    }
    if (params.input.resetPassword !== undefined) {
      updateSet.passwordHash = hashPassword(params.input.resetPassword);
    }

    const [updatedRows, rpRows] = await Promise.all([
      db
        .update(users)
        .set(updateSet)
        .where(eq(users.id, params.targetUserId))
        .returning(),
      db
        .select()
        .from(recruiterProfiles)
        .where(eq(recruiterProfiles.userId, params.targetUserId))
        .limit(1),
    ]);

    const u = updatedRows[0];
    if (!u) {
      throw new NotFoundError('User account not found after update');
    }
    serverCache.invalidate(`${CACHE_KEYS.USER_UID_PREFIX}${u.uid}`);
    const rp = rpRows[0];
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      accountStatus: u.accountStatus,
      assignedDepartment: u.assignedDepartment ?? null,
      staffTitle: u.staffTitle ?? null,
      companyName: rp?.companyName ?? null,
      designation: rp?.designation ?? null,
      reviewedByName: u.reviewedByName ?? null,
      reviewedAt: u.reviewedAt ? u.reviewedAt.toISOString() : null,
      rejectionReason: u.rejectionReason ?? null,
      createdAt: u.createdAt.toISOString(),
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) throw err;
    logger.error({ err, targetUserId: params.targetUserId }, 'Database query failed in updateUserGovernanceRecord');
    throw new InternalServerError('Unable to update user governance settings', { cause: err });
  }
}

export async function countPendingUserApprovals(): Promise<number> {
  try {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.accountStatus, 'pending_approval'), isNull(users.deletedAt)));
    return rows.length;
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in countPendingUserApprovals');
    return 0;
  }
}

export async function notifyAdminsPendingAccount(newUser: UserSummary): Promise<void> {
  try {
    const adminRows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), eq(users.accountStatus, 'active'), isNull(users.deletedAt)));

    if (adminRows.length === 0) return;

    await db.insert(notifications).values(
      adminRows.map((a) => ({
        userId: a.id,
        category: 'system' as const,
        title: `New ${newUser.role === 'recruiter' ? 'Recruiter' : 'Staff'} Signup Pending Approval`,
        message: `${newUser.fullName} (${newUser.email}${
          newUser.companyName ? ` · ${newUser.companyName}` : ''
        }) requested portal access and awaits Dean verification.`,
        actionUrl: '/users',
      })),
    );
  } catch (err: unknown) {
    logger.error({ err }, 'Failed to notify admins of pending account');
  }
}

export async function getStudentDocumentAccessContext(
  studentId: number,
  companyName?: string,
): Promise<{
  studentId: number;
  userId: number;
  department: string;
  employerSharingOptIn: boolean;
  appliedToCompany: boolean;
} | null> {
  try {
    const rows = await db
      .select({
        studentId: students.id,
        userId: students.userId,
        department: students.department,
      })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    const student = rows[0];
    if (!student) return null;

    const consentRows = await db
      .select({ employerSharingOptIn: privacyConsents.employerSharingOptIn })
      .from(privacyConsents)
      .where(eq(privacyConsents.userId, student.userId))
      .limit(1);

    let appliedToCompany = false;
    if (companyName) {
      const appRows = await db
        .select({ id: applications.id })
        .from(applications)
        .innerJoin(drives, eq(applications.driveId, drives.id))
        .where(
          and(
            eq(applications.studentId, studentId),
            isNull(applications.deletedAt),
            ne(applications.status, 'withdrawn'),
            ilike(drives.companyName, companyName),
          ),
        )
        .limit(1);
      appliedToCompany = appRows.length > 0;
    }

    return {
      studentId: student.studentId,
      userId: student.userId,
      department: student.department,
      employerSharingOptIn: consentRows[0]?.employerSharingOptIn ?? false,
      appliedToCompany,
    };
  } catch (err: unknown) {
    logger.error({ err, studentId }, 'Database query failed in getStudentDocumentAccessContext');
    return null;
  }
}
