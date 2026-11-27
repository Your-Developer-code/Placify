import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const databaseUrl = process.env.DATABASE_URL?.trim();
const sqlHost = process.env.SQL_HOST?.trim();
const sqlDbName = process.env.SQL_DB_NAME?.trim() || 'placify';
const user = process.env.SQL_ADMIN_USER?.trim() || process.env.SQL_USER?.trim();
const password = process.env.SQL_ADMIN_PASSWORD?.trim() || process.env.SQL_PASSWORD?.trim();

if (!databaseUrl && (!sqlHost || !user || !password)) {
  throw new Error(
    'Set DATABASE_URL (for local PostgreSQL) or SQL_HOST + SQL_ADMIN_USER + SQL_ADMIN_PASSWORD before running drizzle-kit.',
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? { url: databaseUrl }
    : {
        host: sqlHost!,
        user: user!,
        password: password!,
        database: sqlDbName,
        ssl: false,
      },
  verbose: true,
});
