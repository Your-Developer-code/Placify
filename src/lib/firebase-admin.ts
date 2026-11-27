import fs from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

function resolveFirebaseProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID.trim().length > 0) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim().length > 0) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Ignore malformed or absent config in purely local password mode
  }
  return undefined;
}

const projectId = resolveFirebaseProjectId();
let resolvedAdminAuth: Auth | null = null;

if (projectId && process.env.DISABLE_FIREBASE_ADMIN !== 'true') {
  try {
    if (!getApps().length) {
      initializeApp({ projectId });
    }
    resolvedAdminAuth = getAuth();
  } catch {
    resolvedAdminAuth = null;
  }
}

export const adminAuth = resolvedAdminAuth;
export const isFirebaseAdminConfigured = Boolean(resolvedAdminAuth);

