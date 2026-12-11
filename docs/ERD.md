# QueueLess – Entity Relationship Document (ERD)

Based on BRD v2.1 · MERN stack · MongoDB (source of truth) · Redis (cache/queue state)

## 1. Purpose

This document defines the data model for the QueueLess MVP: entities, attributes, relationships, constraints, indexes, and how each entity supports the BRD workflow (join, assign, call, miss-rotation, reconfirm, complete). The visual diagram is provided separately in the chat.

## 2. Entity Summary

| # | Entity | Purpose |
| --- | --- | --- |
| 1 | Salon | Salon profile and queue configuration (QR, response window, notify lead time) |
| 2 | User | Staff login accounts (Admin/Receptionist, Specialist) |
| 3 | Service | Service catalogue with configurable duration |
| 4 | Specialist | Staff member who performs services |
| 5 | SpecialistService | Junction: which specialist can perform which service (capability matrix) |
| 6 | Token | One queue entry per customer, one service per token |
| 7 | TokenStatusHistory | Audit trail of every status transition |
| 8 | Notification | Advance (5-min) and missed-turn notifications, linked to BullMQ jobs |
| 9 | TokenCounter | Per-salon, per-day sequence for unique token numbers (Q-101, Q-102…) |

Customers do not register. A customer is identified by the Token (and a client session id), which matches the BRD flow of QR scan, service choice, name entry.

## 3. Entity Definitions

### 3.1 Salon

| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| \_id | ObjectId | PK |  |
| name | String | required |  |
| address | String | optional |  |
| qrCodeUrl | String | required | Join URL encoded in the QR |
| responseWindowSec | Number | default 120 | Time to respond after being called (BRD: configurable) |
| notifyBeforeMin | Number | default 5 | Advance notification lead time |
| openTime / closeTime | String | optional |  |
| createdAt / updatedAt | Date | auto |  |

### 3.2 User

| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| \_id | ObjectId | PK |  |
| salonId | ObjectId | FK → Salon |  |
| name | String | required |  |
| email | String | unique, required |  |
| passwordHash | String | required | bcrypt |
| role | Enum | ADMIN, SPECIALIST | Receptionist treated as ADMIN in MVP |
| isActive | Boolean | default true |  |
| createdAt / updatedAt | Date | auto |  |

### 3.3 Service

| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| \_id | ObjectId | PK |  |
| salonId | ObjectId | FK → Salon |  |
| name | String | required | Haircut, Beard Styling, Hair Spa |
| durationMin | Number | required, > 0 | Drives estimated turn time |
| price | Number | optional | Display only; payments out of scope |
| isActive | Boolean | default true |  |
| createdAt / updatedAt | Date | auto |  |

Unique index: (salonId, name).

### 3.4 Specialist

| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| \_id | ObjectId | PK |  |
| salonId | ObjectId | FK → Salon |  |
| userId | ObjectId | FK → User, unique | Login account |
| name | String | required | Rahul, Amit, Priya |
| availability | Enum | AVAILABLE, BUSY, UNAVAILABLE | Unavailable specialists get no assignments (rule 4) |
| currentTokenId | ObjectId | FK → Token, nullable | Token being called/served (rule 5) |
| isActive | Boolean | default true |  |
| createdAt / updatedAt | Date | auto |  |

### 3.5 SpecialistService (junction)

| Field | Type | Constraints |
| --- | --- | --- |
| \_id | ObjectId | PK |
| specialistId | ObjectId | FK → Specialist |
| serviceId | ObjectId | FK → Service |

Unique compound index: (specialistId, serviceId). Resolves the many-to-many between Specialist and Service (the capability table in BRD Step 2).

### 3.6 Token

| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| \_id | ObjectId | PK |  |
| salonId | ObjectId | FK → Salon |  |
| tokenNumber | String | unique per salon/day | e.g. Q-101 |
| customerName | String | required |  |
| customerSessionId | String | required | Anonymous session to authorise cancel/I'm Available |
| serviceId | ObjectId | FK → Service | Exactly one service (rule 2) |
| specialistId | ObjectId | FK → Specialist, nullable | Null while unassigned/waiting |
| status | Enum | WAITING, CALLED, MISSED, IN\_PROGRESS, COMPLETED, CANCELLED | BRD section 8 |
| queuePosition | Number | nullable | Active position; null when terminal |
| expectedDurationMin | Number | snapshot | Copied from Service at join time |
| estimatedTurnAt | Date | nullable | Recalculated on queue changes |
| missedCount | Number | default 0 | Times this token was rotated back |
| joinedAt | Date | required |  |
| calledAt | Date | nullable |  |
| responseDeadlineAt | Date | nullable | calledAt + responseWindowSec |
| missedAt | Date | nullable |  |
| availabilityConfirmedAt | Date | nullable | Set when I'm Available is pressed |
| startedAt / completedAt / cancelledAt | Date | nullable |  |
| version | Number | optimistic lock | Supports atomic position changes (rule 15) |
| createdAt / updatedAt | Date | auto |  |

### 3.7 TokenStatusHistory

| Field | Type | Notes |
| --- | --- | --- |
| \_id | ObjectId | PK |
| tokenId | ObjectId | FK → Token |
| fromStatus | Enum | nullable for first entry |
| toStatus | Enum | required |
| changedByType | Enum | CUSTOMER, SPECIALIST, ADMIN, SYSTEM |
| changedByUserId | ObjectId | FK → User, nullable (null for customer/system) |
| positionBefore / positionAfter | Number | Captures missed-turn rotation |
| reason | String | e.g. RESPONSE\_TIMEOUT, AVAILABILITY\_CONFIRMED |
| createdAt | Date |  |

