import express, { type NextFunction, type Request, type Response } from 'express';
import {
  applicationListQuerySchema,
  auditLogListQuerySchema,
  bulkIssueOffersSchema,
  bulkResolveDiscrepanciesSchema,
  bulkScheduleInterviewsSchema,
  bulkUpdateApplicationsSchema,
  bulkVerifyPortfolioSchema,
  changePasswordSchema,
  convertOutreachToDriveSchema,
  createAnnouncementSchema,
  createApplicationSchema,
  createCandidateInviteSchema,
  createCompanyOutreachSchema,
  createCompanySchema,
  createDeletionRequestSchema,
  createDriveSchema,
  createFeedbackAppealSchema,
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
  extendOfferValiditySchema,
  guidanceChatRequestSchema,
  ledgerSyncRequestSchema,
  loginRequestSchema,
  massDiscrepancyNotifySchema,
  registerRequestSchema,
  releaseInterviewFeedbackSchema,
  resolveDiscrepancySchema,
  resolveFeedbackAppealSchema,
  respondCandidateInviteSchema,
  studentDiscrepancyResponseSchema,
  toggleShortlistSchema,
  updateApplicationStatusSchema,
  updateCompanyOutreachSchema,
  updateCompanySchema,
  updateDeletionRequestSchema,
  updateDriveSchema,
  updateInterviewStatusSchema,
  updateOfferStatusSchema,
  updatePlacementPolicySchema,
  updatePlatformSettingsSchema,
  updatePrivacyConsentSchema,
  updateStudentProfileSchema,
  updateUserGovernanceSchema,
  updateUxFeedbackSchema,
  uploadStudentDocumentSchema,
  verifyPortfolioItemSchema,
} from '../../contracts/index.ts';
import { checkDatabaseConnection } from '../../db/index.ts';
import { ensureSeededDatabase } from '../../db/seed.ts';
import { adminAuth, isFirebaseAdminConfigured } from '../../lib/firebase-admin.ts';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../errors.ts';
import {
  attachAuthContext,
  clearSessionCookie,
  requireAnyPermission,
  requireAuth,
  requirePermission,
  setSessionCookie,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { verifyPassword } from '../password.ts';
import { createRateLimitMiddleware } from '../rate-limit.ts';
import { registerDriveSseClient } from '../realtime/drive-events.ts';
import {
  createRegisteredUser,
  findUserAuthRecordByEmail,
  upsertFirebaseUser,
} from '../repositories/placement-repository.ts';
import {
  bookmarkDriveService,
  bulkImportStudentsCsvService,
  bulkIssueOffersService,
  bulkScheduleInterviewsService,
  bulkUpdateApplicationStatusService,
  bulkVerifyPortfolioService,
  changePasswordService,
  convertOutreachToDriveService,
  createAnnouncementService,
  createCompanyOutreachService,
  createCompanyService,
  createDeletionRequestService,
  createDriveService,
  createFeedbackAppealService,
  createInterviewExperienceService,
  createInterviewService,
  createInviteService,
  createStudentAchievementService,
  createStudentProjectService,
  createStudentWaiverService,
  createUxFeedbackService,
  deleteStudentAchievementService,
  deleteStudentDocumentService,
  deleteStudentProjectService,
  downloadStudentDocumentService,
  exportApplicationsCsvService,
  exportMyDataService,
  exportPlacementRosterCsvService,
  extendOfferValidityService,
  getAchievementProofBinaryService,
  getAdminDashboardService,
  getAdminPolicyOverviewService,
  getApplicationDetailService,
  getDriveDossierService,
  getMyPortfolioService,
  getOfferDetailService,
  getPastAnalyticsService,
  getPlacementPolicyService,
  getPlacementRosterService,
  getPlatformStudioOverviewService,
  getPrivacyConsentService,
  getPublicPlatformConfigService,
  getRecruiterDashboardService,
  getStaffDashboardService,
  getStudentDashboardService,
  getStudentProfileService,
  issueOfferService,
  listAdminUsersService,
  listAnnouncementsService,
  listApplicationsService,
  listAuditLogsService,
  listCompaniesService,
  listCompanyOutreachService,
  listDeletionRequestsService,
  listDrivesService,
  listInterviewsService,
  listInvitesService,
  listNotificationsService,
  listOffersService,
  listShortlistsService,
  listVerificationQueueService,
  listVerifiedTalentService,
  markAllNotificationsReadService,
  markNotificationReadService,
  notifyPendingSignupService,
  releaseInterviewFeedbackService,
  resolveFeedbackAppealService,
  respondInviteService,
  respondOfferService,
  revokeStudentWaiverService,
  submitApplicationService,
  toggleShortlistService,
  unbookmarkDriveService,
  updateApplicationStatusService,
  updateCompanyOutreachService,
  updateCompanyService,
  updateDeletionRequestService,
  updateDriveService,
  updateInterviewStatusService,
  updatePlacementPolicyService,
  updatePlatformSettingsService,
  updatePrivacyConsentService,
  updateStudentAchievementService,
  updateStudentProfileService,
  updateStudentProjectService,
  updateUserGovernanceService,
  updateUxFeedbackService,
  uploadStudentDocumentService,
  upsertInterviewScorecardService,
  verifyPortfolioItemService,
  withdrawApplicationService,
} from '../services/placement-service.ts';
import {
  deleteGuidanceSessionService,
  getGuidanceContextService,
  getGuidanceSessionService,
  listGuidanceSessionsService,
  sendGuidanceChatService,
  streamGuidanceChatService,
} from '../services/guidance-service.ts';
import {
  bulkResolveDiscrepanciesService,
  exportDriveHrRosterCsvService,
  extractDocumentOcrService,
  getDriveHrRosterService,
  listDiscrepancyQueueService,
  listMyDiscrepanciesService,
  listSyncRunsService,
  previewMassDiscrepancyNotificationService,
  resolveDiscrepancyService,
  respondMyDiscrepancyService,
  runCollegeLedgerSyncService,
  sendMassDiscrepancyNotificationService,
  signoffDriveHrRosterService,
} from '../services/verification-ledger-service.ts';
import { createRoadmapRouter } from './roadmap.ts';

function parseIdParam(raw: string | string[] | undefined, label: string): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new BadRequestError(`Invalid ${label} parameter`);
  }
  return parsed;
}

