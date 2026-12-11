---
applyTo: "backend/**"
---

# Backend Instructions (Node.js + Express + Mongoose + Redis + BullMQ)

General rules are in `AGENTS.md`. These add backend-specific detail.

## Layering
- `routes/` map URLs to controllers only.
- `controllers/` read the request, call a service, send the response. No business logic.
- `services/` hold all business logic and can be unit tested without Express.
- `models/` hold Mongoose schemas, indexes and simple validators only.

## Mongoose models (see `docs/ERD.md`)
- Models: Salon, User, Service, Specialist, SpecialistService, Token, TokenStatusHistory, Notification, TokenCounter.
- Use `timestamps: true` on every schema and `ref` for foreign keys.
- Required indexes:
  - Token: `(salonId, status, queuePosition)`, `(salonId, specialistId, status)`, unique `(salonId, tokenNumber)`, `(customerSessionId, status)`
  - SpecialistService: unique `(specialistId, serviceId)`
  - TokenCounter: unique `(salonId, date)`
  - Notification: `(status, scheduledFor)`
- Token has a `version` field. Update with a version check to prevent conflicting writes.

## Token creation
- Generate the number with `TokenCounter.findOneAndUpdate({ salonId, date }, { $inc: { lastSeq: 1 } }, { upsert: true, new: true })`.
- Copy `durationMin` from Service into `expectedDurationMin` at join time.
- Create a TokenStatusHistory entry for the first status (WAITING).

## Assignment (queue service)
1. Find specialists linked to the token's service via SpecialistService.
2. Keep only specialists that are AVAILABLE or have the shortest remaining workload.
3. Choose the one with the least pending duration. If none is eligible, leave `specialistId` null and keep the token WAITING.
4. Run the whole step inside a lock (Redis lock `lock:queue:{salonId}`) so two requests cannot assign the same specialist slot.

## Missed-turn rotation
- Triggered when the response deadline passes without the customer responding.
- Inside one atomic operation: set status MISSED, `missedAt`, increment `missedCount`, swap `queuePosition` with the next active token of the same queue, write TokenStatusHistory with `positionBefore` and `positionAfter`, schedule the "I'm Available" notification, emit events.
- Never touch IN_PROGRESS or COMPLETED tokens.
- `POST /tokens/:id/available` is allowed only when status is MISSED. It sets WAITING, `availabilityConfirmedAt`, keeps the position, recalculates ETA.

## Estimated turn time
- ETA = specialist's current remaining time + sum of `expectedDurationMin` of tokens ahead in the same specialist queue.
- Recalculate for all affected tokens after join, call, start, complete, miss, available and cancel.
- Reschedule the advance notification job when the ETA changes (cancel by `bullJobId`).

## BullMQ
- Queues: `advance-notify` (delay = ETA - notifyBeforeMin), `missed-deadline` (delay = responseWindowSec).
- Use stable job ids (for example `missed-<tokenId>`) so duplicates can be found and removed.
- Every processor must first load the token from MongoDB and exit silently if the status no longer matches what the job expects.
- Configure `attempts` and exponential `backoff`. Log failures and set Notification status FAILED after the last attempt.
- Run workers in a separate file (`jobs/worker.js`) so they can be started apart from the API.

## Redis
- Keys: `queue:{salonId}:{serviceId}` (sorted set by position), `specialist:{id}:state` (hash), `token:{id}:state` (hash), `lock:queue:{salonId}`.
- Always write MongoDB first, then update Redis. If Redis data is missing, rebuild it from MongoDB.

## Socket.IO and Pub/Sub
- Services publish events to Redis channel `salon:{salonId}:events`. The socket layer subscribes and emits to the room `salon:{salonId}`.
- Customers also join room `token:{tokenId}` for their own updates.
- Event names are listed in `AGENTS.md`.

## API and security
- Return consistent JSON: `{ success, data }` or `{ success: false, message, code }`.
- Validate bodies and params. Sanitize strings (customer name).
- Staff routes: JWT + role middleware. Customer routes: verify `customerSessionId` matches the token.
- Add rate limiting on the public join endpoint.

## Tests
- Cover: eligible specialist selection, no assignment to unavailable specialists, status transition guard, single and multiple missed-turn rotation (Q-102 then Q-103 example from the BRD), "I'm Available" flow, stale job ignored.
