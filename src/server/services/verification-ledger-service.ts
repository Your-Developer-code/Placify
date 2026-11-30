import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  departmentMatches,
  isDepartmentCoordinator,
  type BulkOperationResult,
  type BulkResolveDiscrepanciesInput,
  type DiscrepancyReasonCode,
  type DiscrepancyStatus,
  type DocumentOcrExtractResponse,
  type DriveHrRosterCandidate,
  type DriveHrRosterResponse,
  type DriveHrSignoffInput,
  type DriveRosterSignoffRecord,
  type LedgerSourceType,
  type LedgerSyncRequestInput,
  type MassDiscrepancyNotifyInput,
  type MassDiscrepancyNotifyResult,
  type MassDiscrepancyPreviewResponse,
  type MassDiscrepancyStudentSummary,
  type ResolveDiscrepancyInput,
  type StudentDiscrepancyResponseInput,
  type UserSummary,
  type VerificationDiscrepancyQueueResponse,
  type VerificationDiscrepancyRecord,
  type VerificationSyncRunRecord,
} from '../../contracts/index.ts';
import { db } from '../../db/index.ts';
import {
  applications,
  collegeLedgerRecords,
  driveRosterSignoffs,
  privacyConsents,
  studentDocuments,
  students,
  users,
  verificationDiscrepancies,
  verificationSyncRuns,
} from '../../db/schema.ts';
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../errors.ts';
import { logger } from '../logger.ts';
import {
  escapeCsvCell,
  evaluateStudentDriveEligibility,
  recordAuditLog,
} from '../repositories/operations-repository.ts';
import {
  createNotificationRecord,
  findDriveById,
  getStudentPortfolioByStudentId,
  getStudentProfileByUserId,
} from '../repositories/placement-repository.ts';

export interface CollegeLedgerRecordInput {
  rollNumber: string;
  department: string;
  graduationYear: number;
  cgpa: number;
  tenthPercentage: number;
  twelfthPercentage: number;
  activeBacklogs: number;
}

export interface CollegeLedgerAdapter {
  sourceType: LedgerSourceType;
  fetchBatchRecords(params: {
    batchYear: number;
    departmentScope?: string | null;
    csvText?: string;
  }): Promise<CollegeLedgerRecordInput[]>;
}

const ACTIVE_DISCREPANCY_STATUSES: readonly DiscrepancyStatus[] = ['open', 'student_submitted_fix'];