Enforces valid transitions and provides the audit for admin views of completed, cancelled and missed tokens.

### 3.8 Notification

| Field | Type | Notes |
| --- | --- | --- |
| \_id | ObjectId | PK |
| tokenId | ObjectId | FK → Token |
| type | Enum | ADVANCE\_TURN, CALLED, MISSED\_CONFIRM, TURN\_STARTED |
| message | String |  |
| scheduledFor | Date | When BullMQ should fire |
| sentAt | Date | nullable |
| status | Enum | SCHEDULED, SENT, CANCELLED, FAILED |
| bullJobId | String | For cancel/reschedule when estimates change |
| attempts | Number | Retry count |
| createdAt | Date |  |

### 3.9 TokenCounter

| Field | Type | Notes |
| --- | --- | --- |
| \_id | ObjectId | PK |
| salonId | ObjectId | FK → Salon |
| date | String | YYYY-MM-DD |
| lastSeq | Number | Incremented atomically with $inc to guarantee unique tokens |

Unique compound index: (salonId, date).

## 4. Relationships

| Relationship | Cardinality | Description |
| --- | --- | --- |
| Salon – Service | 1 : N | A salon offers many services |
| Salon – Specialist | 1 : N | A salon employs many specialists |
| Salon – User | 1 : N | A salon has staff accounts |
| Salon – Token | 1 : N | Tokens are issued per salon |
| Salon – TokenCounter | 1 : N | One counter row per day |
| User – Specialist | 1 : 0..1 | A specialist login maps to one specialist profile |
| Specialist – Service | M : N | Via SpecialistService |
| Service – Token | 1 : N | Each token requests exactly one service |
| Specialist – Token | 1 : N (optional) | A token is assigned to at most one specialist; a specialist serves many tokens over time |
| Token – TokenStatusHistory | 1 : N | Every transition is logged |
| Token – Notification | 1 : N | Advance and missed notifications |
| User – TokenStatusHistory | 1 : N (optional) | Staff who made the change |

## 5. Indexes

| Collection | Index | Purpose |
| --- | --- | --- |
| Token | (salonId, status, queuePosition) | Fetch ordered active queue |
| Token | (salonId, specialistId, status) | Specialist dashboard |
| Token | (salonId, tokenNumber) unique | Token uniqueness |
| Token | (customerSessionId, status) | Customer tracking page |
| SpecialistService | (specialistId, serviceId) unique | Capability lookup |
| Notification | (status, scheduledFor) | Job recovery |
| TokenStatusHistory | (tokenId, createdAt) | Timeline view |
| TokenCounter | (salonId, date) unique | Atomic sequence |

## 6. Status Transition Rules

| From | Allowed To |
| --- | --- |
| WAITING | CALLED, CANCELLED |
| CALLED | IN\_PROGRESS, MISSED, CANCELLED |
| MISSED | WAITING (I'm Available), CANCELLED |
| IN\_PROGRESS | COMPLETED |
| COMPLETED | none |
| CANCELLED | none |

## 7. Missed-Turn Rotation (Data View)

When a token moves WAITING/CALLED to MISSED, in one atomic operation: (1) swap queuePosition with the next active token for that specialist/service queue (n and n+1), (2) increment missedCount, (3) set missedAt, (4) write a TokenStatusHistory row with positionBefore/positionAfter, (5) schedule a MISSED\_CONFIRM notification.

On I'm Available: status returns to WAITING, availabilityConfirmedAt is set, queuePosition is kept (not moved to the end), and estimatedTurnAt is recalculated. Tokens in IN\_PROGRESS or COMPLETED are never touched by rotation (rule 13). MISSED tokens are skipped when calling the next customer (rule 12).

## 8. Redis Data Structures (non-persistent)

| Key | Type | Content |
| --- | --- | --- |
| queue:{salonId}:{serviceId} | Sorted set | tokenId scored by queuePosition |
| specialist:{specialistId}:state | Hash | availability, currentTokenId |
| token:{tokenId}:state | Hash | status, position, estimatedTurnAt |
| lock:queue:{salonId} | String (lock) | Guards atomic allocation and rotation |
| BullMQ queues | Jobs | advance-notify, missed-deadline, retry |
| Pub/Sub channel salon:{salonId}:events | Pub/Sub | Live events forwarded via Socket.IO |

MongoDB is authoritative. A BullMQ missed-deadline job must re-read the Token status from MongoDB before marking MISSED.

## 9. Requirement Traceability

| BRD Requirement | Supporting Entities |
| --- | --- |
| FR-01 QR code | Salon.qrCodeUrl |
| FR-02, FR-03 Services and durations | Service |
| FR-04 Unique tokens | Token, TokenCounter |
| FR-05 Specialist capabilities | SpecialistService |
| FR-06, FR-07 Assignment and availability | Specialist, Token.specialistId |
| FR-08 Estimated time | Token.estimatedTurnAt, Service.durationMin |
| FR-09 Five-minute notification | Notification, Salon.notifyBeforeMin |
| FR-10, FR-11 Call/start/complete | Token status and timestamps |
| FR-12, FR-13 Missed and rotation | Token.missedCount, queuePosition, TokenStatusHistory |
| FR-14 Confirm availability | Token.availabilityConfirmedAt |
| FR-15 Real-time updates | Redis Pub/Sub |
| FR-16 Statistics | Aggregations over Token and TokenStatusHistory |

## 10. Assumptions

1. One salon in MVP, but salonId is kept on all collections for future branches.
2. Customers are anonymous; ownership is proven by customerSessionId.
3. Parallel services per specialist are not supported (one currentTokenId).
4. Statistics are computed on demand; no separate analytics collection in MVP.
