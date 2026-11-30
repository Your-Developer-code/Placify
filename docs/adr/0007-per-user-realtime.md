# ADR 0007: Per-User Realtime Event Streaming & Replay

## Status
Accepted (`PLANNED` — Phase 4)

## Context
- **CURRENT (`src/server/realtime/drive-events.ts`, `src/server/routes/api.ts:235-261`)**:
  - Only `/api/events/drives` exists, backed by an in-memory `Set<Response>`.
  - It broadcasts `drive:created` / `drive:updated` globally without user/role/company filtering, cannot survive Cloud Run multi-instance scaling, emits no SSE `id:` cursor, and does not push persisted `notifications` (students/recruiters must poll `GET /api/notifications`).

## Decision
Adopt an authenticated, **per-user, replay-capable SSE architecture**:
1. **Per-User Connection Registry**: Replace global `Set<Response>` with `Map<userId, Set<ClientConnection>>` holding verified session identity (`userId`, `role`, `companyId?`, `assignedDepartment?`).
2. **Authoritative Dispatch Filtering**: Never trust client query parameters for tenant selection; filter outbound events strictly server-side by recipient `userId`, company release state (`recruiter`), or assigned department (`staff` coordinator).
3. **Persisted Notifications + `Last-Event-ID` Replay**: Assign monotonic event IDs correlated with persisted `notifications` / event log rows so reconnects with `Last-Event-ID` deterministically replay missed events without duplicates.
4. **Multi-Instance Pub/Sub**: Use Redis Pub/Sub (already provisioned in `docker-compose.yml`) or PostgreSQL `LISTEN/NOTIFY` so events triggered on any backend replica reach connected user streams.

## Consequences
- Eliminates polling lag for offer extensions, reschedule decisions, discrepancy alerts, and roster releases without risking cross-tenant PII leaks over SSE.
