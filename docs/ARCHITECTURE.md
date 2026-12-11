# QueueLess – Architecture

Based on BRD v2.1 and `docs/ERD.md`. This file explains how the parts fit together.

## 1. Layers

```
Clients (React)
  Customer app | Specialist dashboard | Admin dashboard
        |  HTTPS REST + WebSocket
        v
API layer: Node.js + Express + Socket.IO
        |
        v
Services: Auth and roles | Queue engine | Notification scheduler | Realtime publisher
        |                      |                  |                       |
        v                      v                  v                       v
     MongoDB                Redis             BullMQ workers         Redis Pub/Sub
 (source of truth)    (order, locks, state)   (delayed jobs)     (broadcast to sockets)
```

| Layer | Responsibility |
|---|---|
| Clients | UI for customers (no login), specialists and admins |
| API layer | REST endpoints, validation, JWT auth, Socket.IO connections |
| Auth and roles | Staff login, role checks (ADMIN, SPECIALIST) |
| Queue engine | Token creation, specialist assignment, status transitions, missed-turn rotation, ETA calculation |
| Notification scheduler | Creates and cancels BullMQ jobs for advance alerts and response deadlines |
| Realtime publisher | Publishes events to Redis Pub/Sub after every change |
| MongoDB | Permanent records: tokens, services, specialists, history, notifications |
| Redis | Fast queue state and locks. Can be rebuilt from MongoDB |
| BullMQ | Delayed jobs and retries |
| Redis Pub/Sub | Fan-out of events so any server instance can reach its sockets |

## 2. Core principles
1. MongoDB is the source of truth. Always write MongoDB first, then update Redis.
2. Redis is disposable. If it is empty after a restart, rebuild queue state from MongoDB.
3. Every queue change is atomic: acquire `lock:queue:{salonId}`, check token `version`, apply the change, release.
4. Every change ends with the same three steps: recalculate positions and ETA, write history, publish an event.
5. Delayed jobs are hints, not truth. A job must re-read the token from MongoDB before acting.

## 3. Redis keys

| Key | Type | Content |
|---|---|---|
| `queue:{salonId}:{serviceId}` | Sorted set | tokenId scored by queuePosition |
| `specialist:{specialistId}:state` | Hash | availability, currentTokenId |
| `token:{tokenId}:state` | Hash | status, position, estimatedTurnAt |
| `lock:queue:{salonId}` | String (lock, short TTL) | Guards assignment and rotation |
| `salon:{salonId}:events` | Pub/Sub channel | Live events |

## 4. BullMQ jobs

| Queue | Job id | Delay | Processor does |
|---|---|---|---|
| `advance-notify` | `notify-<tokenId>` | ETA minus `notifyBeforeMin` | Load token. If still WAITING, send "turn approaching" event, mark Notification SENT |
| `missed-deadline` | `missed-<tokenId>` | `responseWindowSec` after call | Load token. If still CALLED, run missed-turn rotation. Otherwise do nothing |
| `missed-confirm` | `confirm-<tokenId>` | Immediate | Send "Are you still available?" notification |

- Use `attempts` and exponential `backoff` for retries.
- When ETA changes, remove the old job by id and add a new one.
- When a service starts or the token is cancelled, remove its pending jobs.
- Run workers in a separate process (`backend/src/jobs/worker.js`).

## 5. Main flows

### 5.1 Customer joins
1. `POST /salons/:salonId/tokens` with serviceId and name.
2. Generate token number with atomic `$inc` on TokenCounter.
3. Under the queue lock: find eligible specialists (SpecialistService), pick the one with the least pending duration, set position.
4. If no one is eligible, keep WAITING without a specialist.
5. Save token and history in MongoDB, update Redis, calculate ETA.
6. Schedule `advance-notify`. Publish `token:joined`, `token:assigned`, `queue:updated`.

### 5.2 Call, start, complete
1. Specialist calls next: first WAITING token (skip MISSED). Status CALLED, set `responseDeadlineAt`, schedule `missed-deadline`, publish `token:called`.
2. Customer arrives: specialist starts. Status IN_PROGRESS, remove the deadline job, publish `service:started`.
3. Specialist completes. Status COMPLETED, specialist becomes available, recalculate ETAs, call the next eligible customer, publish `service:completed` and `queue:updated`.

### 5.3 Missed-turn rotation
Triggered by the `missed-deadline` job or the specialist's "mark missed" action.
1. Lock the queue. Load the token. If it is not CALLED, stop.
2. Set MISSED, `missedAt`, increase `missedCount`.
3. Swap position with the next active token (one step backward). Never touch IN_PROGRESS or COMPLETED tokens.
4. Write history with positionBefore and positionAfter.
5. Add `missed-confirm` job. Publish `token:missed` and `queue:updated`.
6. The next customer is called.

Example: queue Q-101, Q-102, Q-103, Q-104 and Q-102 misses, so the order becomes Q-101, Q-103, Q-102, Q-104.

### 5.4 "I'm Available"
1. `POST /tokens/:id/available`. Allowed only from MISSED.
2. Set WAITING and `availabilityConfirmedAt`, keep the current position.
3. Recalculate ETA, schedule a new `advance-notify`, publish `token:available` and `queue:updated`.
4. If the customer never confirms, the token stays MISSED and is never called.

## 6. Real-time flow
```
Service change -> publish to Redis channel salon:{id}:events
              -> Socket.IO subscriber on every server instance
              -> emit to room salon:{id} (staff) and token:{id} (customer)
              -> React hook updates state
```
Clients fall back to polling every 15 seconds if the socket drops.

## 7. Security
- JWT for staff, role middleware per route.
- Customers prove ownership with `customerSessionId` (header `x-session-id`).
- Input validation on every endpoint, rate limit on the public join endpoint.
- Secrets in `.env`, never in code. CORS limited to the frontend origin.

## 8. Deployment (suggested)
- `frontend` -> static hosting (Vercel/Netlify).
- `backend` API and `worker` as two processes of the same codebase.
- MongoDB Atlas, managed Redis.
- Env vars: `MONGO_URI`, `REDIS_URL`, `JWT_SECRET`, `CLIENT_URL`, `PORT`.

## 9. MVP simplification
For the first version the minimum is MongoDB + BullMQ (Redis) + Socket.IO. The Redis sorted set for queue order and Pub/Sub can be added later; with one server instance, Socket.IO can emit directly. Keep the service interfaces the same so these can be swapped in without rewriting business logic.
