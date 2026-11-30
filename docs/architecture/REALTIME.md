# Placify Realtime Architecture (SSE)

> **Tagging Convention**: Every statement is tagged **`CURRENT (<path>:<line>)`** or **`PLANNED`**.

---

## 1. Current Implementation & Limitations (`CURRENT`)

- **Transport & Endpoint (`src/server/routes/api.ts:235-261`, `src/server/realtime/drive-events.ts:1-31`)**:
  - Single SSE endpoint: `GET /api/events/drives` guarded by `requirePermission('drive:read')`.
  - Maintains an in-memory `const sseClients = new Set<Response>()` inside `drive-events.ts:8`.
  - Emits only two event types (`drive:created`, `drive:updated`) without SSE `id:` headers, sequence numbers, or `Last-Event-ID` replay.
  - Sends heartbeats every 25s (`: heartbeat\n\n`).
- **Security & Reliability Gaps (`CURRENT`)**:
  1. **No Per-User Scoping**: `broadcastDriveEvent` loops over every connected client and broadcasts globally. While drives are semi-public to campus students, extending this pattern to applications/offers/interviews would leak cross-student or cross-company PII.
  2. **Single-Process Only**: In-memory `Set<Response>` drops events across horizontal replicas or Cloud Run instances.
  3. **No Reconnect Replay**: Dropped connections miss events permanently because there is no persisted event cursor or `Last-Event-ID` handling.
  4. **Dispersed Notifications**: Persisted `notifications` (`src/db/schema.ts:654-669`) are only fetched via polling `GET /api/notifications` (`src/server/routes/api.ts:1844`), never pushed over SSE.

---

## 2. Planned Per-User SSE Architecture (`PLANNED`)

### Unified Authenticated Stream
- Endpoint: `GET /api/events/stream` (`requireAuth`) replacing/superseding un-scoped global broadcast.
- **Connection Registry**: Map connections by `userId` (`Map<number, Set<ClientStream>>`), tagged with `{ userId, role, companyId?, assignedDepartment? }`.
- **Multi-Instance Fanout**: Redis Pub/Sub (matching `redis` in `docker-compose.yml` / `docs/guides/DEPLOYMENT.md`) or PostgreSQL `LISTEN/NOTIFY` dispatching serialized event envelopes to active API instances.

### Subscribe Authorization Rules
1. At SSE handshake, validate active `users.accountStatus === 'active'` and `users.deletedAt === null`.
2. **Never accept client-supplied arbitrary `userId`, `companyId`, or `department` query filters without verifying against the authenticated session record**.
3. Before writing any event to a socket, verify target scope:
   - `student`: `event.targetUserId === user.id` OR campus-wide public `drive:*` / matching `announcement`.
   - `recruiter`: `event.targetUserId === user.id` OR `event.companyId === recruiterProfile.companyId` (and **only** for officer-released applicants!).
   - `staff` (`assignedDepartment === null`): `event.targetUserId === user.id` OR officer-operational events (`verification:*`, `roster:*`, `application:*`, `offer:*`, `drive:*`).
   - `staff` (`assignedDepartment !== null`): events scoped to `event.department === user.assignedDepartment` OR `drive:*`.
   - `admin`: `event.targetUserId === user.id` OR governance events (`user:pending_approval`, `deletion_request:created`, `policy:updated`, `drive:*`). **Never** raw private student PII beyond governance scope.

---

## 3. Per-User SSE Event Catalog (`PLANNED`)

Every user-facing SSE event correlates 1:1 with a persisted row in `notifications` (for actionable user alerts) or an immutable domain event stream ID:

| Event Name | Recipient Roles | Persistence & Scope | Payload Summary |
| :--- | :--- | :--- | :--- |
| `notification:created` | `student`, `recruiter`, `staff`, `admin` | Persisted in `notifications` (`userId = recipient.id`) | `{ notificationId, category, title, message, actionUrl, createdAt }` |
| `drive:created` / `drive:updated` | All active authenticated users | Optional `announcements`/notifications for eligible cohort | `{ driveId, companyName, roleTitle, status, deadline }` |
| `verification:discrepancy_opened` / `resolved` | Owning `student`, `staff` (scoped dept/officer) | Persisted in `notifications` + `verification_discrepancies` | `{ studentId, discrepancyId, fieldName, status }` |
| `application:released_to_recruiter` | Company `recruiter` (`companyId`), Owning `student` | Persisted in `notifications` + `drive_roster_signoffs` | `{ applicationId, driveId, releasedAt }` |
| `application:stage_changed` | Owning `student` (and `staff` officer) | Persisted in `notifications` | `{ applicationId, driveId, fromStatus, toStatus, updatedAt }` |
| `interview:scheduled` / `reschedule_requested` / `reschedule_decided` | Owning `student`, Company `recruiter` | Persisted in `notifications` | `{ interviewId, applicationId, roundNumber, status, scheduledAt }` |
| `feedback:shared` / `appeal:updated` | Owning `student`, Company `recruiter`, `staff` officer | Persisted in `notifications` | `{ roundResultId, applicationId, sharedSummaryReady }` |
| `offer:issued` / `offer:responded` / `offer:expired` | Owning `student`, Company `recruiter`, `staff` officer | Persisted in `notifications` | `{ offerId, applicationId, companyName, status, expiresAt, offerSource }` |
| `governance:approval_needed` / `deletion_requested` | `admin` | Persisted in `notifications` | `{ requestType, entityId, summary }` |

---

## 4. `Last-Event-ID` Replay & Persisted Notifications (`PLANNED`)

- **Monotonic Event IDs**:
  - Persisted user notifications carry monotonically increasing numeric `notifications.id` (or a dedicated `realtime_events` cursor table with TTL e.g. 7 days).
  - Every SSE frame emits:
    ```text
    id: <event_seq_id>
    event: <event_name>
    data: <json_payload>
    ```
- **Replay on Reconnect**:
  - On reconnect, browser `EventSource` sends `Last-Event-ID: <id>`.
  - Server validates `<id>` as positive integer, queries persisted events/notifications where `userId = currentUser.id AND id > lastEventId` (capped at e.g. 100 recent events ordered ascending, falling back to a `sync:full_refresh` hint if gap exceeds retention window), and replays them in order before switching to live subscription.
- **Keepalive & Cleanup**:
  - 25s SSE comment heartbeat; server-side ping checks drop stale sockets cleanly and decrement per-user connection limits (e.g. max 5 concurrent tabs per user).
