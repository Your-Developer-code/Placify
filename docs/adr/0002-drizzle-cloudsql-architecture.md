# ADR 0002: Drizzle ORM & Cloud SQL PostgreSQL Persistence

## Status
Accepted

## Context
Placify requires relational integrity across users, students, placement drives, applications, offers, milestone roadmaps, notifications, and privacy compliance records, with zero startup connection storm risk in serverless or local embedded environments.

## Decision
1. **PostgreSQL + Drizzle ORM**: Schema is defined declaratively in `src/db/schema.ts` and `src/db/roadmap-schema.ts`, with numeric SQL migrations in `drizzle/0001_*.sql` through `drizzle/0004_*.sql` and runtime DDL bootstrap in `src/db/bootstrap.ts` + `src/db/roadmap-ddl.ts`.
2. **Object-Method Lazy Pooling**: `src/db/index.ts` configures `pg.Pool` via explicit `DATABASE_URL` or `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` properties (or zero-config embedded PGlite at `.placify-data/pg`) without eager startup `pool.connect()` probes or reconnect loops.
3. **Two-Layer Error Isolation**: Repositories catch raw PostgreSQL exceptions, log structured telemetry with Pino, and throw sanitized `AppError` instances serialized as `{ statusCode, message, error, timestamp, path }`.
