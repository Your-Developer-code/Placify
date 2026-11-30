import { desc, eq, isNull, sql } from 'drizzle-orm';
import type {
  CreateUxFeedbackInput,
  PlatformDiagnosticsPayload,
  PlatformPublicConfig,
  PlatformSettingsRecord,
  UpdatePlatformSettingsInput,
  UpdateUxFeedbackInput,
  UserSummary,
  UxFeedbackRecord,
} from '../../contracts/index.ts';
import { db } from '../../db/index.ts';
import {
  applications,
  drives,
  offers,
  platformSettings,
  students,
  users,
  uxFeedback,
} from '../../db/schema.ts';
import { CACHE_KEYS, serverCache } from '../cache.ts';
import { InternalServerError, NotFoundError } from '../errors.ts';
import { logger } from '../logger.ts';
import { getConnectedSseClientCount } from '../realtime/drive-events.ts';

function toPlatformSettingsRecord(
  row: typeof platformSettings.$inferSelect,
): PlatformSettingsRecord {
  return {
    id: row.id,
    enableGuidanceBot: row.enableGuidanceBot,
    enableStudentSelfSignup: row.enableStudentSelfSignup,
    enableRecruiterInvites: row.enableRecruiterInvites,
    maintenanceBanner: row.maintenanceBanner ?? null,
    interviewRescheduleCutoffHours: row.interviewRescheduleCutoffHours ?? 24,
    offerValidityDays: row.offerValidityDays ?? 7,
    updatedByName: row.updatedByName ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toUxFeedbackRecord(row: typeof uxFeedback.$inferSelect): UxFeedbackRecord {
  return {
    id: row.id,
    userId: row.userId,
    userName: row.userName,
    userRole: row.userRole,
    routePath: row.routePath,
    category: row.category,
    message: row.message,
    status: row.status,
    adminNotes: row.adminNotes ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getPlatformSettingsRecord(): Promise<PlatformSettingsRecord> {
  return serverCache.getOrLoad(
    CACHE_KEYS.PUBLIC_PLATFORM_CONFIG,
    async () => {
      try {
        const rows = await db.select().from(platformSettings).limit(1);
        if (rows[0]) {
          return toPlatformSettingsRecord(rows[0]);
        }
        const inserted = await db
          .insert(platformSettings)
          .values({
            enableGuidanceBot: true,
            enableStudentSelfSignup: true,
            enableRecruiterInvites: true,
            maintenanceBanner: null,
            interviewRescheduleCutoffHours: 24,
            offerValidityDays: 7,
            updatedByName: 'System Default',
          })
          .returning();
        const created = inserted[0];
        if (!created) {
          throw new InternalServerError('Unable to initialize platform settings');
        }
        return toPlatformSettingsRecord(created);
      } catch (err: unknown) {
        if (err instanceof InternalServerError) throw err;
        logger.error({ err }, 'Database query failed in getPlatformSettingsRecord');
        throw new InternalServerError('Unable to load platform settings', { cause: err });
      }
    },
    30_000,
  );
}

export async function getPublicPlatformConfig(): Promise<PlatformPublicConfig> {
  const settings = await getPlatformSettingsRecord();
  return {
    enableGuidanceBot: settings.enableGuidanceBot,
    enableStudentSelfSignup: settings.enableStudentSelfSignup,
    enableRecruiterInvites: settings.enableRecruiterInvites,
    maintenanceBanner: settings.maintenanceBanner,
    interviewRescheduleCutoffHours: settings.interviewRescheduleCutoffHours ?? 24,
    offerValidityDays: settings.offerValidityDays ?? 7,
  };
}

export async function updatePlatformSettingsRecord(
  actor: UserSummary,
  input: UpdatePlatformSettingsInput,
): Promise<PlatformSettingsRecord> {
  try {
    const current = await getPlatformSettingsRecord();
    const updateSet: Partial<typeof platformSettings.$inferInsert> = {
      updatedByUserId: actor.id,
      updatedByName: actor.fullName,
      updatedAt: new Date(),
    };
    if (input.enableGuidanceBot !== undefined) {
      updateSet.enableGuidanceBot = input.enableGuidanceBot;
    }
    if (input.enableStudentSelfSignup !== undefined) {
      updateSet.enableStudentSelfSignup = input.enableStudentSelfSignup;
    }
    if (input.enableRecruiterInvites !== undefined) {
      updateSet.enableRecruiterInvites = input.enableRecruiterInvites;
    }
    if (input.maintenanceBanner !== undefined) {
      const trimmed = input.maintenanceBanner?.trim() ?? '';
      updateSet.maintenanceBanner = trimmed.length > 0 ? trimmed : null;
    }
    if (input.interviewRescheduleCutoffHours !== undefined) {
      updateSet.interviewRescheduleCutoffHours = input.interviewRescheduleCutoffHours;
    }
    if (input.offerValidityDays !== undefined) {
      updateSet.offerValidityDays = input.offerValidityDays;
    }

    const updated = await db
      .update(platformSettings)
      .set(updateSet)
      .where(eq(platformSettings.id, current.id))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new InternalServerError('Platform settings update failed');
    }
    const record = toPlatformSettingsRecord(row);
    serverCache.set(CACHE_KEYS.PUBLIC_PLATFORM_CONFIG, record, 30_000);
    return record;
  } catch (err: unknown) {
    if (err instanceof InternalServerError) throw err;
    logger.error({ err }, 'Database query failed in updatePlatformSettingsRecord');
    throw new InternalServerError('Unable to update platform settings', { cause: err });
  }
}

export async function listUxFeedbackRecords(): Promise<UxFeedbackRecord[]> {
  try {
    const rows = await db.select().from(uxFeedback).orderBy(desc(uxFeedback.createdAt));
    return rows.map(toUxFeedbackRecord);
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listUxFeedbackRecords');
    throw new InternalServerError('Unable to load UX feedback queue', { cause: err });
  }
}

export async function createUxFeedbackRecord(
  actor: UserSummary,
  input: CreateUxFeedbackInput,
): Promise<UxFeedbackRecord> {
  try {
    const inserted = await db
      .insert(uxFeedback)
      .values({
        userId: actor.id,
        userName: actor.fullName,
        userRole: actor.role,
        routePath: input.routePath.trim(),
        category: input.category,
        message: input.message.trim(),
        status: 'open',
      })
      .returning();
    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Failed to save UX feedback');
    }
    return toUxFeedbackRecord(row);
  } catch (err: unknown) {
    if (err instanceof InternalServerError) throw err;
    logger.error({ err }, 'Database query failed in createUxFeedbackRecord');
    throw new InternalServerError('Unable to submit UX feedback', { cause: err });
  }
}

export async function updateUxFeedbackRecord(
  feedbackId: number,
  input: UpdateUxFeedbackInput,
): Promise<UxFeedbackRecord> {
  try {
    const updateSet: Partial<typeof uxFeedback.$inferInsert> = {
      status: input.status,
      updatedAt: new Date(),
    };
    if (input.adminNotes !== undefined) {
      updateSet.adminNotes = input.adminNotes?.trim() || null;
    }

    const updated = await db
      .update(uxFeedback)
      .set(updateSet)
      .where(eq(uxFeedback.id, feedbackId))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Feedback item not found');
    }
    return toUxFeedbackRecord(row);
  } catch (err: unknown) {
    if (err instanceof NotFoundError) throw err;
    logger.error({ err, feedbackId }, 'Database query failed in updateUxFeedbackRecord');
    throw new InternalServerError('Unable to update UX feedback item', { cause: err });
  }
}

export async function getPlatformDiagnostics(): Promise<PlatformDiagnosticsPayload> {
  try {
    const [
      userCountRows,
      studentCountRows,
      driveCountRows,
      appCountRows,
      offerCountRows,
      pendingApprovalRows,
      openFeedbackRows,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(users).where(isNull(users.deletedAt)),
      db.select({ count: sql<number>`count(*)::int` }).from(students),
      db.select({ count: sql<number>`count(*)::int` }).from(drives),
      db.select({ count: sql<number>`count(*)::int` }).from(applications).where(isNull(applications.deletedAt)),
      db.select({ count: sql<number>`count(*)::int` }).from(offers),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.accountStatus, 'pending_approval')),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(uxFeedback)
        .where(eq(uxFeedback.status, 'open')),
    ]);

    const rawGeminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
    const aiConfigured =
      rawGeminiKey.length > 0 &&
      rawGeminiKey !== 'MY_GEMINI_API_KEY' &&
      rawGeminiKey !== 'YOUR_GEMINI_API_KEY';

    return {
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      dbEngine: process.env.DATABASE_URL ? 'Managed PostgreSQL' : 'Embedded PGlite',
      connectedSseClients: getConnectedSseClientCount(),
      aiConfigured,
      counts: {
        users: userCountRows[0]?.count ?? 0,
        students: studentCountRows[0]?.count ?? 0,
        drives: driveCountRows[0]?.count ?? 0,
        applications: appCountRows[0]?.count ?? 0,
        offers: offerCountRows[0]?.count ?? 0,
        pendingApprovals: pendingApprovalRows[0]?.count ?? 0,
        openFeedback: openFeedbackRows[0]?.count ?? 0,
      },
    };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getPlatformDiagnostics');
    throw new InternalServerError('Unable to load platform diagnostics', { cause: err });
  }
}
