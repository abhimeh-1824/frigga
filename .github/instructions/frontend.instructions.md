---
applyTo: "frontend/**"
---

# Frontend Instructions (React.js)

General rules are in `AGENTS.md`. These add frontend-specific detail.

## Principles
- Mobile first. Customers open the app on phones after scanning a QR code; staff use tablets or desktops.
- Functional components and hooks only. No class components.
- Keep components small. Put API calls in `services/api.js` and socket logic in `services/socket.js`, never inside JSX files.
- Show loading, empty and error states on every screen.
- Never trust the UI for business rules. The backend decides assignment, position and status.

## Folder structure
```
frontend/src/
  pages/
    customer/   JoinQueue, TokenStatus
    specialist/ SpecialistDashboard
    admin/      AdminDashboard, ManageServices, ManageSpecialists, QueueOverview, Stats
    auth/       Login
  components/   TokenCard, StatusBadge, QueueList, ServiceCard, AvailabilityButton
  hooks/        useSocket, useToken, useQueue
  context/      AuthContext
  services/     api.js, socket.js
```

## Customer screens (no login)
1. Join page (opened from QR, route `/join/:salonId`)
   - Show active services with name and duration.
   - Select exactly ONE service, enter name, submit.
   - On success save `tokenId` and `customerSessionId` in `localStorage` so a refresh keeps the token.
2. Token status page (`/token/:tokenId`)
   - Show token number, service, assigned specialist (or "Assigning..."), queue position, estimated turn time, status.
   - Status badge colors: WAITING, CALLED, MISSED, IN_PROGRESS, COMPLETED, CANCELLED.
   - Show a "Cancel request" button while status is WAITING, CALLED or MISSED.
   - When status is CALLED show a clear "It's your turn" banner with a countdown to `responseDeadlineAt`.
   - When status is MISSED show the message "Your turn was missed. Are you still available for your service?" with an **I'm Available** button. The button calls the availability endpoint; the position is kept.
   - Update live through Socket.IO. Fall back to polling every 15 seconds if the socket disconnects.
   - Show the advance notification as an in-app banner/toast: "Your turn is approaching! Please be ready."

## Specialist dashboard (login required)
- List assigned customers in queue order with name, service, duration and status.
- Actions by status:
  - WAITING (first in line): Call next
  - CALLED: Confirm arrival (Start service) and Mark missed (when the response window expires)
  - IN_PROGRESS: Complete service
- Show current availability and let the specialist toggle it.
- Disable buttons that are not valid for the current status.

## Admin dashboard (login required)
- Manage services (name, duration, active) and specialists, and set which services each specialist can perform (checkbox matrix).
- View all active queues grouped by specialist, missed customers, completed and cancelled tokens.
- Basic statistics: waiting count, average wait, completed today, missed count.
- Show and download the salon QR code.

## Real-time (Socket.IO)
- One `useSocket` hook creates a single connection and joins `salon:{salonId}` (staff) or `token:{tokenId}` (customer).
- Listen to the events in `AGENTS.md` and update state without a full refetch where possible.
- Remove listeners on unmount to avoid duplicates.

## State and data
- Use React Query or SWR for server data if available; otherwise hooks with `useEffect`. Keep global state minimal (auth only).
- Format times in the user's local timezone.

## UI and accessibility
- Use one UI approach consistently (Tailwind CSS or a single component library).
- Touch targets at least 44px, readable text contrast, labels on every input, real `<button>` elements.
- Validate the form (name required, one service selected) before sending, and show backend errors clearly.

## Security
- Store the staff JWT in memory or an httpOnly cookie when possible. Protect routes by role (`ADMIN`, `SPECIALIST`).
- Never put secrets in the frontend. Use `VITE_API_URL` and `VITE_SOCKET_URL` from env.