function resolveStaffDepartmentScope(actor: UserSummary): string | null {
  if (actor.role === 'staff' && actor.assignedDepartment) {
    return actor.assignedDepartment;
  }
  return null;
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function formatNumberFixed(val: number, decimals = 2): string {
  return val.toFixed(decimals);
}

/**
 * MockCollegeLedgerAdapter:
 * Deterministically simulates a KLE Tech Exam Cell / University ERP export from synthetic cohort rows:
 * - ~85% of students match cleanly (proving zero-touch auto-verification).
 * - ~10% have realistic mismatches (CGPA inflation, undisclosed backlog, board percentage drift)
 *   including repeatable demo discrepancies on SYN27ECE002 and SYN27MEC003 while leaving SYN27CSE001 clean.
 * - ~5% are omitted from the ERP snapshot to test missing-ledger handling.
 */
export const MockCollegeLedgerAdapter: CollegeLedgerAdapter = {
  sourceType: 'mock_erp',
  async fetchBatchRecords({ batchYear, departmentScope }) {
    const conditions = [eq(students.graduationYear, batchYear), isNull(users.deletedAt)];
    if (departmentScope) {
      conditions.push(eq(students.department, departmentScope));
    }

    const rows = await db
      .select({
        student: students,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(and(...conditions))
      .orderBy(students.id);

    const records: CollegeLedgerRecordInput[] = [];
    for (let idx = 0; idx < rows.length; idx += 1) {
      const s = rows[idx]!.student;
      const baseCgpa = Number(s.cgpa);
      const baseTenth = Number(s.tenthPercentage ?? 85);
      const baseTwelfth = Number(s.twelfthPercentage ?? 84);

      if (s.rollNumber === 'SYN27CSE001') {
        // Keep primary interactive demo student cleanly verified by default
        records.push({
          rollNumber: s.rollNumber,
          department: s.department,
          graduationYear: s.graduationYear,
          cgpa: baseCgpa,
          tenthPercentage: baseTenth,
          twelfthPercentage: baseTwelfth,
          activeBacklogs: s.activeBacklogs,
        });
        continue;
      }

      if (s.rollNumber === 'SYN27ECE002') {
        // Deterministic CGPA discrepancy for officer review & student correction demos
        records.push({
          rollNumber: s.rollNumber,
          department: s.department,
          graduationYear: s.graduationYear,
          cgpa: Number(Math.max(5.5, baseCgpa - 0.48).toFixed(2)),
          tenthPercentage: baseTenth,
          twelfthPercentage: baseTwelfth,
          activeBacklogs: s.activeBacklogs,
        });
        continue;
      }

      if (s.rollNumber === 'SYN27MEC003') {
        // Deterministic undisclosed backlog + board percentage delta
        records.push({
          rollNumber: s.rollNumber,
          department: s.department,
          graduationYear: s.graduationYear,
          cgpa: baseCgpa,
          tenthPercentage: Number(Math.max(55, baseTenth - 4.5).toFixed(2)),
          twelfthPercentage: baseTwelfth,
          activeBacklogs: s.activeBacklogs + 1,
        });
        continue;
      }

      // ~5% simulated missing/transfer USN in ERP export
      if (idx % 20 === 19) {
        continue;
      }

      // ~10% deterministic mismatches across synthetic cohort
      if (idx % 10 === 4) {
        records.push({
          rollNumber: s.rollNumber,
          department: s.department,
          graduationYear: s.graduationYear,
          cgpa: Number(Math.max(5.5, baseCgpa - 0.42).toFixed(2)),
          tenthPercentage: baseTenth,
          twelfthPercentage: baseTwelfth,
          activeBacklogs: s.activeBacklogs,
        });
        continue;
      }

      if (idx % 10 === 7) {
        records.push({
          rollNumber: s.rollNumber,
          department: s.department,
          graduationYear: s.graduationYear,
          cgpa: baseCgpa,
          tenthPercentage: baseTenth,
          twelfthPercentage: Number(Math.max(55, baseTwelfth - 3.2).toFixed(2)),
          activeBacklogs: s.activeBacklogs + 1,
        });
        continue;
      }

      records.push({
        rollNumber: s.rollNumber,
        department: s.department,
        graduationYear: s.graduationYear,
        cgpa: baseCgpa,
        tenthPercentage: baseTenth,
        twelfthPercentage: baseTwelfth,
        activeBacklogs: s.activeBacklogs,
      });
    }

    return records;
  },
};

function parseCsvLineSimple(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export const RegistrarCsvLedgerAdapter: CollegeLedgerAdapter = {
  sourceType: 'registrar_csv',
  async fetchBatchRecords({ batchYear, departmentScope, csvText }) {
    if (!csvText || csvText.trim().length === 0) {
      throw new BadRequestError('Upload or paste a Registrar CSV export containing student USNs and grades.');
    }

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      throw new BadRequestError('Registrar CSV must contain a header row and at least one student ledger row.');
    }

    const headers = parseCsvLineSimple(lines[0]!).map((h) => h.toLowerCase().replace(/[\s_-]+/g, ''));
    const idxRoll = headers.findIndex((h) => h === 'rollnumber' || h === 'usn');
    const idxDept = headers.findIndex((h) => h === 'department' || h === 'branch');
    const idxYear = headers.findIndex((h) => h === 'graduationyear' || h === 'batch');
    const idxCgpa = headers.indexOf('cgpa');
    const idxTenth = headers.findIndex((h) => h === 'tenthpercentage' || h === '10th');
    const idxTwelfth = headers.findIndex((h) => h === 'twelfthpercentage' || h === '12th');
    const idxBacklogs = headers.findIndex((h) => h === 'activebacklogs' || h === 'backlogs');

    if (idxRoll === -1 || idxDept === -1 || idxCgpa === -1) {
      throw new BadRequestError(
        'Registrar CSV requires columns: rollNumber (or usn), department, cgpa (optional: graduationYear, tenthPercentage, twelfthPercentage, activeBacklogs).',
      );
    }

    const records: CollegeLedgerRecordInput[] = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cells = parseCsvLineSimple(lines[i]!);
      const rollNumber = (cells[idxRoll] ?? '').trim().toUpperCase();
      const department = (cells[idxDept] ?? '').trim();
      const cgpa = Number(cells[idxCgpa] ?? '');
      const graduationYear = idxYear !== -1 && cells[idxYear] ? Number(cells[idxYear]) : batchYear;
      const tenthPercentage = idxTenth !== -1 && cells[idxTenth] ? Number(cells[idxTenth]) : 85;
      const twelfthPercentage = idxTwelfth !== -1 && cells[idxTwelfth] ? Number(cells[idxTwelfth]) : 84;
      const activeBacklogs = idxBacklogs !== -1 && cells[idxBacklogs] ? Number(cells[idxBacklogs]) : 0;

      if (!rollNumber || !department || !Number.isFinite(cgpa) || cgpa < 0 || cgpa > 10) {
        throw new BadRequestError(`Invalid ledger values at CSV row ${i + 1} (${rollNumber || 'missing USN'}).`);
      }
      if (departmentScope && !departmentMatches(department, [departmentScope])) {
        continue;
      }

      records.push({
        rollNumber,
        department,
        graduationYear: Number.isInteger(graduationYear) ? graduationYear : batchYear,
        cgpa: Number(cgpa.toFixed(2)),
        tenthPercentage: Number.isFinite(tenthPercentage) ? Number(tenthPercentage.toFixed(2)) : 85,
        twelfthPercentage: Number.isFinite(twelfthPercentage) ? Number(twelfthPercentage.toFixed(2)) : 84,
        activeBacklogs: Number.isInteger(activeBacklogs) && activeBacklogs >= 0 ? activeBacklogs : 0,
      });
    }

    if (records.length === 0) {
      throw new BadRequestError('No matching student ledger rows found in uploaded Registrar CSV.');
    }

    return records;
  },
};

function toSyncRunRecord(row: typeof verificationSyncRuns.$inferSelect): VerificationSyncRunRecord {
  return {
    id: row.id,
    triggeredByUserId: row.triggeredByUserId,
    triggeredByName: row.triggeredByName,
    adapterType: row.adapterType,
    batchYear: row.batchYear,
    totalRecords: row.totalRecords,
    autoVerifiedCount: row.autoVerifiedCount,
    discrepancyCount: row.discrepancyCount,
    unmatchedRollCount: row.unmatchedRollCount,
    status: row.status,
    summaryNote: row.summaryNote,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

function buildFieldDiffs(
  student: typeof students.$inferSelect,
  ledger: CollegeLedgerRecordInput,
): Array<{
  fieldName: string;
  studentClaimedValue: string;
  ledgerOfficialValue: string;
  reasonCode: DiscrepancyReasonCode;
}> {
  const diffs: Array<{
    fieldName: string;
    studentClaimedValue: string;
    ledgerOfficialValue: string;
    reasonCode: DiscrepancyReasonCode;
  }> = [];

  const studentCgpa = Number(student.cgpa);
  if (Math.abs(studentCgpa - ledger.cgpa) > 0.01) {
    diffs.push({
      fieldName: 'cgpa',
      studentClaimedValue: formatNumberFixed(studentCgpa, 2),
      ledgerOfficialValue: formatNumberFixed(ledger.cgpa, 2),
      reasonCode: 'CGPA_MISMATCH',
    });
  }

  if (student.activeBacklogs !== ledger.activeBacklogs) {
    diffs.push({
      fieldName: 'active_backlogs',
      studentClaimedValue: String(student.activeBacklogs),
      ledgerOfficialValue: String(ledger.activeBacklogs),
      reasonCode: 'UNDISCLOSED_BACKLOG',
    });
  }

  if (!departmentMatches(student.department, [ledger.department])) {
    diffs.push({
      fieldName: 'department',
      studentClaimedValue: student.department,
      ledgerOfficialValue: ledger.department,
      reasonCode: 'BRANCH_CODE_MISMATCH',
    });
  }

  if (student.graduationYear !== ledger.graduationYear) {
    diffs.push({
      fieldName: 'graduation_year',
      studentClaimedValue: String(student.graduationYear),
      ledgerOfficialValue: String(ledger.graduationYear),
      reasonCode: 'GRADUATION_YEAR_MISMATCH',
    });
  }

  const studentTenth = Number(student.tenthPercentage ?? 85);
  if (Math.abs(studentTenth - ledger.tenthPercentage) > 0.1) {
    diffs.push({
      fieldName: 'tenth_percentage',
      studentClaimedValue: formatNumberFixed(studentTenth, 2),
      ledgerOfficialValue: formatNumberFixed(ledger.tenthPercentage, 2),
      reasonCode: 'BOARD_MARKS_MISMATCH',
    });
  }

  const studentTwelfth = Number(student.twelfthPercentage ?? 84);
  if (Math.abs(studentTwelfth - ledger.twelfthPercentage) > 0.1) {
    diffs.push({
      fieldName: 'twelfth_percentage',
      studentClaimedValue: formatNumberFixed(studentTwelfth, 2),
      ledgerOfficialValue: formatNumberFixed(ledger.twelfthPercentage, 2),
      reasonCode: 'BOARD_MARKS_MISMATCH',
    });
  }

  return diffs;
}

async function refreshStudentOpenDiscrepancyState(params: {
  studentId: number;
  actorName?: string;
  actorUserId?: number | null;
  promoteIfZero?: boolean;
  note?: string;
}): Promise<number> {
  const activeRows = await db
    .select({ id: verificationDiscrepancies.id })
    .from(verificationDiscrepancies)
    .where(
      and(
        eq(verificationDiscrepancies.studentId, params.studentId),
        inArray(verificationDiscrepancies.status, [...ACTIVE_DISCREPANCY_STATUSES]),
      ),
    );

  const openCount = activeRows.length;
  const updateSet: Partial<typeof students.$inferInsert> = {
    openDiscrepancyCount: openCount,
    updatedAt: new Date(),
  };

  if (openCount === 0 && params.promoteIfZero) {
    updateSet.academicVerificationStatus = 'verified';
    updateSet.academicVerifiedByUserId = params.actorUserId ?? null;
    updateSet.academicVerifiedByName = params.actorName ?? 'College Ledger Reconciliation';
    updateSet.academicVerificationNote =
      params.note ?? 'All academic attributes reconciled against official college ledger.';
    updateSet.academicVerifiedAt = new Date();
    updateSet.verificationSource = 'college_ledger';
  } else if (openCount > 0) {
    updateSet.academicVerificationStatus = 'needs_revision';
  }

  await db.update(students).set(updateSet).where(eq(students.id, params.studentId));
  return openCount;
}

export async function runCollegeLedgerSyncService(
  actor: UserSummary,
  input: LedgerSyncRequestInput,
): Promise<{
  syncRun: VerificationSyncRunRecord;
  dryRun: boolean;
}> {
  const departmentScope = resolveStaffDepartmentScope(actor);
  const adapter = input.adapter === 'registrar_csv' ? RegistrarCsvLedgerAdapter : MockCollegeLedgerAdapter;
  const ledgerRows = await adapter.fetchBatchRecords({
    batchYear: input.batchYear,
    departmentScope,
    csvText: input.csvText,
  });

  const rollNumbers = ledgerRows.map((r) => r.rollNumber);
  const studentRows =
    rollNumbers.length > 0
      ? await db
          .select({
            student: students,
            user: users,
          })
          .from(students)
          .innerJoin(users, eq(students.userId, users.id))
          .where(inArray(students.rollNumber, rollNumbers))
      : [];

  const studentByRoll = new Map(studentRows.map((r) => [r.student.rollNumber, r]));

  let autoVerifiedCount = 0;
  let discrepancyCount = 0;
  let unmatchedRollCount = 0;

  if (input.dryRun) {
    for (const rec of ledgerRows) {
      const matched = studentByRoll.get(rec.rollNumber);
      if (!matched) {
        unmatchedRollCount += 1;
        continue;
      }
      const diffs = buildFieldDiffs(matched.student, rec);
      if (diffs.length === 0) {
        autoVerifiedCount += 1;
      } else {
        discrepancyCount += diffs.length;
      }
    }

    const nowIso = new Date().toISOString();
    return {
      dryRun: true,
      syncRun: {
        id: 0,
        triggeredByUserId: actor.id,
        triggeredByName: actor.fullName,
        adapterType: adapter.sourceType,
        batchYear: input.batchYear,
        totalRecords: ledgerRows.length,
        autoVerifiedCount,
        discrepancyCount,
        unmatchedRollCount,
        status: 'completed',
        summaryNote: `Dry-run preview: ${autoVerifiedCount} ready for auto-verification, ${discrepancyCount} discrepancy field(s) detected, ${unmatchedRollCount} unmatched USN(s).`,
        createdAt: nowIso,
        completedAt: nowIso,
      },
    };
  }

  const insertedRun = await db
    .insert(verificationSyncRuns)
    .values({
      triggeredByUserId: actor.id,
      triggeredByName: actor.fullName,
      adapterType: adapter.sourceType,
      batchYear: input.batchYear,
      totalRecords: ledgerRows.length,
      status: 'running',
    })
    .returning();
  const syncRunRow = insertedRun[0]!;
  const now = new Date();

  const notifiedStudentUserIds = new Set<number>();

  for (const rec of ledgerRows) {
    const matched = studentByRoll.get(rec.rollNumber);
    const rawChecksum = sha256(
      `${rec.rollNumber}|${rec.department}|${rec.graduationYear}|${rec.cgpa.toFixed(2)}|${rec.tenthPercentage.toFixed(2)}|${rec.twelfthPercentage.toFixed(2)}|${rec.activeBacklogs}`,
    );

    await db
      .insert(collegeLedgerRecords)
      .values({
        rollNumber: rec.rollNumber,
        studentId: matched?.student.id ?? null,
        department: rec.department,
        graduationYear: rec.graduationYear,
        cgpa: rec.cgpa.toFixed(2),
        tenthPercentage: rec.tenthPercentage.toFixed(2),
        twelfthPercentage: rec.twelfthPercentage.toFixed(2),
        activeBacklogs: rec.activeBacklogs,
        ledgerSource: adapter.sourceType,
        syncRunId: syncRunRow.id,
        rawChecksum,
        lastSyncedAt: now,
      })
      .onConflictDoUpdate({
        target: collegeLedgerRecords.rollNumber,
        set: {
          studentId: matched?.student.id ?? null,
          department: rec.department,
          graduationYear: rec.graduationYear,
          cgpa: rec.cgpa.toFixed(2),
          tenthPercentage: rec.tenthPercentage.toFixed(2),
          twelfthPercentage: rec.twelfthPercentage.toFixed(2),
          activeBacklogs: rec.activeBacklogs,
          ledgerSource: adapter.sourceType,
          syncRunId: syncRunRow.id,
          rawChecksum,
          lastSyncedAt: now,
        },
      });

    if (!matched) {
      unmatchedRollCount += 1;
      continue;
    }

    const diffs = buildFieldDiffs(matched.student, rec);
    const diffFields = new Set(diffs.map((d) => d.fieldName));

    // Close existing open discrepancies for fields that now match the ledger
    const existingActive = await db
      .select()
      .from(verificationDiscrepancies)
      .where(
        and(
          eq(verificationDiscrepancies.studentId, matched.student.id),
          inArray(verificationDiscrepancies.status, [...ACTIVE_DISCREPANCY_STATUSES]),
        ),
      );

    for (const oldDisc of existingActive) {
      if (!diffFields.has(oldDisc.fieldName)) {
        await db
          .update(verificationDiscrepancies)
          .set({
            status: 'resolved_synced_to_ledger',
            resolvedByUserId: actor.id,
            resolvedByName: `Ledger Sync (${actor.fullName})`,
            resolutionNote: 'Automatically resolved during college ledger re-sync (values now match).',
            resolvedAt: now,
            updatedAt: now,
          })
          .where(eq(verificationDiscrepancies.id, oldDisc.id));
      }
    }

    if (diffs.length === 0) {
      await db
        .update(students)
        .set({
          academicVerificationStatus: 'verified',
          academicVerifiedByUserId: actor.id,
          academicVerifiedByName: `${adapter.sourceType === 'mock_erp' ? 'Mock ERP Ledger' : 'Registrar CSV Ledger'} · ${actor.fullName}`,
          academicVerificationNote: `Deterministic ledger match confirmed (Run #${syncRunRow.id}).`,
          academicVerifiedAt: now,
          lastLedgerSyncedAt: now,
          openDiscrepancyCount: 0,
          verificationSource: 'college_ledger',
          updatedAt: now,
        })
        .where(eq(students.id, matched.student.id));
      autoVerifiedCount += 1;
    } else {
      for (const diff of diffs) {
        const existingSameField = existingActive.find((d) => d.fieldName === diff.fieldName);
        if (existingSameField) {
          await db
            .update(verificationDiscrepancies)
            .set({
              syncRunId: syncRunRow.id,
              studentClaimedValue: diff.studentClaimedValue,
              ledgerOfficialValue: diff.ledgerOfficialValue,
              reasonCode: diff.reasonCode,
              updatedAt: now,
            })
            .where(eq(verificationDiscrepancies.id, existingSameField.id));
        } else {
          await db.insert(verificationDiscrepancies).values({
            studentId: matched.student.id,
            syncRunId: syncRunRow.id,
            fieldName: diff.fieldName,
            studentClaimedValue: diff.studentClaimedValue,
            ledgerOfficialValue: diff.ledgerOfficialValue,
            severity: 'blocking',
            status: 'open',
            reasonCode: diff.reasonCode,
          });
        }
        discrepancyCount += 1;
      }

      await db
        .update(students)
        .set({
          academicVerificationStatus: 'needs_revision',
          lastLedgerSyncedAt: now,
          openDiscrepancyCount: diffs.length,
          verificationSource: 'college_ledger',
          updatedAt: now,
        })
        .where(eq(students.id, matched.student.id));

      if (!notifiedStudentUserIds.has(matched.user.id)) {
        notifiedStudentUserIds.add(matched.user.id);
        await createNotificationRecord({
          userId: matched.user.id,
          category: 'system',
          title: 'Academic Record Mismatch Detected',
          message: `College ledger sync flagged ${diffs.length} mismatch(es) (${diffs.map((d) => d.fieldName).join(', ')}). Review and accept or submit official evidence in My Dossier.`,
          actionUrl: '/profile',
        });
      }
    }
  }

  const summaryNote = `Synced ${ledgerRows.length} Batch ${input.batchYear} record(s) via ${adapter.sourceType}: ${autoVerifiedCount} auto-verified, ${discrepancyCount} field discrepancy(s), ${unmatchedRollCount} unmatched USN(s).`;

  const updatedRunRows = await db
    .update(verificationSyncRuns)
    .set({
      autoVerifiedCount,
      discrepancyCount,
      unmatchedRollCount,
      status: 'completed',
      summaryNote,
      completedAt: new Date(),
    })
    .where(eq(verificationSyncRuns.id, syncRunRow.id))
    .returning();

  await recordAuditLog({
    actor,
    action: 'COLLEGE_LEDGER_SYNCED',
    entityType: 'verification_sync_run',
    entityId: syncRunRow.id,
    summary: summaryNote,
    metadata: {
      adapterType: adapter.sourceType,
      batchYear: input.batchYear,
      totalRecords: ledgerRows.length,
      autoVerifiedCount,
      discrepancyCount,
      unmatchedRollCount,
    },
  });

  return {
    dryRun: false,
    syncRun: toSyncRunRecord(updatedRunRows[0]!),
  };
}

export async function listSyncRunsService(limit = 10): Promise<VerificationSyncRunRecord[]> {
  const rows = await db
    .select()
    .from(verificationSyncRuns)
    .orderBy(desc(verificationSyncRuns.createdAt))
    .limit(limit);
  return rows.map(toSyncRunRecord);
}

export async function listDiscrepancyQueueService(
  actor: UserSummary,
  filters?: { status?: string; search?: string; batchYear?: number },
): Promise<VerificationDiscrepancyQueueResponse> {
  const deptScope = resolveStaffDepartmentScope(actor);

  const conditions = [isNull(users.deletedAt)];
  if (deptScope) {
    conditions.push(eq(students.department, deptScope));
  }
  if (filters?.batchYear) {
    conditions.push(eq(students.graduationYear, filters.batchYear));
  }

  const [discrepancyRows, syncRuns, studentMetricsRows] = await Promise.all([
    db
      .select({
        disc: verificationDiscrepancies,
        student: students,
        user: users,
      })
      .from(verificationDiscrepancies)
      .innerJoin(students, eq(verificationDiscrepancies.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .where(and(...conditions))
      .orderBy(desc(verificationDiscrepancies.updatedAt)),
    listSyncRunsService(8),
    db
      .select({
        id: students.id,
        academicVerificationStatus: students.academicVerificationStatus,
        openDiscrepancyCount: students.openDiscrepancyCount,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(
        and(
          eq(students.graduationYear, filters?.batchYear ?? 2027),
          isNull(users.deletedAt),
          ...(deptScope ? [eq(students.department, deptScope)] : []),
        ),
      ),
  ]);

  let openCount = 0;
  let studentFixCount = 0;
  let resolvedCount = 0;
  const blockingStudentIds = new Set<number>();

  const mapped: VerificationDiscrepancyRecord[] = [];
  const searchLower = filters?.search?.trim().toLowerCase() ?? '';

  for (const row of discrepancyRows) {
    if (row.disc.status === 'open') {
      openCount += 1;
      blockingStudentIds.add(row.student.id);
    } else if (row.disc.status === 'student_submitted_fix') {
      studentFixCount += 1;
      blockingStudentIds.add(row.student.id);
    } else {
      resolvedCount += 1;
    }

    const statusMatch =
      !filters?.status ||
      filters.status === 'all' ||
      (filters.status === 'active'
        ? row.disc.status === 'open' || row.disc.status === 'student_submitted_fix'
        : row.disc.status === filters.status);

    const searchMatch =
      searchLower.length === 0 ||
      row.user.fullName.toLowerCase().includes(searchLower) ||
      row.student.rollNumber.toLowerCase().includes(searchLower) ||
      row.student.department.toLowerCase().includes(searchLower) ||
      row.disc.fieldName.toLowerCase().includes(searchLower) ||
      row.disc.reasonCode.toLowerCase().includes(searchLower);

    if (statusMatch && searchMatch) {
      mapped.push({
        id: row.disc.id,
        studentId: row.student.id,
        studentName: row.user.fullName,
        studentRollNumber: row.student.rollNumber,
        studentDepartment: row.student.department,
        graduationYear: row.student.graduationYear,
        syncRunId: row.disc.syncRunId,
        fieldName: row.disc.fieldName,
        studentClaimedValue: row.disc.studentClaimedValue,
        ledgerOfficialValue: row.disc.ledgerOfficialValue,
        severity: row.disc.severity,
        status: row.disc.status,
        reasonCode: row.disc.reasonCode as DiscrepancyReasonCode,
        studentExplanation: row.disc.studentExplanation,
        evidenceDocumentId: row.disc.evidenceDocumentId,
        resolvedByName: row.disc.resolvedByName,
        resolutionNote: row.disc.resolutionNote,
        createdAt: row.disc.createdAt.toISOString(),
        updatedAt: row.disc.updatedAt.toISOString(),
        resolvedAt: row.disc.resolvedAt ? row.disc.resolvedAt.toISOString() : null,
      });
    }
  }

  return {
    summary: {
      openCount,
      studentFixCount,
      resolvedCount,
      blockingStudentsCount: blockingStudentIds.size,
      verifiedStudentsCount: studentMetricsRows.filter(
        (s) => s.academicVerificationStatus === 'verified' && s.openDiscrepancyCount === 0,
      ).length,
      totalCohortStudentsCount: studentMetricsRows.length,
    },
    latestSyncRun: syncRuns[0] ?? null,
    syncRuns,
    discrepancies: mapped,
  };
}

function buildStudentFieldPatch(fieldName: string, rawValue: string): Partial<typeof students.$inferInsert> {
  if (fieldName === 'cgpa') {
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0 || num > 10) {
      throw new BadRequestError('CGPA must be a valid number between 0.00 and 10.00');
    }
    return { cgpa: num.toFixed(2) };
  }
  if (fieldName === 'tenth_percentage') {
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      throw new BadRequestError('10th percentage must be between 0 and 100');
    }
    return { tenthPercentage: num.toFixed(2) };
  }
  if (fieldName === 'twelfth_percentage') {
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      throw new BadRequestError('12th percentage must be between 0 and 100');
    }
    return { twelfthPercentage: num.toFixed(2) };
  }
  if (fieldName === 'active_backlogs') {
    const num = Number(rawValue);
    if (!Number.isInteger(num) || num < 0 || num > 20) {
      throw new BadRequestError('Active backlogs must be a non-negative integer');
    }
    return { activeBacklogs: num };
  }
  if (fieldName === 'department') {
    if (!rawValue.trim()) {
      throw new BadRequestError('Department cannot be empty');
    }
    return { department: rawValue.trim() };
  }
  if (fieldName === 'graduation_year') {
    const num = Number(rawValue);
    if (!Number.isInteger(num) || num < 2019 || num > 2032) {
      throw new BadRequestError('Graduation year must be between 2019 and 2032');
    }
    return { graduationYear: num };
  }
  return {};
}

export async function resolveDiscrepancyService(
  actor: UserSummary,
  discrepancyId: number,
  input: ResolveDiscrepancyInput,
): Promise<VerificationDiscrepancyRecord> {
  const rows = await db
    .select({
      disc: verificationDiscrepancies,
      student: students,
      user: users,
    })
    .from(verificationDiscrepancies)
    .innerJoin(students, eq(verificationDiscrepancies.studentId, students.id))
    .innerJoin(users, eq(students.userId, users.id))
    .where(eq(verificationDiscrepancies.id, discrepancyId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new NotFoundError('Verification discrepancy not found');
  }

  const deptScope = resolveStaffDepartmentScope(actor);
  if (deptScope && row.student.department !== deptScope) {
    throw new ForbiddenError(`Department coordinator access is restricted to ${deptScope} discrepancies`);
  }

  const now = new Date();
  let nextStatus: DiscrepancyStatus = 'resolved_synced_to_ledger';
  let resolvedAt: Date | null = now;
  let promoteIfZero = true;
  let summaryText = '';

  if (input.action === 'sync_to_ledger') {
    const patch = buildStudentFieldPatch(row.disc.fieldName, row.disc.ledgerOfficialValue);
    await db.update(students).set({ ...patch, updatedAt: now }).where(eq(students.id, row.student.id));
    nextStatus = 'resolved_synced_to_ledger';
    summaryText = `Synced ${row.student.rollNumber} ${row.disc.fieldName} from ${row.disc.studentClaimedValue} to official college ledger value ${row.disc.ledgerOfficialValue}.`;
  } else if (input.action === 'approve_override') {
    nextStatus = 'resolved_officer_override';
    summaryText = `Approved officer override on ${row.student.rollNumber} ${row.disc.fieldName} (kept ${row.disc.studentClaimedValue} over ledger ${row.disc.ledgerOfficialValue}).`;
  } else if (input.action === 'request_student_correction') {
    nextStatus = 'open';
    resolvedAt = null;
    promoteIfZero = false;
    summaryText = `Requested student correction from ${row.student.rollNumber} for ${row.disc.fieldName} (${row.disc.studentClaimedValue} vs ledger ${row.disc.ledgerOfficialValue}).`;
  } else {
    nextStatus = 'dismissed';
    summaryText = `Dismissed discrepancy #${row.disc.id} on ${row.student.rollNumber} (${row.disc.fieldName}).`;
  }

  const updatedRows = await db
    .update(verificationDiscrepancies)
    .set({
      status: nextStatus,
      resolvedByUserId: resolvedAt ? actor.id : null,
      resolvedByName: resolvedAt ? actor.fullName : null,
      resolutionNote: input.resolutionNote?.trim() || null,
      resolvedAt,
      updatedAt: now,
    })
    .where(eq(verificationDiscrepancies.id, discrepancyId))
    .returning();

  await refreshStudentOpenDiscrepancyState({
    studentId: row.student.id,
    actorName: actor.fullName,
    actorUserId: actor.id,
    promoteIfZero,
    note: input.resolutionNote?.trim() || summaryText,
  });

  await createNotificationRecord({
    userId: row.user.id,
    category: 'system',
    title:
      input.action === 'request_student_correction'
        ? `Correction Required: ${row.disc.fieldName}`
        : `Verification Updated: ${row.disc.fieldName}`,
    message:
      input.resolutionNote?.trim() ||
      (input.action === 'sync_to_ledger'
        ? `Your ${row.disc.fieldName} was updated to the official college ledger value (${row.disc.ledgerOfficialValue}).`
        : summaryText),
    actionUrl: '/profile',
  });

  await recordAuditLog({
    actor,
    action: 'DISCREPANCY_RESOLVED',
    entityType: 'verification_discrepancy',
    entityId: discrepancyId,
    summary: summaryText,
    metadata: {
      studentId: row.student.id,
      rollNumber: row.student.rollNumber,
      fieldName: row.disc.fieldName,
      reasonCode: row.disc.reasonCode,
      action: input.action,
      before: {
        status: row.disc.status,
        claimedValue: row.disc.studentClaimedValue,
      },
      after: {
        status: nextStatus,
        officialValue: row.disc.ledgerOfficialValue,
      },
      resolutionNote: input.resolutionNote?.trim() || null,
    },
  });

  const updated = updatedRows[0]!;
  return {
    id: updated.id,
    studentId: row.student.id,
    studentName: row.user.fullName,
    studentRollNumber: row.student.rollNumber,
    studentDepartment: row.student.department,
    graduationYear: row.student.graduationYear,
    syncRunId: updated.syncRunId,
    fieldName: updated.fieldName,
    studentClaimedValue: updated.studentClaimedValue,
    ledgerOfficialValue: updated.ledgerOfficialValue,
    severity: updated.severity,
    status: updated.status,
    reasonCode: updated.reasonCode as DiscrepancyReasonCode,
    studentExplanation: updated.studentExplanation,
    evidenceDocumentId: updated.evidenceDocumentId,
    resolvedByName: updated.resolvedByName,
    resolutionNote: updated.resolutionNote,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
    resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
  };
}

export async function bulkResolveDiscrepanciesService(
  actor: UserSummary,
  input: BulkResolveDiscrepanciesInput,
): Promise<BulkOperationResult> {
  let succeededCount = 0;
  const succeededIds: number[] = [];
  const skipped: Array<{ id: number; label: string; reason: string }> = [];

  for (const id of input.discrepancyIds) {
    try {
      await resolveDiscrepancyService(actor, id, {
        action: input.action,
        resolutionNote: input.resolutionNote,
      });
      succeededCount += 1;
      succeededIds.push(id);
    } catch (err: unknown) {
      skipped.push({
        id,
        label: `Discrepancy #${id}`,
        reason: err instanceof Error ? err.message : 'Unable to resolve discrepancy',
      });
    }
  }

  return {
    action: input.action,
    totalRequested: input.discrepancyIds.length,
    succeededCount,
    skippedCount: skipped.length,
    succeededIds,
    skipped,
    summary: `Resolved ${succeededCount} of ${input.discrepancyIds.length} discrepancies via ${input.action.replace(/_/g, ' ')}.`,
  };
}

export async function listMyDiscrepanciesService(
  user: UserSummary,
): Promise<VerificationDiscrepancyRecord[]> {
  const profile = await getStudentProfileByUserId(user.id);
  if (!profile) {
    throw new NotFoundError('Student profile not found');
  }

  const rows = await db
    .select()
    .from(verificationDiscrepancies)
    .where(eq(verificationDiscrepancies.studentId, profile.id))
    .orderBy(desc(verificationDiscrepancies.updatedAt));

  return rows.map((d) => ({
    id: d.id,
    studentId: profile.id,
    studentName: profile.fullName,
    studentRollNumber: profile.rollNumber,
    studentDepartment: profile.department,
    graduationYear: profile.graduationYear,
    syncRunId: d.syncRunId,
    fieldName: d.fieldName,
    studentClaimedValue: d.studentClaimedValue,
    ledgerOfficialValue: d.ledgerOfficialValue,
    severity: d.severity,
    status: d.status,
    reasonCode: d.reasonCode as DiscrepancyReasonCode,
    studentExplanation: d.studentExplanation,
    evidenceDocumentId: d.evidenceDocumentId,
    resolvedByName: d.resolvedByName,
    resolutionNote: d.resolutionNote,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    resolvedAt: d.resolvedAt ? d.resolvedAt.toISOString() : null,
  }));
}

export async function respondMyDiscrepancyService(
  user: UserSummary,
  discrepancyId: number,
  input: StudentDiscrepancyResponseInput,
): Promise<VerificationDiscrepancyRecord> {
  const profile = await getStudentProfileByUserId(user.id);
  if (!profile) {
    throw new NotFoundError('Student profile not found');
  }

  const rows = await db
    .select()
    .from(verificationDiscrepancies)
    .where(eq(verificationDiscrepancies.id, discrepancyId))
    .limit(1);
  const disc = rows[0];
  if (!disc || disc.studentId !== profile.id) {
    throw new NotFoundError('Verification discrepancy not found on your dossier');
  }

  const now = new Date();
  if (input.action === 'accept_ledger') {
    const patch = buildStudentFieldPatch(disc.fieldName, disc.ledgerOfficialValue);
    await db.update(students).set({ ...patch, updatedAt: now }).where(eq(students.id, profile.id));

    await db
      .update(verificationDiscrepancies)
      .set({
        status: 'resolved_synced_to_ledger',
        studentExplanation: 'Student accepted official college ledger record.',
        resolvedByUserId: user.id,
        resolvedByName: `${profile.fullName} (Accepted College Record)`,
        resolutionNote: `Synced ${disc.fieldName} to ${disc.ledgerOfficialValue} via student portal.`,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(eq(verificationDiscrepancies.id, disc.id));

    await refreshStudentOpenDiscrepancyState({
      studentId: profile.id,
      actorName: 'College Ledger Self-Reconciliation',
      actorUserId: user.id,
      promoteIfZero: true,
      note: `Student accepted official college ledger value (${disc.ledgerOfficialValue}) for ${disc.fieldName}.`,
    });

    await recordAuditLog({
      actor: user,
      action: 'STUDENT_ACCEPTED_LEDGER_VALUE',
      entityType: 'verification_discrepancy',
      entityId: disc.id,
      summary: `${profile.rollNumber} accepted official college ledger value (${disc.ledgerOfficialValue}) for ${disc.fieldName}.`,
      metadata: {
        fieldName: disc.fieldName,
        before: disc.studentClaimedValue,
        after: disc.ledgerOfficialValue,
      },
    });
  } else {
    const corrected = input.correctedValue!.trim();
    const patch = buildStudentFieldPatch(disc.fieldName, corrected);
    await db.update(students).set({ ...patch, updatedAt: now }).where(eq(students.id, profile.id));

    await db
      .update(verificationDiscrepancies)
      .set({
        status: 'student_submitted_fix',
        studentClaimedValue: corrected,
        studentExplanation: input.explanation!.trim(),
        updatedAt: now,
      })
      .where(eq(verificationDiscrepancies.id, disc.id));

    await refreshStudentOpenDiscrepancyState({
      studentId: profile.id,
      promoteIfZero: false,
    });

    await recordAuditLog({
      actor: user,
      action: 'STUDENT_SUBMITTED_CORRECTION',
      entityType: 'verification_discrepancy',
      entityId: disc.id,
      summary: `${profile.rollNumber} submitted correction for ${disc.fieldName} (${corrected}) with explanation.`,
      metadata: {
        fieldName: disc.fieldName,
        before: disc.studentClaimedValue,
        after: corrected,
        explanation: input.explanation!.trim(),
      },
    });
  }

  const updatedList = await listMyDiscrepanciesService(user);
  return updatedList.find((d) => d.id === discrepancyId)!;
}

function toSignoffRecord(row: typeof driveRosterSignoffs.$inferSelect): DriveRosterSignoffRecord {
  return {
    id: row.id,
    driveId: row.driveId,
    signedOffByName: row.signedOffByName,
    eligibleCount: row.eligibleCount,
    excludedCount: row.excludedCount,
    blockedPendingCount: row.blockedPendingCount,
    exclusionBreakdown: row.exclusionBreakdown ?? [],
    rosterChecksum: row.rosterChecksum,
    lockedForHr: row.lockedForHr,
    note: row.note,
    exportedAt: row.exportedAt ? row.exportedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getDriveHrRosterService(
  actor: UserSummary,
  driveId: number,
): Promise<DriveHrRosterResponse> {
  const drive = await findDriveById(driveId);
  if (!drive) {
    throw new NotFoundError('Placement drive not found');
  }

  const deptScope = resolveStaffDepartmentScope(actor);

  const [appRows, signoffRows] = await Promise.all([
    db
      .select({
        app: applications,
        student: students,
        user: users,
        consent: privacyConsents,
      })
      .from(applications)
      .innerJoin(students, eq(applications.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .leftJoin(privacyConsents, eq(users.id, privacyConsents.userId))
      .where(and(eq(applications.driveId, driveId), isNull(applications.deletedAt))),
    db
      .select()
      .from(driveRosterSignoffs)
      .where(eq(driveRosterSignoffs.driveId, driveId))
      .orderBy(desc(driveRosterSignoffs.createdAt))
      .limit(1),
  ]);

  const readyCandidates: DriveHrRosterCandidate[] = [];
  const excludedCandidates: DriveHrRosterCandidate[] = [];
  const blockedCandidates: DriveHrRosterCandidate[] = [];

  for (const row of appRows) {
    if (row.app.status === 'withdrawn' || row.app.status === 'rejected') {
      continue;
    }
    if (deptScope && row.student.department !== deptScope) {
      continue;
    }

    const profile = await getStudentProfileByUserId(row.user.id);
    if (!profile) continue;
    const portfolio = await getStudentPortfolioByStudentId(profile.id);
    const verifiedProjectsCount = portfolio.projects.filter(
      (p) => p.verificationStatus === 'verified',
    ).length;

    const evalResult = evaluateStudentDriveEligibility({
      profile,
      studentSkillsAndStack: [
        ...profile.skills,
        ...portfolio.projects.flatMap((p) => p.techStack),
      ],
      verifiedProjectsCount,
      drive,
    });

    const employerOptIn = row.consent?.employerSharingOptIn ?? false;
    const openDiscCount = row.student.openDiscrepancyCount ?? 0;
    const verStatus = row.student.academicVerificationStatus ?? 'pending';

    const baseCandidate: Omit<DriveHrRosterCandidate, 'partition' | 'reasons'> = {
      applicationId: row.app.id,
      studentId: row.student.id,
      studentName: row.user.fullName,
      rollNumber: row.student.rollNumber,
      department: row.student.department,
      graduationYear: row.student.graduationYear,
      cgpa: Number(row.student.cgpa),
      tenthPercentage: Number(row.student.tenthPercentage ?? 85),
      twelfthPercentage: Number(row.student.twelfthPercentage ?? 84),
      activeBacklogs: row.student.activeBacklogs,
      academicVerificationStatus: verStatus,
      openDiscrepancyCount: openDiscCount,
      employerSharingOptIn: employerOptIn,
      applicationStatus: row.app.status,
    };

    if (!employerOptIn) {
      excludedCandidates.push({
        ...baseCandidate,
        partition: 'excluded',
        reasons: ['DPDP opt-out: Student disabled employer profile sharing.'],
      });
      continue;
    }

    if (!evalResult.eligible) {
      excludedCandidates.push({
        ...baseCandidate,
        partition: 'excluded',
        reasons: evalResult.failedRules,
      });
      continue;
    }

    if (verStatus !== 'verified' || openDiscCount > 0) {
      const blockReasons: string[] = [];
      if (openDiscCount > 0) {
        blockReasons.push(`${openDiscCount} unresolved academic ledger discrepancy(s)`);
      }
      if (verStatus !== 'verified') {
        blockReasons.push(`Academic verification status is "${verStatus.replace(/_/g, ' ')}"`);
      }
      blockedCandidates.push({
        ...baseCandidate,
        partition: 'blocked',
        reasons: blockReasons,
      });
      continue;
    }

    readyCandidates.push({
      ...baseCandidate,
      partition: 'ready',
      reasons: ['Verified against academic records & meets all drive eligibility rules.'],
    });
  }

  const latestSignoff = signoffRows[0] ? toSignoffRecord(signoffRows[0]) : null;
  const currentChecksum = sha256(
    readyCandidates
      .map((c) => c.rollNumber)
      .sort()
      .join(','),
  );

  const hasValidSignoff = Boolean(latestSignoff && latestSignoff.rosterChecksum === currentChecksum);
  const canExportHr =
    readyCandidates.length > 0 && blockedCandidates.length === 0 && hasValidSignoff;

  let blockReason: string | null = null;
  if (readyCandidates.length === 0) {
    blockReason = 'No verified eligible applicants are ready for HR export on this drive yet.';
  } else if (blockedCandidates.length > 0 && !hasValidSignoff) {
    blockReason = `${blockedCandidates.length} applicant(s) have unverified or discrepant academic records. Resolve discrepancies or explicitly exclude them during roster sign-off.`;
  } else if (!hasValidSignoff) {
    blockReason = 'Officer roster sign-off is required to freeze this drive shortlist before downloading the HR CSV.';
  }

  // Allow export when an explicit signoff excluded blocked candidates after review
  const finalCanExport =
    readyCandidates.length > 0 &&
    hasValidSignoff &&
    (blockedCandidates.length === 0 || (latestSignoff?.blockedPendingCount ?? 0) === blockedCandidates.length);

  return {
    drive: {
      id: drive.id,
      companyName: drive.companyName,
      roleTitle: drive.roleTitle,
      minCgpa: drive.minCgpa,
      deadline: drive.deadline,
    },
    readyCandidates,
    excludedCandidates,
    blockedCandidates,
    canExportHr: canExportHr || finalCanExport,
    blockReason: finalCanExport ? null : blockReason,
    latestSignoff,
  };
}

export async function signoffDriveHrRosterService(
  actor: UserSummary,
  driveId: number,
  input: DriveHrSignoffInput,
): Promise<DriveRosterSignoffRecord> {
  if (isDepartmentCoordinator(actor)) {
    throw new ForbiddenError(
      'Department coordinators cannot freeze or sign off institutional HR eligibility rosters; contact a Campus Placement Officer.',
    );
  }
  const roster = await getDriveHrRosterService(actor, driveId);
  if (roster.blockedCandidates.length > 0 && !input.excludeBlockedWithReason) {
    throw new ConflictError(
      `Cannot freeze HR roster: ${roster.blockedCandidates.length} applicant(s) still have unverified or discrepant records. Resolve them first or confirm exclusion with an audit note.`,
    );
  }

  const exclusionBreakdown = [
    ...roster.excludedCandidates.map((c) => ({
      studentId: c.studentId,
      rollNumber: c.rollNumber,
      studentName: c.studentName,
      reason: c.reasons.join('; '),
    })),
    ...(input.excludeBlockedWithReason
      ? roster.blockedCandidates.map((c) => ({
          studentId: c.studentId,
          rollNumber: c.rollNumber,
          studentName: c.studentName,
          reason: `Excluded during sign-off: ${c.reasons.join('; ')}`,
        }))
      : []),
  ];

  const checksum = sha256(
    roster.readyCandidates
      .map((c) => c.rollNumber)
      .sort()
      .join(','),
  );

  const inserted = await db
    .insert(driveRosterSignoffs)
    .values({
      driveId,
      signedOffByUserId: actor.id,
      signedOffByName: actor.fullName,
      eligibleCount: roster.readyCandidates.length,
      excludedCount: exclusionBreakdown.length,
      blockedPendingCount: roster.blockedCandidates.length,
      exclusionBreakdown,
      rosterChecksum: checksum,
      lockedForHr: true,
      note: input.note?.trim() || null,
    })
    .returning();

  const record = toSignoffRecord(inserted[0]!);

  await recordAuditLog({
    actor,
    action: 'HR_ROSTER_SIGNED_OFF',
    entityType: 'drive_roster_signoff',
    entityId: record.id,
    summary: `Signed off HR eligibility roster for ${roster.drive.companyName} (${roster.drive.roleTitle}): ${record.eligibleCount} ready, ${record.excludedCount} excluded.`,
    metadata: {
      driveId,
      companyName: roster.drive.companyName,
      eligibleCount: record.eligibleCount,
      excludedCount: record.excludedCount,
      blockedPendingCount: record.blockedPendingCount,
      rosterChecksum: checksum,
      note: record.note,
    },
  });

  return record;
}

export async function exportDriveHrRosterCsvService(
  actor: UserSummary,
  driveId: number,
): Promise<{ csvText: string; fileName: string }> {
  const roster = await getDriveHrRosterService(actor, driveId);
  if (!roster.canExportHr || !roster.latestSignoff) {
    throw new ConflictError(
      roster.blockReason ??
        'HR export is locked until all pending discrepancies are resolved and the roster is signed off.',
    );
  }

  const header = [
    'RollNumber',
    'StudentName',
    'InstitutionalEmail',
    'Department',
    'GraduationYear',
    'CGPA',
    'TenthPercentage',
    'TwelfthPercentage',
    'ActiveBacklogs',
    'VerificationStatus',
    'RosterSignoffChecksum',
  ].join(',');

  const studentIds = roster.readyCandidates.map((c) => c.studentId);
  const emailRows =
    studentIds.length > 0
      ? await db
          .select({ studentId: students.id, email: users.email })
          .from(students)
          .innerJoin(users, eq(students.userId, users.id))
          .where(inArray(students.id, studentIds))
      : [];
  const emailByStudentId = new Map(emailRows.map((r) => [r.studentId, r.email]));

  const lines = roster.readyCandidates.map((c) =>
    [
      c.rollNumber,
      c.studentName,
      emailByStudentId.get(c.studentId) ?? '',
      c.department,
      c.graduationYear,
      c.cgpa.toFixed(2),
      c.tenthPercentage.toFixed(2),
      c.twelfthPercentage.toFixed(2),
      c.activeBacklogs,
      'VERIFIED_COLLEGE_RECORD',
      roster.latestSignoff!.rosterChecksum.slice(0, 12),
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  await db
    .update(driveRosterSignoffs)
    .set({ exportedAt: new Date() })
    .where(eq(driveRosterSignoffs.id, roster.latestSignoff.id));

  await recordAuditLog({
    actor,
    action: 'HR_ROSTER_EXPORTED',
    entityType: 'drive',
    entityId: driveId,
    summary: `Exported locked HR shortlist CSV for ${roster.drive.companyName} (${roster.drive.roleTitle}) containing ${roster.readyCandidates.length} verified candidate(s).`,
    metadata: {
      driveId,
      signoffId: roster.latestSignoff.id,
      exportedCount: roster.readyCandidates.length,
      excludedCount: roster.excludedCandidates.length,
      rosterChecksum: roster.latestSignoff.rosterChecksum,
    },
  });

  const safeSlug = roster.drive.companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return {
    csvText: [header, ...lines].join('\n'),
    fileName: `placify-hr-verified-${safeSlug || 'drive'}-${driveId}.csv`,
  };
}

/**
 * DPDP Act 2023 PII Redactor:
 * Strips student names, USN patterns (01FE..., SYN...), emails, phone numbers, and IDs
 * BEFORE any payload leaves the Placify server to Gemini.
 */
export function redactAcademicDocumentPii(
  rawText: string,
  knownStudentName?: string,
  knownRollNumber?: string,
): { redactedText: string; piiRedactedCount: number } {
  let count = 0;
  let text = rawText;

  const replacePattern = (pattern: RegExp, token: string) => {
    text = text.replace(pattern, () => {
      count += 1;
      return token;
    });
  };

  if (knownStudentName && knownStudentName.trim().length >= 3) {
    const escaped = knownStudentName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    replacePattern(new RegExp(escaped, 'gi'), '[REDACTED_NAME]');
  }
  if (knownRollNumber && knownRollNumber.trim().length >= 4) {
    const escapedRoll = knownRollNumber.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    replacePattern(new RegExp(escapedRoll, 'gi'), '[REDACTED_USN]');
  }

  replacePattern(/\b(?:01FE\d{2}[A-Z]{3}\d{3}|SYN\d{2}[A-Z]{3}\d{3})\b/gi, '[REDACTED_USN]');
  replacePattern(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]');
  replacePattern(/(?:\+91[-\s]?)?[6-9]\d{9}\b/g, '[REDACTED_PHONE]');
  replacePattern(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED_GOV_ID]');
  replacePattern(/(?:Name|Candidate|Father|Mother)\s*[:\-]\s*[A-Za-z .]{3,50}/gi, 'Name: [REDACTED_NAME]');

  return { redactedText: text, piiRedactedCount: count };
}

export async function extractDocumentOcrService(
  actor: UserSummary,
  documentId: number,
): Promise<DocumentOcrExtractResponse> {
  const rows = await db
    .select({
      doc: studentDocuments,
      student: students,
      user: users,
    })
    .from(studentDocuments)
    .innerJoin(students, eq(studentDocuments.studentId, students.id))
    .innerJoin(users, eq(students.userId, users.id))
    .where(eq(studentDocuments.id, documentId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new NotFoundError('Student PDF document not found');
  }
  const deptScope = resolveStaffDepartmentScope(actor);
  if (deptScope && row.student.department !== deptScope) {
    throw new ForbiddenError(`Department coordinator access is restricted to ${deptScope} documents`);
  }

  const consentRows = await db
    .select({ aiProcessingOptIn: privacyConsents.aiProcessingOptIn })
    .from(privacyConsents)
    .where(eq(privacyConsents.userId, row.user.id))
    .limit(1);
  if (!consentRows[0]?.aiProcessingOptIn) {
    throw new ForbiddenError(
      'Document OCR extraction requires student DPDP AI Processing opt-in consent (/privacy). Deterministic College Ledger Sync remains available.',
    );
  }

  const rawBuffer = Buffer.from(row.doc.contentBase64, 'base64');
  const decodedUtf8 = rawBuffer.toString('utf8').replace(/[^\x20-\x7E\r\n]/g, ' ');
  const { redactedText, piiRedactedCount } = redactAcademicDocumentPii(
    decodedUtf8.slice(0, 12_000),
    row.user.fullName,
    row.student.rollNumber,
  );

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey === 'YOUR_GEMINI_API_KEY') {
    throw new AppError(
      503,
      'Service Unavailable',
      'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets to use PII-redacted OCR extraction; deterministic College Ledger Sync works without an API key.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = [
    'Extract academic marks strictly as JSON from this PII-redacted university transcript excerpt.',
    'Do NOT invent or guess values that are not explicitly present; return null for missing numbers.',
    'Redacted Document Text:',
    redactedText.slice(0, 6000),
  ].join('\n\n');

  let parsedResult: {
    cgpa: number | null;
    tenthPercentage: number | null;
    twelfthPercentage: number | null;
    activeBacklogs: number | null;
    note: string;
  } = {
    cgpa: null,
    tenthPercentage: null,
    twelfthPercentage: null,
    activeBacklogs: null,
    note: 'No numeric grade summary found in redacted PDF text.',
  };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You extract structured academic metrics (CGPA, 10th %, 12th %, active backlog count) from PII-redacted student transcript text for human verification review.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cgpa: { type: Type.NUMBER, nullable: true },
            tenthPercentage: { type: Type.NUMBER, nullable: true },
            twelfthPercentage: { type: Type.NUMBER, nullable: true },
            activeBacklogs: { type: Type.INTEGER, nullable: true },
            note: { type: Type.STRING },
          },
        },
      },
    });
    const rawJson = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawJson) as Partial<typeof parsedResult>;
    parsedResult = {
      cgpa: typeof parsed.cgpa === 'number' ? Number(parsed.cgpa.toFixed(2)) : null,
      tenthPercentage:
        typeof parsed.tenthPercentage === 'number' ? Number(parsed.tenthPercentage.toFixed(2)) : null,
      twelfthPercentage:
        typeof parsed.twelfthPercentage === 'number'
          ? Number(parsed.twelfthPercentage.toFixed(2))
          : null,
      activeBacklogs: typeof parsed.activeBacklogs === 'number' ? parsed.activeBacklogs : null,
      note: typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note.trim() : parsedResult.note,
    };
  } catch (err: unknown) {
    logger.warn({ err, documentId }, 'PII-redacted OCR extraction failed');
    throw new AppError(
      502,
      'Bad Gateway',
      'Unable to parse transcript via OCR right now. Verify manually or rely on College Ledger Sync.',
    );
  }

  await db
    .update(studentDocuments)
    .set({
      sha256Hash: sha256(row.doc.contentBase64),
      ocrExtractedSummary: {
        ...parsedResult,
        piiRedactedCount,
        extractedAt: new Date().toISOString(),
      },
      updatedAt: new Date(),
    })
    .where(eq(studentDocuments.id, documentId));

  await recordAuditLog({
    actor,
    action: 'DOCUMENT_OCR_ASSISTED',
    entityType: 'student_document',
    entityId: documentId,
    summary: `Ran PII-redacted OCR assist (${piiRedactedCount} PII token(s) masked) on ${row.doc.fileName}.`,
    metadata: {
      documentId,
      piiRedactedCount,
      model: 'gemini-4-hydrogen',
      extractedClaims: parsedResult,
    },
  });

  return {
    documentId,
    fileName: row.doc.fileName,
    piiRedactedCount,
    redactedPreview: redactedText.slice(0, 320),
    aiUsed: true,
    model: 'gemini-4-hydrogen',
    extractedClaims: parsedResult,
  };
}

function buildMassDiscrepancyDigest(params: {
  studentsList: MassDiscrepancyStudentSummary[];
  subject: string;
  customMessage?: string;
}): {
  defaultMessage: string;
  digestText: string;
  mailtoHref: string;
} {
  const defaultMessage =
    params.customMessage?.trim() ||
    'ACTION REQUIRED: Your academic profile in Placify has unresolved discrepancies against the official KLE Technological University Examination Cell ledger. Your campus placement drive applications are blocked and cannot proceed until you verify or submit corrected official proof in My Dossier.';

  const lines: string[] = [
    `KLE TECHNOLOGICAL UNIVERSITY — TRAINING & PLACEMENT CELL`,
    `Subject: ${params.subject}`,
    `Students Flagged: ${params.studentsList.length}`,
    '',
    defaultMessage,
    '',
    '------------------------------------------------------------',
    'STUDENT DISCREPANCY SCHEDULE (USN | NAME | MISMATCHED FIELDS)',
    '------------------------------------------------------------',
  ];

  for (const s of params.studentsList) {
    const fieldSummary = s.fields
      .map((f) => `${f.fieldName} (Claimed: ${f.claimedValue} vs ERP: ${f.officialValue})`)
      .join('; ');
    lines.push(`${s.rollNumber} | ${s.studentName} (${s.department}) | ${s.studentEmail}`);
    lines.push(`   -> Mistakes to correct: ${fieldSummary}`);
  }

  const digestText = lines.join('\n');
  const emails = params.studentsList.map((s) => s.studentEmail).filter(Boolean);
  const bccChunk = emails.slice(0, 80).join(',');
  const mailtoBody = `${defaultMessage}\n\nPlease sign in to Placify -> My Dossier (/profile) to accept the official ERP ledger value or submit corrected semester grade proof. Applications remain blocked until all mismatches are cleared.`;
  const mailtoHref = `mailto:?bcc=${encodeURIComponent(bccChunk)}&subject=${encodeURIComponent(params.subject)}&body=${encodeURIComponent(mailtoBody)}`;

  return { defaultMessage, digestText, mailtoHref };
}

export async function previewMassDiscrepancyNotificationService(
  actor: UserSummary,
  filters?: { includeStudentFixSubmitted?: boolean; studentIds?: number[] },
): Promise<MassDiscrepancyPreviewResponse> {
  const deptScope = resolveStaffDepartmentScope(actor);
  const includeFixSubmitted = filters?.includeStudentFixSubmitted ?? true;
  const targetStatuses: DiscrepancyStatus[] = includeFixSubmitted
    ? ['open', 'student_submitted_fix']
    : ['open'];

  const conditions = [
    isNull(users.deletedAt),
    inArray(verificationDiscrepancies.status, targetStatuses),
  ];
  if (deptScope) {
    conditions.push(eq(students.department, deptScope));
  }
  if (filters?.studentIds && filters.studentIds.length > 0) {
    conditions.push(inArray(students.id, filters.studentIds));
  }

  const rows = await db
    .select({
      disc: verificationDiscrepancies,
      student: students,
      user: users,
    })
    .from(verificationDiscrepancies)
    .innerJoin(students, eq(verificationDiscrepancies.studentId, students.id))
    .innerJoin(users, eq(students.userId, users.id))
    .where(and(...conditions))
    .orderBy(students.rollNumber, verificationDiscrepancies.fieldName);

  const byStudent = new Map<number, MassDiscrepancyStudentSummary>();
  let totalDiscrepancies = 0;

  for (const row of rows) {
    totalDiscrepancies += 1;
    const existing = byStudent.get(row.student.id) ?? {
      studentId: row.student.id,
      userId: row.user.id,
      studentName: row.user.fullName,
      studentEmail: row.user.email,
      rollNumber: row.student.rollNumber,
      department: row.student.department,
      discrepancyCount: 0,
      discrepancyIds: [],
      fields: [],
    };
    existing.discrepancyCount += 1;
    existing.discrepancyIds.push(row.disc.id);
    existing.fields.push({
      fieldName: row.disc.fieldName,
      claimedValue: row.disc.studentClaimedValue,
      officialValue: row.disc.ledgerOfficialValue,
      status: row.disc.status,
    });
    byStudent.set(row.student.id, existing);
  }

  const studentsList = Array.from(byStudent.values());
  const defaultSubject = deptScope
    ? `[URGENT] ${deptScope} Placement Verification: Academic Mismatch Action Required`
    : `[URGENT] KLE Tech Placement Verification: Academic Mismatch Action Required`;
  const { defaultMessage, digestText, mailtoHref } = buildMassDiscrepancyDigest({
    studentsList,
    subject: defaultSubject,
  });

  return {
    totalStudents: studentsList.length,
    totalDiscrepancies,
    students: studentsList,
    defaultSubject,
    defaultMessage,
    mailtoHref,
    digestText,
  };
}

export async function sendMassDiscrepancyNotificationService(
  actor: UserSummary,
  input: MassDiscrepancyNotifyInput,
): Promise<MassDiscrepancyNotifyResult> {
  const preview = await previewMassDiscrepancyNotificationService(actor, {
    includeStudentFixSubmitted: input.includeStudentFixSubmitted,
    studentIds: input.studentIds,
  });

  if (preview.students.length === 0) {
    throw new BadRequestError('No active academic discrepancies found for mass notification');
  }

  const subject = input.subject?.trim() || preview.defaultSubject;
  const { defaultMessage, digestText, mailtoHref } = buildMassDiscrepancyDigest({
    studentsList: preview.students,
    subject,
    customMessage: input.customMessage,
  });

  let discrepanciesMarkedCount = 0;
  for (const student of preview.students) {
    const fieldLines = student.fields
      .map(
        (f) =>
          `${f.fieldName.replace(/_/g, ' ')} (Profile: ${f.claimedValue} vs University ERP: ${f.officialValue})`,
      )
      .join('; ');

    await createNotificationRecord({
      userId: student.userId,
      category: 'system',
      title: subject,
      message: `${defaultMessage} Mismatched fields on ${student.rollNumber}: ${fieldLines}. Placement applications are blocked until corrected in My Dossier.`,
      actionUrl: '/profile',
    });

    discrepanciesMarkedCount += student.discrepancyIds.length;
  }

  await recordAuditLog({
    actor,
    action: 'MASS_LEDGER_DISCREPANCY_NOTIFIED',
    entityType: 'verification_discrepancy',
    entityId: preview.students.map((s) => s.studentId).join(','),
    summary: `Dispatched mass discrepancy alert to ${preview.students.length} student(s) covering ${discrepanciesMarkedCount} mismatch(es) with application-block notice.`,
    metadata: {
      notifiedStudentsCount: preview.students.length,
      discrepanciesMarkedCount,
      rollNumbers: preview.students.map((s) => s.rollNumber),
      subject,
    },
  });

  return {
    notifiedStudentsCount: preview.students.length,
    discrepanciesMarkedCount,
    recipientEmails: preview.students.map((s) => s.studentEmail),
    subject,
    digestText,
    mailtoHref,
    summary: `Dispatched mismatch & application-block warning to ${preview.students.length} student(s) (${discrepanciesMarkedCount} field discrepancy items).`,
  };
}

