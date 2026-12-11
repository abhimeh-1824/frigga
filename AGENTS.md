# QueueLess – Agent Instructions

Smart queue management for a unisex salon. Customers scan a QR code, pick ONE service, get a token, and are auto-assigned to an eligible specialist. Full details: `docs/BRD.md`, `docs/ERD.md`, `docs/ARCHITECTURE.md`, `docs/API_SPEC.md`. Read the relevant doc before changing related code.

## Tech stack
- Frontend: React.js (`frontend/`)
- Backend: Node.js + Express.js (`backend/`)
- Database: MongoDB with Mongoose (source of truth)
- Cache/queue state: Redis
- Background jobs: BullMQ
- Live events: Redis Pub/Sub -> Socket.IO -> clients
- Language: JavaScript (ES modules), no TypeScript unless asked

## Folder structure
```
backend/src/
  config/        env, db, redis connections
  <FEACHER> Customer,Salon Admin,Service Specialist ,.....
    models/        Mongoose schemas (one file per entity)
    routes/        Express routers (thin)
    controllers/   request/response handling only
    Query/         mongodb query
    validate/      Request Validation
  services/      business logic (queue, assignment, rotation, ETA)
  jobs/          BullMQ queues, workers, processors
  sockets/       Socket.IO setup and event emitters
  middleware/    auth, validation, error handler
  utils/
frontend/src/
  pages/  components/  hooks/  services/(api, socket)  context/
```

## Core rules (never break)
1. MongoDB is the source of truth. Redis holds only temporary/fast state and can be rebuilt from MongoDB.
2. Each token has exactly ONE service. Never build multi-service bookings.
3. Assign a token only to a specialist who can perform that service (SpecialistService) and is AVAILABLE.
4. A specialist must not get a new customer while serving one.
5. All queue allocation and position changes must be atomic (use a Redis lock or Mongo transaction + token `version` check).
6. Token status changes must follow valid transitions only:
   - WAITING -> CALLED, CANCELLED
   - CALLED -> IN_PROGRESS, MISSED, CANCELLED
   - MISSED -> WAITING (customer clicks "I'm Available"), CANCELLED
   - IN_PROGRESS -> COMPLETED
   - COMPLETED and CANCELLED are final.
7. Every status change writes a TokenStatusHistory record.
8. Missed-turn rotation: a missed token moves ONE position backward (swap with the next active token), not to the end. Customer must confirm "I'm Available" to become WAITING again and keeps the new position. MISSED tokens are never called. IN_PROGRESS/COMPLETED tokens are never moved by rotation.
9. A BullMQ delayed job MUST re-read the token from MongoDB and check its current status before acting (e.g. before marking MISSED). Stale jobs must do nothing.
10. Recalculate queue positions and estimated turn times after every relevant change, then emit a real-time event.
11. Token numbers (e.g. Q-101) come from an atomic `$inc` on TokenCounter, never from count()+1.

## Out of scope (do NOT build)
Online payments, multiple branches, SMS/email, loyalty, advanced analytics, native apps, appointment booking, multi-service bookings.

## Coding conventions
- Keep controllers thin; put logic in `services/`.
- Validate all input (e.g. Zod or express-validator) and use one central error handler with consistent JSON errors: `{ success: false, message, code }`.
- Use async/await, never unhandled promises. Wrap BullMQ processors in try/catch and let BullMQ retry.
- Secrets only from `.env`; never hardcode. Provide `.env.example`.
- Protect staff routes with JWT + role check (ADMIN, SPECIALIST). Customer routes use the token's `customerSessionId`.
- Names: camelCase variables, PascalCase models/components, kebab-case file names for non-components.
- Frontend must be responsive (mobile first, customers use phones).

## Real-time events (Socket.IO rooms per salon)
`token:joined`, `token:assigned`, `queue:updated`, `turn:approaching`, `token:called`, `token:missed`, `token:available`, `service:started`, `service:completed`.

## Working method
- Build in this order: models -> services (queue logic) -> routes/controllers -> BullMQ jobs -> sockets -> frontend.
- Make small changes, run the app/tests after each step, and explain what changed.
- If a requirement is unclear or conflicts with the BRD, ask instead of guessing.
- Write tests for queue assignment, missed-turn rotation, and status transitions.
