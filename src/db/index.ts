import 'dotenv/config';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { bootstrapEmbeddedPgSchema, bootstrapPostgresSchema } from './bootstrap.ts';
import * as schema from './schema.ts';

export type DatabaseClient = NodePgDatabase<typeof schema>;
export type DatabaseMode = 'database_url' | 'cloud_sql' | 'embedded_pglite';

declare global {
  var _postgresPool: Pool | undefined;
  var _pgliteClient: PGlite | undefined;
  var _schemaReadyPromise: Promise<void> | undefined;
}

function getDatabaseUrl(): string | null {
  const raw = process.env.DATABASE_URL?.trim();
  return raw && raw.length > 0 ? raw : null;
}

function getSqlHost(): string | null {
  const raw = process.env.SQL_HOST?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export function getDatabaseMode(): DatabaseMode {
  if (getDatabaseUrl()) {
    return 'database_url';
  }
  if (getSqlHost()) {
    return 'cloud_sql';
  }
  return 'embedded_pglite';
}

export function hasExternalPostgresConfig(): boolean {
  return getDatabaseMode() !== 'embedded_pglite';
}

function shouldUseSslForDatabaseUrl(url: string): boolean | { rejectUnauthorized: false } {
  const explicitSsl = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (explicitSsl === 'true' || explicitSsl === 'require') {
    return { rejectUnauthorized: false };
  }
  if (explicitSsl === 'false' || explicitSsl === 'disable') {
    return false;
  }
  if (/sslmode=require|sslmode=verify/i.test(url)) {
    return { rejectUnauthorized: false };
  }
  return false;
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const databaseUrl = getDatabaseUrl();
    const maxPoolSize = Number(process.env.PG_POOL_MAX ?? 25);
    if (databaseUrl) {
      global._postgresPool = new Pool({
        connectionString: databaseUrl,
        ssl: shouldUseSslForDatabaseUrl(databaseUrl),
        max: Number.isFinite(maxPoolSize) && maxPoolSize > 0 ? maxPoolSize : 25,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 15_000,
        allowExitOnIdle: true,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: Number.isFinite(maxPoolSize) && maxPoolSize > 0 ? maxPoolSize : 25,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 15_000,
        allowExitOnIdle: true,
      });
    }

    global._postgresPool.on('error', (err: Error) => {
      process.stderr.write(`Unexpected error on idle SQL pool client: ${err.message}\n`);
    });
  }
  return global._postgresPool;
};

function getEmbeddedPglite(): PGlite {
  if (!global._pgliteClient) {
    const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
    if (isTestEnv) {
      global._pgliteClient = new PGlite();
    } else {
      const dataDir = path.resolve(process.cwd(), '.placify-data/pg');
      fs.mkdirSync(dataDir, { recursive: true });
      global._pgliteClient = new PGlite(dataDir);
    }
  }
  return global._pgliteClient;
}

export async function ensureDatabaseSchemaReady(): Promise<void> {
  if (!global._schemaReadyPromise) {
    if (hasExternalPostgresConfig()) {
      const pool = createPool();
      global._schemaReadyPromise = bootstrapPostgresSchema(pool).catch((err: unknown) => {
        global._schemaReadyPromise = undefined;
        throw err;
      });
    } else {
      const client = getEmbeddedPglite();
      global._schemaReadyPromise = bootstrapEmbeddedPgSchema(client).catch((err: unknown) => {
        global._schemaReadyPromise = undefined;
        throw err;
      });
    }
  }
  await global._schemaReadyPromise;
}

export async function checkDatabaseConnection(): Promise<{
  mode: DatabaseMode;
  connected: boolean;
  error?: string;
}> {
  const mode = getDatabaseMode();
  try {
    await ensureDatabaseSchemaReady();
    if (hasExternalPostgresConfig()) {
      await createPool().query('SELECT 1');
    } else {
      const client = getEmbeddedPglite();
      await client.waitReady;
      await client.query('SELECT 1');
    }
    return { mode, connected: true };
  } catch (err: unknown) {
    return {
      mode,
      connected: false,
      error: err instanceof Error ? err.message : 'Database connection error',
    };
  }
}

export const db: DatabaseClient = hasExternalPostgresConfig()
  ? drizzlePg(createPool(), { schema })
  : (drizzlePglite(getEmbeddedPglite(), { schema }) as unknown as DatabaseClient);
