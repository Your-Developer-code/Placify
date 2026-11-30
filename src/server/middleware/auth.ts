import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { hasPermission, USER_ROLES, type Permission, type UserRole, type UserSummary } from '../../contracts/index.ts';
import { ensureSeededDatabase } from '../../db/seed.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { ForbiddenError, UnauthorizedError } from '../errors.ts';
import { logger } from '../logger.ts';
import { findUserByUid, upsertFirebaseUser } from '../repositories/placement-repository.ts';

export const SESSION_COOKIE_NAME = 'cf_session';
const SESSION_PREFIX = 'cf1.';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
let fallbackSessionSecret: string | null = null;

export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  if (!fallbackSessionSecret) {
    fallbackSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackSessionSecret;
}

export function signSessionToken(uid: string, role: UserRole): string {
  const payload = Buffer.from(JSON.stringify({ uid, role, iat: Date.now() }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${SESSION_PREFIX}${payload}.${sig}`;
}

export function verifySessionToken(rawToken: string): { uid: string; role: UserRole } | null {
  const token = rawToken.startsWith(SESSION_PREFIX)
    ? rawToken.slice(SESSION_PREFIX.length)
    : rawToken;
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [payload, signature] = parts;
  if (!payload || !signature) {
    return null;
  }
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'uid' in parsed &&
      'role' in parsed &&
      'iat' in parsed &&
      typeof parsed.uid === 'string' &&
      typeof parsed.role === 'string' &&
      typeof parsed.iat === 'number' &&
      Number.isFinite(parsed.iat) &&
      (USER_ROLES as readonly string[]).includes(parsed.role)
    ) {
      const ageMs = Date.now() - parsed.iat;
      if (ageMs > SESSION_MAX_AGE_MS || ageMs < -60_000) {
        return null;
      }
      return { uid: parsed.uid, role: parsed.role as UserRole };
    }
    return null;
  } catch (err: unknown) {
    logger.warn({ err }, 'Malformed session token payload');
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: UserSummary;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const protoHeader = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  return Boolean(req.secure || (typeof protoHeader === 'string' && protoHeader.split(',')[0]?.trim() === 'https'));
}

export function setSessionCookie(req: Request, res: Response, uid: string, role: UserRole): string {
  const token = signSessionToken(uid, role);
  const https = isHttpsRequest(req);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: https ? 'none' : 'lax',
    secure: https,
    path: '/',
    maxAge: SESSION_MAX_AGE_MS,
  });
  return token;
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: https ? 'none' : 'lax',
    secure: https,
    path: '/',
  });
}

export async function attachAuthContext(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const rawCookie = cookies?.[SESSION_COOKIE_NAME];
    const hasBearer = Boolean(authHeader && authHeader.startsWith('Bearer '));
    const hasCookie = typeof rawCookie === 'string' && rawCookie.length > 0;

    if (!hasBearer && !hasCookie) {
      next();
      return;
    }

    await ensureSeededDatabase();

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      if (bearerToken.startsWith(SESSION_PREFIX)) {
        const session = verifySessionToken(bearerToken);
        if (!session) {
          next(new UnauthorizedError('Invalid or expired session token'));
          return;
        }
        const user = await findUserByUid(session.uid);
        if (!user) {
          next(new UnauthorizedError('Account associated with session not found'));
          return;
        }
        if (user.accountStatus && user.accountStatus !== 'active') {
          next(new ForbiddenError(`Account access restricted (${user.accountStatus.replace(/_/g, ' ')})`));
          return;
        }
        req.authUser = user;
        next();
        return;
      }

      if (bearerToken.length > 0) {
        if (!adminAuth) {
          next(new UnauthorizedError('Firebase ID token verification is disabled in local-only mode'));
          return;
        }
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        const email = decoded.email ?? `${decoded.uid}@placify.edu.in`;
        const fullName =
          typeof decoded.name === 'string' && decoded.name.trim().length > 0
            ? decoded.name
            : email.split('@')[0] ?? 'Placify User';
        const picture = typeof decoded.picture === 'string' ? decoded.picture : null;
        const user = await upsertFirebaseUser({
          uid: decoded.uid,
          email,
          fullName,
          avatarUrl: picture,
        });
        if (user.accountStatus && user.accountStatus !== 'active') {
          next(new ForbiddenError(`Account access restricted (${user.accountStatus.replace(/_/g, ' ')})`));
          return;
        }
        req.authUser = user;
        next();
        return;
      }
    }

    if (typeof rawCookie === 'string' && rawCookie.length > 0) {
      const session = verifySessionToken(rawCookie);
      if (session) {
        const user = await findUserByUid(session.uid);
        if (user && (!user.accountStatus || user.accountStatus === 'active')) {
          req.authUser = user;
          next();
          return;
        }
        if (user && user.accountStatus && user.accountStatus !== 'active') {
          clearSessionCookie(req, _res);
        }
      }
    }

    next();
  } catch (err: unknown) {
    logger.error({ err }, 'Authentication context resolution failed');
    next(new UnauthorizedError('Invalid or expired authentication credentials', { cause: err }));
  }
}

export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    next(new UnauthorizedError('Authentication required to access this resource'));
    return;
  }
  next();
}

export function requirePermission(permission: Permission) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }
    if (!hasPermission(req.authUser.role, permission)) {
      next(new ForbiddenError(`Role "${req.authUser.role}" lacks "${permission}" permission`));
      return;
    }
    next();
  };
}

export function requireAnyPermission(...permissions: Permission[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }
    const role = req.authUser.role;
    if (!permissions.some((permission) => hasPermission(role, permission))) {
      next(
        new ForbiddenError(
          `Role "${role}" lacks any required permission (${permissions.join(', ')})`,
        ),
      );
      return;
    }
    next();
  };
}
