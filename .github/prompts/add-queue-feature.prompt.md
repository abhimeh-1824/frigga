---
description: Add or change a queue feature in QueueLess following the project rules
mode: agent
---

# Add queue feature

Feature to build: ${input:feature:Describe the feature, e.g. "cancel token by customer"}

Follow `AGENTS.md`, `docs/ERD.md`, `docs/API_SPEC.md` and `docs/ARCHITECTURE.md`. Do not add anything marked out of scope.

## Steps
1. **Understand**: Read the related docs and existing code. Briefly list what will change (models, services, routes, jobs, sockets, frontend). Ask me if something conflicts with the BRD.
2. **Model**: Update or add Mongoose fields and indexes only if needed. Match `docs/ERD.md`.
3. **Service**: Put the business logic in `backend/src/services/`.
   - Enforce valid status transitions.
   - Make queue and position changes atomic (Redis lock plus token `version` check).
   - Write a TokenStatusHistory record for every status change.
   - Recalculate queue positions and estimated turn times if the queue changes.
4. **API**: Add the route, controller and validation. Use the response format from `docs/API_SPEC.md` and update that file if the endpoint is new or changed.
5. **Background jobs**: If timing is involved, add or update BullMQ jobs with stable job ids. The processor must re-read the token from MongoDB and stop if the status no longer matches.
6. **Real-time**: Publish the needed event to Redis Pub/Sub so Socket.IO can forward it. Use the event names from `AGENTS.md`.
7. **Frontend**: Update the affected customer, specialist or admin screen and its hook or service. Keep it mobile first and show loading and error states.
8. **Tests**: Add tests for the happy path, invalid transitions and edge cases (for example multiple missed turns, no eligible specialist, stale job).

## Output
- Make the changes in small steps and run the tests after each one.
- At the end, summarize which files changed and anything I need to run or configure (env vars, migrations, seed data).
