# ADR 0002: Drizzle ORM & Cloud SQL PostgreSQL Persistence

## Status
Accepted

## Context
CareerForge requires relational integrity across users, students, placement drives, applications, offers, notifications, and privacy compliance records, with zero startup connection storm risk in serverless environments.

## Decision
1. **PostgreSQL + Drizzle ORM**: Schema is defined declaratively in `src/db/schema.ts` with numeric SQL migrations in `drizzle/0001_*.sql` and `drizzle/0002_*.sql`.
2. **Object-Method Lazy Pooling**: `src/db/index.ts` configures `pg.Pool` via explicit `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` properties without eager startup `pool.connect()` probes or reconnect loops.
3. **Two-Layer Error Isolation**: Repositories catch raw PostgreSQL exceptions, log structured telemetry with Pino, and throw sanitized `AppError` instances serialized as `{ statusCode, message, error, timestamp, path }`.
