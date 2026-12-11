# QueueLess – Copilot Instructions

QueueLess is a smart queue management app for a unisex salon (MERN + Redis + BullMQ + Socket.IO).

Follow the rules in `AGENTS.md` at the repository root. They are the single source of truth for architecture, queue rules, status transitions and coding conventions. For details read:
- `docs/BRD.md` – business requirements
- `docs/ERD.md` – data model
- `docs/ARCHITECTURE.md` – layers and real-time flow
- `docs/API_SPEC.md` – endpoints

## Always remember
- MongoDB is the source of truth; Redis is temporary state only.
- One service per token. Assign only to eligible, available specialists.
- Missed customer moves ONE position backward and must confirm "I'm Available".
- BullMQ jobs must re-check the latest token status in MongoDB before acting.
- Queue changes must be atomic. Every status change is logged in TokenStatusHistory.
- Do not add out-of-scope features (payments, multi-branch, SMS/email, multi-service bookings).

## Style
- JavaScript (ES modules), async/await, thin controllers, logic in `services/`.
- Validate all input, use the central error handler, never hardcode secrets.
- Make small changes, explain them, and ask when a requirement is unclear.