function getAuthenticatedUser(req: AuthenticatedRequest): NonNullable<AuthenticatedRequest['authUser']> {
  if (!req.authUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.authUser;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', async (_req: Request, res: Response) => {
    const dbHealth = await checkDatabaseConnection();
    const rawGeminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
    const geminiConfigured =
      rawGeminiKey.length > 0 &&
      rawGeminiKey !== 'MY_GEMINI_API_KEY' &&
      rawGeminiKey !== 'YOUR_GEMINI_API_KEY';

    res.json({
      status: dbHealth.connected ? 'ok' : 'degraded',
      service: 'placify-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: dbHealth,
      auth: {
        localPasswordEnabled: true,
        passwordAuthEnabled: true,
        googleSignInConfigured: isFirebaseAdminConfigured,
      },
      ai: {
        geminiConfigured,
        guidanceBotConfigured: geminiConfigured,
      },
    });
  });

  router.use(attachAuthContext);

  // Real-Time Placement Drive SSE Stream
  router.get(
    '/events/drives',
    requirePermission('drive:read'),
    (req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      res.write(
        `event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`,
      );

      const unregister = registerDriveSseClient(res);
      const keepAliveTimer = setInterval(() => {
        if (!res.writableEnded) {
          res.write(': keepalive\n\n');
        }
      }, 25_000);

      req.on('close', () => {
        clearInterval(keepAliveTimer);
        unregister();
      });
    },
  );

  const authRateLimiter = createRateLimitMiddleware({
    windowMs: 60_000,
    maxRequests: 80,
    keyPrefix: 'auth',
  });

  // Authentication endpoints (Email + Password OR Google Sign-In)
  router.post(
    '/auth/login',
    authRateLimiter,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await ensureSeededDatabase();
      const parsed = loginRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid login credentials');
      }

      if ('idToken' in parsed.data) {
        if (!adminAuth) {
          throw new BadRequestError(
            'Google Sign-In is disabled in this local environment. Please sign in with your College USN or institutional password.',
          );
        }
        const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
        const user = await upsertFirebaseUser({
          uid: decoded.uid,
          email: decoded.email ?? `${decoded.uid}@placify.edu.in`,
          fullName:
            typeof decoded.name === 'string' && decoded.name.trim().length > 0
              ? decoded.name
              : 'Placify Member',
          avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
        });
        if (user.accountStatus && user.accountStatus !== 'active') {
          throw new ForbiddenError(
            user.accountStatus === 'pending_approval'
              ? 'Your account is pending Placement Dean approval before sign-in.'
              : user.accountStatus === 'suspended'
                ? 'This institutional account has been suspended.'
                : 'This registration request was declined by the Placement Cell administrator.',
          );
        }
        const sessionToken = setSessionCookie(req, res, user.uid, user.role);
        res.json({ user, sessionToken });
        return;
      }

      const record = await findUserAuthRecordByEmail(parsed.data.email);
      if (!record || !verifyPassword(parsed.data.password, record.passwordHash)) {
        throw new UnauthorizedError('Incorrect institutional email or password');
      }
      if (record.user.accountStatus && record.user.accountStatus !== 'active') {
        throw new ForbiddenError(
          record.user.accountStatus === 'pending_approval'
            ? 'Your staff/recruiter account is pending Placement Dean approval.'
            : record.user.accountStatus === 'suspended'
              ? 'This institutional account has been suspended. Contact the Placement Cell administrator.'
              : 'This registration request was declined by the Placement Cell administrator.',
        );
      }

      const sessionToken = setSessionCookie(req, res, record.user.uid, record.user.role);
      res.json({ user: record.user, sessionToken });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/platform/public', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await ensureSeededDatabase();
      const config = await getPublicPlatformConfigService();
      res.json(config);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post(
    '/auth/register',
    authRateLimiter,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await ensureSeededDatabase();
      const parsed = registerRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid registration details');
      }
      if (parsed.data.role === 'student') {
        const platformConfig = await getPublicPlatformConfigService();
        if (!platformConfig.enableStudentSelfSignup) {
          throw new ForbiddenError(
            'Student self-registration is currently paused by the Platform Administrator.',
          );
        }
      }
      const user = await createRegisteredUser(parsed.data);
      if (user.accountStatus === 'pending_approval') {
        await notifyPendingSignupService(user);
        res.status(201).json({
          user,
          pendingApproval: true,
          message:
            'Registration submitted. Coordinator and recruiter accounts require Placement Dean approval prior to sign-in.',
        });
        return;
      }
      const sessionToken = setSessionCookie(req, res, user.uid, user.role);
      res.status(201).json({ user, sessionToken });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ success: true });
  });

  router.get('/auth/session', (req: AuthenticatedRequest, res: Response) => {
    res.json({
      authenticated: Boolean(req.authUser),
      user: req.authUser ?? null,
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: getAuthenticatedUser(req) });
  });

  router.post('/auth/refresh-token', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = getAuthenticatedUser(req);
    const sessionToken = setSessionCookie(req, res, user.uid, user.role);
    res.json({ user, sessionToken, refreshedAt: new Date().toISOString() });
  });

  router.post(
    '/auth/change-password',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = changePasswordSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid password change payload');
        }
        await changePasswordService(getAuthenticatedUser(req), parsed.data);
        res.json({ success: true, updatedAt: new Date().toISOString() });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Students & Verified Portfolio
  router.get(
    '/students/me/profile',
    requirePermission('student:read_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const profile = await getStudentProfileService(getAuthenticatedUser(req));
        res.json(profile);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/students/me/profile',
    requirePermission('student:update_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = updateStudentProfileSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid profile update');
        }
        const updated = await updateStudentProfileService(getAuthenticatedUser(req), parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Student PDF Document Uploads (Resume & University Transcript)
  router.put(
    '/students/me/documents',
    requirePermission('student:update_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = uploadStudentDocumentSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid PDF upload payload');
        }
        const meta = await uploadStudentDocumentService(getAuthenticatedUser(req), parsed.data);
        res.json(meta);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete(
    '/students/me/documents/:docType',
    requirePermission('student:update_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rawDocType = Array.isArray(req.params.docType)
          ? req.params.docType[0]
          : req.params.docType;
        if (rawDocType !== 'resume' && rawDocType !== 'transcript') {
          throw new BadRequestError('Document type must be "resume" or "transcript"');
        }
        const result = await deleteStudentDocumentService(getAuthenticatedUser(req), rawDocType);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/students/:studentId/documents/:docType',
    requireAnyPermission('student:read_own', 'portfolio:verify', 'talent:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const studentId = parseIdParam(req.params.studentId, 'student id');
        const rawDocType = Array.isArray(req.params.docType)
          ? req.params.docType[0]
          : req.params.docType;
        if (rawDocType !== 'resume' && rawDocType !== 'transcript') {
          throw new BadRequestError('Document type must be "resume" or "transcript"');
        }
        const doc = await downloadStudentDocumentService(
          getAuthenticatedUser(req),
          studentId,
          rawDocType,
        );
        res.setHeader('Content-Type', doc.mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${doc.fileName}"`);
        res.setHeader('Cache-Control', 'private, max-age=60');
        res.send(doc.buffer);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/students/me/portfolio',
    requirePermission('portfolio:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dossier = await getMyPortfolioService(getAuthenticatedUser(req));
        res.json(dossier);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/students/me/projects',
    requirePermission('portfolio:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createStudentProjectSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid project payload');
        }
        const created = await createStudentProjectService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/students/me/projects/:id',
    requirePermission('portfolio:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'project id');
        const parsed = createStudentProjectSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid project payload');
        }
        const updated = await updateStudentProjectService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete(
    '/students/me/projects/:id',
    requirePermission('portfolio:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'project id');
        await deleteStudentProjectService(getAuthenticatedUser(req), id);
        res.json({ deleted: true, id });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/students/me/achievements',
    requirePermission('portfolio:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createStudentAchievementSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid achievement payload');
        }
        const created = await createStudentAchievementService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/students/me/achievements/:id',
    requirePermission('portfolio:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'achievement id');
        const parsed = createStudentAchievementSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid achievement payload');
        }
        const updated = await updateStudentAchievementService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete(
    '/students/me/achievements/:id',
    requirePermission('portfolio:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'achievement id');
        await deleteStudentAchievementService(getAuthenticatedUser(req), id);
        res.json({ deleted: true, id });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/students/me/discrepancies',
    requirePermission('student:read_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listMyDiscrepanciesService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/students/me/discrepancies/:id/respond',
    requirePermission('student:update_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'discrepancy id');
        const parsed = studentDiscrepancyResponseSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid discrepancy correction payload',
          );
        }
        const updated = await respondMyDiscrepancyService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/students/me/applications',
    requirePermission('application:read_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = applicationListQuerySchema.safeParse(req.query);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid query parameters');
        }
        const result = await listApplicationsService(getAuthenticatedUser(req), parsed.data);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/students/me/applications/:id',
    requirePermission('application:read_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'application id');
        const detail = await getApplicationDetailService(getAuthenticatedUser(req), id);
        res.json(detail);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // CSV Bulk Import Students (Staff & Admin)
  router.post(
    '/students/import-csv',
    requirePermission('csv:import'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = csvImportStudentsSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid CSV import payload');
        }
        const result = await bulkImportStudentsCsvService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Placement Cell Verifications (Staff & Admin)
  router.get(
    '/verifications',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const queue = await listVerificationQueueService(getAuthenticatedUser(req));
        res.json(queue);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/verifications/bulk',
    requirePermission('portfolio:bulk_verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = bulkVerifyPortfolioSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid bulk verification payload',
          );
        }
        const result = await bulkVerifyPortfolioService(getAuthenticatedUser(req), parsed.data);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Automated College-Ledger Verification & Discrepancy Queue (Staff & Admin)
  router.post(
    '/verifications/ledger-sync',
    requirePermission('verification:ledger_sync'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = ledgerSyncRequestSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid college ledger sync payload',
          );
        }
        const result = await runCollegeLedgerSyncService(getAuthenticatedUser(req), parsed.data);
        res.status(parsed.data.dryRun ? 200 : 201).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/verifications/sync-runs',
    requirePermission('portfolio:verify'),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listSyncRunsService(15);
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/verifications/discrepancies',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const rawBatch = typeof req.query.batchYear === 'string' ? Number(req.query.batchYear) : undefined;
        const batchYear =
          rawBatch && Number.isInteger(rawBatch) && rawBatch >= 2019 && rawBatch <= 2032
            ? rawBatch
            : undefined;
        const queue = await listDiscrepancyQueueService(getAuthenticatedUser(req), {
          status,
          search,
          batchYear,
        });
        res.json(queue);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/verifications/discrepancies/bulk',
    requirePermission('portfolio:bulk_verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = bulkResolveDiscrepanciesSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid bulk discrepancy resolution payload',
          );
        }
        const result = await bulkResolveDiscrepanciesService(
          getAuthenticatedUser(req),
          parsed.data,
        );
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/verifications/discrepancies/:id',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'discrepancy id');
        const parsed = resolveDiscrepancySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid discrepancy resolution payload',
          );
        }
        const updated = await resolveDiscrepancyService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/verifications/discrepancies/mass-preview',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const includeFix = req.query.includeStudentFixSubmitted !== 'false';
        const preview = await previewMassDiscrepancyNotificationService(getAuthenticatedUser(req), {
          includeStudentFixSubmitted: includeFix,
        });
        res.json(preview);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/verifications/discrepancies/mass-notify',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = massDiscrepancyNotifySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid mass discrepancy alert payload',
          );
        }
        const result = await sendMassDiscrepancyNotificationService(
          getAuthenticatedUser(req),
          parsed.data,
        );
        res.status(201).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/verifications/achievements/:id/proof',
    requireAnyPermission('portfolio:manage_own', 'portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'achievement id');
        const proof = await getAchievementProofBinaryService(getAuthenticatedUser(req), id);
        res.setHeader('Content-Type', proof.mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${proof.fileName}"`);
        res.setHeader('Cache-Control', 'private, max-age=60');
        res.send(proof.buffer);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/verifications/documents/:id/ocr-assist',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'document id');
        const extracted = await extractDocumentOcrService(getAuthenticatedUser(req), id);
        res.json(extracted);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/verifications/:itemType/:id',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rawType = Array.isArray(req.params.itemType)
          ? req.params.itemType[0]
          : req.params.itemType;
        if (
          rawType !== 'project' &&
          rawType !== 'achievement' &&
          rawType !== 'document' &&
          rawType !== 'academic'
        ) {
          throw new BadRequestError(
            'Verification item type must be "project", "achievement", "document", or "academic"',
          );
        }
        const id = parseIdParam(req.params.id, 'verification item id');
        const parsed = verifyPortfolioItemSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid verification update');
        }
        const updated = await verifyPortfolioItemService({
          verifier: getAuthenticatedUser(req),
          itemType: rawType,
          itemId: id,
          input: parsed.data,
        });
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Partner Companies Directory & CRUD
  router.get(
    '/companies',
    requirePermission('company:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const industry = typeof req.query.industry === 'string' ? req.query.industry : undefined;
        const items = await listCompaniesService({ search, industry });
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/companies',
    requirePermission('company:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createCompanySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid company details');
        }
        const created = await createCompanyService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/companies/:id',
    requirePermission('company:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'company id');
        const parsed = updateCompanySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid company update');
        }
        const updated = await updateCompanyService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Corporate Outreach Tracker (Campus Placement Officers & Admin)
  router.get(
    '/outreach',
    requirePermission('outreach:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const stage = typeof req.query.stage === 'string' ? req.query.stage : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const items = await listCompanyOutreachService(getAuthenticatedUser(req), { stage, search });
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/outreach',
    requirePermission('outreach:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createCompanyOutreachSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid corporate outreach payload',
          );
        }
        const created = await createCompanyOutreachService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/outreach/:id',
    requirePermission('outreach:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'outreach id');
        const parsed = updateCompanyOutreachSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid corporate outreach update payload',
          );
        }
        const updated = await updateCompanyOutreachService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/outreach/:id/convert-to-drive',
    requirePermission('outreach:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'outreach id');
        const parsed = convertOutreachToDriveSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid outreach conversion payload',
          );
        }
        const result = await convertOutreachToDriveService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.status(201).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Verified Talent Directory (Recruiter, Staff, Admin)
  router.get(
    '/talent',
    requirePermission('talent:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const department =
          typeof req.query.department === 'string' ? req.query.department : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const minCgpaRaw =
          typeof req.query.minCgpa === 'string' && req.query.minCgpa.length > 0
            ? Number(req.query.minCgpa)
            : undefined;
        const verifiedOnly = req.query.verifiedOnly === 'true';
        const rawEligibility =
          typeof req.query.eligibilityFilter === 'string' ? req.query.eligibilityFilter : undefined;
        const eligibilityFilter =
          rawEligibility === 'unplaced' || rawEligibility === 'upgrade_eligible'
            ? rawEligibility
            : 'all';

        const items = await listVerifiedTalentService(getAuthenticatedUser(req), {
          department,
          search,
          minCgpa: Number.isFinite(minCgpaRaw) ? minCgpaRaw : undefined,
          verifiedOnly,
          eligibilityFilter,
        });
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/talent/shortlists',
    requirePermission('talent:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listShortlistsService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/talent/shortlists/toggle',
    requirePermission('talent:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = toggleShortlistSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid shortlist payload');
        }
        const result = await toggleShortlistService(getAuthenticatedUser(req), parsed.data);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Direct Drive Invites (Recruiters / Placement Cell -> Students)
  router.get(
    '/invites',
    requireAnyPermission('talent:read', 'drive:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listInvitesService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/invites',
    requirePermission('talent:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createCandidateInviteSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid invite payload');
        }
        const created = await createInviteService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/invites/:id',
    requirePermission('application:create'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'invite id');
        const parsed = respondCandidateInviteSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid invite response');
        }
        const updated = await respondInviteService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Drives & Rich Dossiers
  router.get(
    '/drives',
    requirePermission('drive:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listDrivesService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/drives/:id/dossier',
    requirePermission('drive:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'drive id');
        const dossier = await getDriveDossierService(getAuthenticatedUser(req), id);
        res.json(dossier);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Verification-Gated HR Roster Sign-Off & Locked Export (Staff & Admin)
  router.get(
    '/drives/:id/hr-roster',
    requirePermission('roster:signoff'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'drive id');
        const roster = await getDriveHrRosterService(getAuthenticatedUser(req), id);
        res.json(roster);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/drives/:id/hr-roster/signoff',
    requirePermission('roster:signoff'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'drive id');
        const parsed = driveHrSignoffSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid HR roster sign-off payload',
          );
        }
        const signoff = await signoffDriveHrRosterService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.status(201).json(signoff);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/drives/:id/hr-roster/export.csv',
    requirePermission('csv:export'),
    requirePermission('roster:signoff'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'drive id');
        const exported = await exportDriveHrRosterCsvService(getAuthenticatedUser(req), id);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${exported.fileName}"`);
        res.send(exported.csvText);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/drives/:id/bookmark',
    requirePermission('drive:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'drive id');
        const result = await bookmarkDriveService(getAuthenticatedUser(req), id);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete(
    '/drives/:id/bookmark',
    requirePermission('drive:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'drive id');
        const result = await unbookmarkDriveService(getAuthenticatedUser(req), id);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/drives',
    requirePermission('drive:write'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createDriveSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid drive payload');
        }
        const created = await createDriveService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/drives/:id',
    requirePermission('drive:write'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'drive id');
        const parsed = updateDriveSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid drive update payload');
        }
        const updated = await updateDriveService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Past Hiring Analytics & Alumni Interview Prep
  router.get(
    '/analytics/past',
    requirePermission('analytics:read'),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const summary = await getPastAnalyticsService();
        res.json(summary);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/interview-experiences',
    requirePermission('analytics:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createInterviewExperienceSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid interview experience payload',
          );
        }
        const created = await createInterviewExperienceService(parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Applications & CSV Export
  router.get(
    '/applications/export.csv',
    requirePermission('csv:export'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const department =
          typeof req.query.department === 'string' ? req.query.department : undefined;
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const rawIds = typeof req.query.ids === 'string' ? req.query.ids : undefined;
        const applicationIds = rawIds
          ? rawIds
              .split(',')
              .map((v) => Number(v.trim()))
              .filter((n) => Number.isInteger(n) && n > 0)
          : undefined;
        const csv = await exportApplicationsCsvService(getAuthenticatedUser(req), {
          department,
          status,
          applicationIds: applicationIds && applicationIds.length > 0 ? applicationIds : undefined,
        });
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="placify-applications.csv"');
        res.send(csv);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/applications/bulk-status',
    requirePermission('application:bulk_manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = bulkUpdateApplicationsSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid bulk application status payload',
          );
        }
        const result = await bulkUpdateApplicationStatusService(
          getAuthenticatedUser(req),
          parsed.data,
        );
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/applications',
    requireAnyPermission('application:read_own', 'application:read_all'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const actor = getAuthenticatedUser(req);
        const parsed = applicationListQuerySchema.safeParse(req.query);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid filter parameters');
        }
        const result = await listApplicationsService(actor, parsed.data);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/applications',
    requirePermission('application:create'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createApplicationSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid application payload');
        }
        const created = await submitApplicationService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/applications/:id',
    requireAnyPermission('application:read_own', 'application:read_all'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const actor = getAuthenticatedUser(req);
        const id = parseIdParam(req.params.id, 'application id');
        const detail = await getApplicationDetailService(actor, id);
        res.json(detail);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/applications/:id',
    requirePermission('application:update_status'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'application id');
        const parsed = updateApplicationStatusSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid status update');
        }
        const updated = await updateApplicationStatusService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete(
    '/applications/:id',
    requirePermission('application:withdraw'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'application id');
        await withdrawApplicationService(getAuthenticatedUser(req), id);
        res.json({ withdrawn: true, id });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Interview Scheduling & Scorecards
  router.get(
    '/interviews',
    requirePermission('interview:read_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rawAppId =
          typeof req.query.applicationId === 'string' && req.query.applicationId.length > 0
            ? parseIdParam(req.query.applicationId, 'applicationId')
            : undefined;
        const items = await listInterviewsService(getAuthenticatedUser(req), rawAppId);
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/interviews/bulk-schedule',
    requirePermission('application:bulk_manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = bulkScheduleInterviewsSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid bulk interview schedule payload',
          );
        }
        const result = await bulkScheduleInterviewsService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/interviews',
    requirePermission('interview:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createInterviewSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid interview payload');
        }
        const created = await createInterviewService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/interviews/:id',
    requirePermission('interview:read_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'interview id');
        const parsed = updateInterviewStatusSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid interview update');
        }
        const updated = await updateInterviewStatusService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/interviews/:id/scorecard',
    requirePermission('interview:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'interview id');
        const parsed = createInterviewScorecardSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid interview scorecard payload',
          );
        }
        const scorecard = await upsertInterviewScorecardService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.status(201).json(scorecard);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/interviews/:id/release-feedback',
    requirePermission('interview:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'interview id');
        const parsed = releaseInterviewFeedbackSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid interview feedback release payload',
          );
        }
        const released = await releaseInterviewFeedbackService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(released);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/interviews/:id/appeal',
    requirePermission('interview:read_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'interview id');
        const parsed = createFeedbackAppealSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid feedback appeal payload',
          );
        }
        const appeal = await createFeedbackAppealService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.status(201).json(appeal);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/interviews/appeals/:id',
    requirePermission('portfolio:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'appeal id');
        const parsed = resolveFeedbackAppealSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid appeal resolution payload',
          );
        }
        const resolved = await resolveFeedbackAppealService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(resolved);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Offers
  router.get(
    '/offers',
    requireAnyPermission('offer:read_own', 'offer:read_all'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const actor = getAuthenticatedUser(req);
        const items = await listOffersService(actor);
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/offers/bulk-issue',
    requirePermission('offer:bulk_issue'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = bulkIssueOffersSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid bulk offer issuance payload',
          );
        }
        const result = await bulkIssueOffersService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/offers',
    requirePermission('offer:issue'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createOfferSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid offer payload');
        }
        const created = await issueOfferService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/offers/:id',
    requireAnyPermission('offer:read_own', 'offer:read_all'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const actor = getAuthenticatedUser(req);
        const id = parseIdParam(req.params.id, 'offer id');
        const detail = await getOfferDetailService(actor, id);
        res.json(detail);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/offers/:id',
    requirePermission('offer:respond'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'offer id');
        const parsed = updateOfferStatusSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid offer status');
        }
        const updated = await respondOfferService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/offers/:id/extend',
    requirePermission('offer:issue'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'offer id');
        const parsed = extendOfferValiditySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid offer extension payload',
          );
        }
        const updated = await extendOfferValidityService(
          getAuthenticatedUser(req),
          id,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Student-Wise Placement Roster (Staff & Admin)
  router.get(
    '/roster/placements',
    requirePermission('roster:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const department =
          typeof req.query.department === 'string' ? req.query.department : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const outcome = typeof req.query.outcome === 'string' ? req.query.outcome : undefined;
        const company = typeof req.query.company === 'string' ? req.query.company : undefined;
        const page = req.query.page ? Number(req.query.page) : undefined;
        const pageSize = req.query.pageSize ? Number(req.query.pageSize) : undefined;
        const roster = await getPlacementRosterService(getAuthenticatedUser(req), {
          department,
          search,
          outcome,
          company,
          page: page && Number.isInteger(page) && page > 0 ? page : undefined,
          pageSize: pageSize && Number.isInteger(pageSize) && pageSize > 0 ? pageSize : undefined,
        });
        res.json(roster);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/roster/placements/export',
    requirePermission('roster:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const department =
          typeof req.query.department === 'string' ? req.query.department : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const outcome = typeof req.query.outcome === 'string' ? req.query.outcome : undefined;
        const company = typeof req.query.company === 'string' ? req.query.company : undefined;
        const csv = await exportPlacementRosterCsvService(getAuthenticatedUser(req), {
          department,
          search,
          outcome,
          company,
        });
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="placify-placement-roster.csv"');
        res.send(csv);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Campus Placement Policy & Student Waivers
  router.get(
    '/policy',
    requirePermission('policy:read'),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const policy = await getPlacementPolicyService();
        res.json(policy);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/policy/admin',
    requirePermission('policy:manage'),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const overview = await getAdminPolicyOverviewService();
        res.json(overview);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/policy',
    requirePermission('policy:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = updatePlacementPolicySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid placement policy settings',
          );
        }
        const updated = await updatePlacementPolicyService(getAuthenticatedUser(req), parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/policy/waivers',
    requirePermission('policy:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createStudentWaiverSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid student policy waiver payload',
          );
        }
        const created = await createStudentWaiverService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete(
    '/policy/waivers/:id',
    requirePermission('policy:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'waiver id');
        const revoked = await revokeStudentWaiverService(getAuthenticatedUser(req), id);
        res.json(revoked);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Compliance Audit Logs (Staff & Admin)
  router.get(
    '/audit-logs',
    requirePermission('audit:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = auditLogListQuerySchema.safeParse(req.query);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid audit log query');
        }
        const result = await listAuditLogsService(getAuthenticatedUser(req), parsed.data);
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Notifications (top-right NotificationBellPopover)
  router.get(
    '/notifications',
    requirePermission('notification:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listNotificationsService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/notifications/:id/read',
    requirePermission('notification:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'notification id');
        const updated = await markNotificationReadService(getAuthenticatedUser(req), id);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/notifications/mark-all-read',
    requirePermission('notification:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await markAllNotificationsReadService(getAuthenticatedUser(req));
        res.json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Targeted Campus Announcements
  router.get(
    '/announcements',
    requirePermission('announcement:read'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listAnnouncementsService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/announcements',
    requirePermission('announcement:create'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createAnnouncementSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid announcement payload',
          );
        }
        const result = await createAnnouncementService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Admin User Governance & Pending Signups Approval Queue
  router.get(
    '/admin/users',
    requirePermission('user:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const role = typeof req.query.role === 'string' ? req.query.role : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const page = req.query.page ? Number(req.query.page) : undefined;
        const pageSize = req.query.pageSize ? Number(req.query.pageSize) : undefined;
        const items = await listAdminUsersService({
          status,
          role,
          search,
          page: page && Number.isInteger(page) && page > 0 ? page : undefined,
          pageSize: pageSize && Number.isInteger(pageSize) && pageSize > 0 ? pageSize : undefined,
        });
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/admin/users/:id',
    requirePermission('user:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'user id');
        const parsed = updateUserGovernanceSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid user governance update',
          );
        }
        const updated = await updateUserGovernanceService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Privacy
  router.get(
    '/privacy/consent',
    requirePermission('privacy:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const consent = await getPrivacyConsentService(getAuthenticatedUser(req));
        res.json(consent);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/privacy/consent',
    requirePermission('privacy:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = updatePrivacyConsentSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid privacy consent payload');
        }
        const updated = await updatePrivacyConsentService(getAuthenticatedUser(req), parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/privacy/my-data',
    requirePermission('privacy:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const snapshot = await exportMyDataService(getAuthenticatedUser(req));
        res.setHeader('Content-Disposition', 'attachment; filename="placify-my-data.json"');
        res.json(snapshot);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/privacy/deletion-requests',
    requireAnyPermission('privacy:manage_own', 'privacy:review_deletions'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const actor = getAuthenticatedUser(req);
        const items = await listDeletionRequestsService(actor);
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/privacy/deletion-request',
    requirePermission('privacy:manage_own'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createDeletionRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid deletion request');
        }
        const created = await createDeletionRequestService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/privacy/deletion-requests/:id',
    requirePermission('privacy:review_deletions'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'deletion request id');
        const parsed = updateDeletionRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid deletion status');
        }
        const updated = await updateDeletionRequestService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Dashboards
  router.get(
    '/dashboard/student',
    requirePermission('dashboard:student'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const summary = await getStudentDashboardService(getAuthenticatedUser(req));
        res.json(summary);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/dashboard/staff',
    requirePermission('dashboard:staff'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const summary = await getStaffDashboardService(getAuthenticatedUser(req));
        res.json(summary);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/dashboard/admin/summary',
    requirePermission('dashboard:admin'),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const summary = await getAdminDashboardService();
        res.json(summary);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/dashboard/recruiter',
    requirePermission('dashboard:recruiter'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const summary = await getRecruiterDashboardService(getAuthenticatedUser(req));
        res.json(summary);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  // Placement Guidance Bot (Gemini multi-turn mentorship)
  router.get(
    '/guidance/context',
    requirePermission('guidance:use'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rawStudentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;
        const studentId = rawStudentId ? parseIdParam(rawStudentId, 'studentId') : undefined;
        const context = await getGuidanceContextService(getAuthenticatedUser(req), studentId);
        res.json(context);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/guidance/sessions',
    requirePermission('guidance:use'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listGuidanceSessionsService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/guidance/sessions/:id',
    requirePermission('guidance:use'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'guidance session id');
        const detail = await getGuidanceSessionService(getAuthenticatedUser(req), id);
        res.json(detail);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.delete(
    '/guidance/sessions/:id',
    requirePermission('guidance:use'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'guidance session id');
        await deleteGuidanceSessionService(getAuthenticatedUser(req), id);
        res.json({ deleted: true, id });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/guidance/chat',
    requirePermission('guidance:use'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = guidanceChatRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid chat payload');
        }
        const reply = await sendGuidanceChatService(getAuthenticatedUser(req), parsed.data);
        res.json(reply);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/guidance/chat/stream',
    requirePermission('guidance:use'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      let headersFlushed = false;
      try {
        const parsed = guidanceChatRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid chat payload');
        }

        const result = await streamGuidanceChatService({
          actor: getAuthenticatedUser(req),
          input: parsed.data,
          onChunk: (text) => {
            if (!headersFlushed) {
              res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache, no-transform');
              res.setHeader('Connection', 'keep-alive');
              res.setHeader('X-Accel-Buffering', 'no');
              res.flushHeaders();
              headersFlushed = true;
            }
            if (!res.writableEnded) {
              res.write(`event: chunk\ndata: ${JSON.stringify({ text })}\n\n`);
            }
          },
        });

        if (!res.writableEnded) {
          if (!headersFlushed) {
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('X-Accel-Buffering', 'no');
            res.flushHeaders();
            headersFlushed = true;
          }
          res.write(`event: done\ndata: ${JSON.stringify(result)}\n\n`);
          res.end();
        }
      } catch (err: unknown) {
        if (!headersFlushed) {
          next(err);
          return;
        }
        if (!res.writableEnded) {
          const message = err instanceof Error ? err.message : 'Streaming guidance error';
          res.write(`event: error\ndata: ${JSON.stringify({ message })}\n\n`);
          res.end();
        }
      }
    },
  );

  // Admin Platform Studio & UX Feedback Collection
  router.get(
    '/platform/studio',
    requirePermission('platform:manage'),
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const overview = await getPlatformStudioOverviewService();
        res.json(overview);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/platform/settings',
    requirePermission('platform:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = updatePlatformSettingsSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid platform settings update',
          );
        }
        const updated = await updatePlatformSettingsService(getAuthenticatedUser(req), parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/platform/feedback',
    requirePermission('feedback:submit'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = createUxFeedbackSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid UX feedback payload',
          );
        }
        const created = await createUxFeedbackService(getAuthenticatedUser(req), parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/platform/feedback/:id',
    requirePermission('platform:manage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = parseIdParam(req.params.id, 'feedback id');
        const parsed = updateUxFeedbackSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid feedback triage update',
          );
        }
        const updated = await updateUxFeedbackService(getAuthenticatedUser(req), id, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.use('/roadmap', createRoadmapRouter());

  return router;
}
