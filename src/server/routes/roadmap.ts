import express, { type NextFunction, type Response } from 'express';
import {
  acceptRoadmapDiffSchema,
  createMilestoneEvidenceSchema,
  generateRoadmapSchema,
  patchMilestoneSchema,
  refreshMilestoneVideosSchema,
  verifyMilestoneEvidenceSchema,
} from '../../contracts/index.ts';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../errors.ts';
import {
  requireAuth,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  acceptRoadmapDiffService,
  addMilestoneEvidenceService,
  generateMyRoadmapService,
  getMyRoadmapService,
  getOfficerCohortReadinessSummaryService,
  listOfficerMilestoneEvidenceQueueService,
  patchMilestoneService,
  refreshMilestoneVideosService,
  verifyMilestoneEvidenceService,
} from '../services/roadmap-service.ts';

function parseIdParam(raw: string | string[] | undefined, label: string): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new BadRequestError(`Invalid ${label} parameter`);
  }
  return parsed;
}

function getAuthenticatedUser(req: AuthenticatedRequest) {
  if (!req.authUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.authUser;
}

function getAuthenticatedStudent(req: AuthenticatedRequest) {
  const user = getAuthenticatedUser(req);
  if (user.role !== 'student') {
    throw new ForbiddenError('Milestone roadmap endpoints are restricted to student accounts');
  }
  return user;
}

export function createRoadmapRouter(): express.Router {
  const router = express.Router();

  router.use(requireAuth);

  // Officer & Department Coordinator Roadmap Verification & Anonymized Cohort Readiness
  router.get(
    '/verifications',
    requirePermission('roadmap:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const items = await listOfficerMilestoneEvidenceQueueService(getAuthenticatedUser(req));
        res.json({ items });
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/evidence/:id/verify',
    requirePermission('roadmap:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const evidenceId = parseIdParam(req.params.id, 'evidence id');
        const parsed = verifyMilestoneEvidenceSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid evidence verification payload',
          );
        }
        const updated = await verifyMilestoneEvidenceService(
          getAuthenticatedUser(req),
          evidenceId,
          parsed.data,
        );
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get(
    '/cohort-readiness',
    requirePermission('roadmap:verify'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const summary = await getOfficerCohortReadinessSummaryService(getAuthenticatedUser(req));
        res.json(summary);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const student = getAuthenticatedStudent(req);
      const payload = await getMyRoadmapService(student);
      res.json(payload);
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post(
    '/generate',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const student = getAuthenticatedStudent(req);
        const parsed = generateRoadmapSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid roadmap generation payload',
          );
        }
        const result = await generateMyRoadmapService(student, parsed.data);
        res.status(result.mode === 'created' ? 201 : 200).json(result);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/accept',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const student = getAuthenticatedStudent(req);
        const roadmapId = parseIdParam(req.params.id, 'roadmap id');
        const parsed = acceptRoadmapDiffSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid roadmap accept payload',
          );
        }
        const accepted = await acceptRoadmapDiffService(student, roadmapId, parsed.data);
        res.json(accepted);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.patch(
    '/milestones/:id',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const student = getAuthenticatedStudent(req);
        const milestoneId = parseIdParam(req.params.id, 'milestone id');
        const parsed = patchMilestoneSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid milestone update payload',
          );
        }
        const updated = await patchMilestoneService(student, milestoneId, parsed.data);
        res.json(updated);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/milestones/:id/evidence',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const student = getAuthenticatedStudent(req);
        const milestoneId = parseIdParam(req.params.id, 'milestone id');
        const parsed = createMilestoneEvidenceSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid milestone evidence payload',
          );
        }
        const created = await addMilestoneEvidenceService(student, milestoneId, parsed.data);
        res.status(201).json(created);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  router.post(
    '/milestones/:id/videos',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const student = getAuthenticatedStudent(req);
        const milestoneId = parseIdParam(req.params.id, 'milestone id');
        const parsed = refreshMilestoneVideosSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            parsed.error.issues[0]?.message ?? 'Invalid video discovery payload',
          );
        }
        const refreshed = await refreshMilestoneVideosService(student, milestoneId, parsed.data);
        res.json(refreshed);
      } catch (err: unknown) {
        next(err);
      }
    },
  );

  return router;
}
