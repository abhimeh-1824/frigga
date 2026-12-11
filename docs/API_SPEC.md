# QueueLess – API Specification

Base URL: `/api/v1`  
Format: JSON. Success: `{ "success": true, "data": ... }`. Error: `{ "success": false, "message": "...", "code": "..." }`.

## Auth types
- **Public**: no login (customers).
- **Customer**: header `x-session-id: <customerSessionId>` must match the token.
- **Staff**: `Authorization: Bearer <JWT>`. Roles: `ADMIN`, `SPECIALIST`.

## Status values
`WAITING`, `CALLED`, `MISSED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`

## Common error codes
`VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `INVALID_TRANSITION` (409), `NO_ELIGIBLE_SPECIALIST` (info, token stays WAITING), `SERVER_ERROR` (500)

---

## 1. Auth

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/login` | Public | Staff login |
| GET | `/auth/me` | Staff | Current user |

`POST /auth/login`
```json
// request
{ "email": "rahul@salon.com", "password": "secret" }
// response
{ "success": true, "data": { "token": "jwt", "user": { "id": "...", "name": "Rahul", "role": "SPECIALIST", "specialistId": "..." } } }
```

---

## 2. Public / customer

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/salons/:salonId/services` | Public | List active services (QR join page) |
| POST | `/salons/:salonId/tokens` | Public | Join the queue |
| GET | `/tokens/:tokenId` | Customer | Track token |
| POST | `/tokens/:tokenId/available` | Customer | "I'm Available" (MISSED -> WAITING) |
| POST | `/tokens/:tokenId/cancel` | Customer | Cancel request |

`GET /salons/:salonId/services`
```json
{ "success": true, "data": [ { "id": "...", "name": "Haircut", "durationMin": 30 } ] }
```

`POST /salons/:salonId/tokens`
```json
// request (exactly one service)
{ "serviceId": "...", "customerName": "Aman" }
// response 201
{ "success": true, "data": {
  "tokenId": "...", "tokenNumber": "Q-101", "customerSessionId": "uuid",
  "service": { "id": "...", "name": "Haircut", "durationMin": 30 },
  "specialist": { "id": "...", "name": "Rahul" },   // null if not assigned yet
  "status": "WAITING", "queuePosition": 3, "estimatedTurnAt": "2026-12-11T17:00:00Z"
} }
```
Rules: one service only; `customerName` 2-50 chars; rate limited.

`GET /tokens/:tokenId`
```json
{ "success": true, "data": {
  "tokenNumber": "Q-102", "customerName": "Aman",
  "service": { "name": "Haircut", "durationMin": 30 },
  "specialist": { "name": "Rahul" }, "status": "CALLED",
  "queuePosition": 1, "estimatedTurnAt": "...", "responseDeadlineAt": "...", "missedCount": 0
} }
```

`POST /tokens/:tokenId/available` — allowed only if status is `MISSED`. Sets WAITING, keeps current position, recalculates ETA. Otherwise `409 INVALID_TRANSITION`.

`POST /tokens/:tokenId/cancel` — allowed from WAITING, CALLED, MISSED. Not allowed from IN_PROGRESS, COMPLETED, CANCELLED.

---

## 3. Specialist

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/specialist/queue` | SPECIALIST | Own assigned customers in order |
| POST | `/specialist/call-next` | SPECIALIST | Call next eligible customer (WAITING -> CALLED) |
| POST | `/tokens/:tokenId/start` | SPECIALIST | Customer arrived (CALLED -> IN_PROGRESS) |
| POST | `/tokens/:tokenId/complete` | SPECIALIST | IN_PROGRESS -> COMPLETED, then next customer is called |
| POST | `/tokens/:tokenId/missed` | SPECIALIST | Mark missed after window expires (CALLED -> MISSED, rotation) |
| PATCH | `/specialist/availability` | SPECIALIST | `{ "availability": "AVAILABLE" \| "UNAVAILABLE" }` |

Rules:
- `call-next` skips MISSED tokens and sets `calledAt` and `responseDeadlineAt` (now + `responseWindowSec`), schedules the missed-deadline job.
- `start` cancels the missed-deadline job.
- `missed` and the automatic job both run the same rotation logic.
- A specialist can act only on their own tokens.

`GET /specialist/queue`
```json
{ "success": true, "data": { "current": { "tokenId": "...", "tokenNumber": "Q-101", "status": "IN_PROGRESS" },
  "queue": [ { "tokenId": "...", "tokenNumber": "Q-103", "customerName": "Aman", "service": "Haircut", "status": "WAITING", "queuePosition": 1 } ] } }
```

---

## 4. Admin

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/admin/services` | ADMIN | List all services |
| POST | `/admin/services` | ADMIN | Create `{ name, durationMin }` |
| PATCH | `/admin/services/:id` | ADMIN | Update name, duration, isActive |
| GET | `/admin/specialists` | ADMIN | List specialists with services |
| POST | `/admin/specialists` | ADMIN | Create specialist + login |
| PATCH | `/admin/specialists/:id` | ADMIN | Update name, availability, isActive |
| PUT | `/admin/specialists/:id/services` | ADMIN | Set capabilities `{ "serviceIds": ["..."] }` |
| GET | `/admin/queues` | ADMIN | All active queues grouped by specialist |
| GET | `/admin/tokens` | ADMIN | Filter by `status`, `date`, `specialistId`, page and limit |
| GET | `/admin/stats` | ADMIN | Queue statistics |
| GET | `/admin/qr` | ADMIN | Salon QR code (PNG/URL) |
| PATCH | `/admin/salon/settings` | ADMIN | `responseWindowSec`, `notifyBeforeMin` |

`GET /admin/stats`
```json
{ "success": true, "data": { "waiting": 6, "inProgress": 2, "completedToday": 14, "cancelledToday": 1, "missedToday": 3, "avgWaitMin": 18 } }
```

---

## 5. Socket.IO events

Connect to `SOCKET_URL`. Join rooms:
- Staff: emit `join:salon` with `{ salonId }` after JWT handshake.
- Customer: emit `join:token` with `{ tokenId, customerSessionId }`.

Server -> client events (payload includes `tokenId`, `status`, `queuePosition`, `estimatedTurnAt` where relevant):

| Event | When |
|---|---|
| `token:joined` | Customer joined |
| `token:assigned` | Specialist assigned |
| `queue:updated` | Positions or ETA changed |
| `turn:approaching` | 5 minutes before ETA |
| `token:called` | Specialist called the customer |
| `token:missed` | Response window expired |
| `token:available` | Customer confirmed availability |
| `service:started` | Service started |
| `service:completed` | Service completed |

---

## 6. Valid transitions (enforced server side)

| From | Allowed to |
|---|---|
| WAITING | CALLED, CANCELLED |
| CALLED | IN_PROGRESS, MISSED, CANCELLED |
| MISSED | WAITING, CANCELLED |
| IN_PROGRESS | COMPLETED |
| COMPLETED | none |
| CANCELLED | none |
