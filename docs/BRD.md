# Business Requirements Document (BRD)

## QueueLess – Smart Queue Management System for Unisex Salons

**Version:** 2.1  
**Project Type:** MERN Stack Web Application  
**Document Status:** Updated Draft

---

## 1. Project Overview

QueueLess is a smart, service-based queue management platform designed for unisex salons.

The platform digitizes the traditional salon waiting process. Customers scan a salon QR code, select their desired service, enter their name, and receive a digital token.

The system automatically assigns customers to eligible specialists based on service capabilities and availability.

Customers can track their queue position, assigned specialist, estimated turn time, and service status. They also receive notifications before their turn.

A special missed-turn rotation system ensures that customers who miss their turn are moved one position backward instead of being sent to the end of the queue. They must confirm their availability before becoming active again.

The system uses Redis, BullMQ, and Redis Pub/Sub for queue operations, background processing, and real-time updates.

## 2. Business Problem

Traditional salon queue management often relies on manual processes.

This creates several problems:

- Customers do not know their waiting position.
- Customers cannot easily identify their assigned specialist.
- Receptionists manually manage customer allocation.
- Specialists have different service capabilities.
- Customers sometimes miss their turns.
- Customers may wait without knowing their estimated turn time.
- Specialists may have uneven workloads.
- Queue changes are not communicated instantly.

These problems can result in longer waiting times, inefficient resource utilization, and a poor customer experience.

## 3. Business Objectives

1. Digitize the salon waiting-line process.
2. Automatically assign customers to eligible specialists.
3. Distribute workloads based on specialist availability.
4. Provide real-time queue updates.
5. Calculate estimated turn times using service durations.
6. Notify customers five minutes before their expected turn.
7. Handle missed turns through a fair position-rotation mechanism.
8. Allow missed customers to confirm availability and rejoin the active queue.
9. Reduce manual work for salon receptionists.

## 4. Target Users

### 4.1 Customer

- Scan the salon QR code.
- View available services.
- Select one service.
- Enter their name and join the queue.
- Receive a digital token.
- View assigned specialist.
- Track queue position and estimated turn time.
- Receive advance notifications.
- Confirm availability after missing a turn.
- Cancel their queue request if they no longer need the service.

### 4.2 Salon Admin / Receptionist

- Manage salon services.
- Set service durations.
- Manage specialists.
- Define specialist service capabilities.
- View all active queues.
- Monitor specialist availability.
- Monitor missed customers.
- View completed and cancelled tokens.
- Monitor queue statistics.

### 4.3 Service Specialist

- View assigned customers.
- View customer service details.
- Call the next customer.
- Start a service.
- Complete a service.
- Mark a customer as missed when the response window expires.

## 5. Business Workflow

### Step 1: Customer Joins the Queue

The customer scans the salon QR code and selects one service.

Example services:

| Service | Expected Duration |
|---|---:|
| Haircut | 30 minutes |
| Beard Styling | 20 minutes |
| Hair Spa | 45 minutes |

The customer enters their name and submits the request.

The system generates a unique token, such as Q-101.

### Step 2: Automatic Specialist Assignment

The system checks which specialists can provide the selected service.

Example:

| Specialist | Haircut | Beard Styling | Hair Spa |
|---|---|---|---|
| Rahul | Yes | Yes | Yes |
| Amit | Yes | Yes | No |
| Priya | No | No | Yes |

The system assigns the customer to an eligible available specialist based on workload and availability.

If no eligible specialist is available, the customer remains in the waiting queue.

### Step 3: Queue Position and Estimated Turn Time

Customers can view:

- Token number.
- Queue position.
- Assigned specialist, when available.
- Selected service.
- Expected service duration.
- Estimated turn time.
- Current token status.

Estimated turn times are calculated using the expected duration of services and specialist availability.

These are estimates and may change if a service takes longer or queue conditions change.

### Step 4: Advance Customer Notification

The system sends a notification five minutes before the customer's estimated turn.

Example:

"Your turn is approaching! Please be ready. Your estimated turn time is 5:00 PM."

When the turn arrives, the specialist calls the customer.

A configurable response window starts after the customer is called.

### Step 5: Service Starts

When the customer arrives:

- The specialist confirms the customer.
- The token status changes to In Progress.
- The missed-turn timer is cancelled.
- The specialist starts the selected service.

### Step 6: Service Completion

After completing the service:

- The specialist marks the token as Completed.
- The specialist becomes available for another eligible service.
- The system identifies the next eligible customer.
- The next customer is called.
- Queue positions and estimated times are recalculated.
- Connected dashboards receive real-time updates.

### Step 7: Missed Customer Rotation

If a customer does not respond within the configured response window, the token is marked as Missed.

Instead of sending the missed customer to the end of the queue, the system moves that customer one position backward.

The next customer moves forward.

Example:

**Original Queue**

| Position | Token |
|---|---|
| 1 | Q-101 |
| 2 | Q-102 |
| 3 | Q-103 |
| 4 | Q-104 |

Q-102 misses the turn.

**Updated Queue**

| Position | Token |
|---|---|
| 1 | Q-101 |
| 2 | Q-103 |
| 3 | Q-102 |
| 4 | Q-104 |

If Q-103 also misses its turn, Q-104 moves forward.

**Updated Queue After Both Miss**

| Position | Token |
|---|---|
| 1 | Q-101 |
| 2 | Q-104 |
| 3 | Q-102 |
| 4 | Q-103 |

The system maintains the relative order of customers who have been moved backward.

### Step 8: Customer Confirms Availability Again

A missed customer must manually confirm that they are still available.

The customer receives a notification:

"Your turn was missed. Are you still available for your service?"

The customer sees an **I'm Available** button.

When the customer clicks it:

- The system confirms the customer's availability.
- The token becomes active again.
- The customer retains the updated position after the missed-turn rotation.
- The system recalculates the estimated turn time.
- The customer becomes eligible for another call.

If the customer does not confirm availability, the token remains inactive and is not called again.

The customer can also cancel the request.

## 6. Functional Requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Generate salon QR code | High |
| FR-02 | Display available services | High |
| FR-03 | Configure service durations | High |
| FR-04 | Generate unique customer tokens | High |
| FR-05 | Maintain specialist service capabilities | High |
| FR-06 | Automatically assign eligible specialists | High |
| FR-07 | Track specialist availability | High |
| FR-08 | Calculate estimated turn times | High |
| FR-09 | Send notification five minutes before expected turn | High |
| FR-10 | Allow specialists to call customers | High |
| FR-11 | Allow specialists to start and complete services | High |
| FR-12 | Handle missed customer turns | High |
| FR-13 | Rotate missed customers one position backward | High |
| FR-14 | Allow missed customers to confirm availability | High |
| FR-15 | Broadcast real-time queue updates | High |
| FR-16 | Display queue statistics | Medium |

## 7. Queue Management Business Rules

1. Every customer receives a unique token.
2. Each queue entry supports only one selected service.
3. A customer can only be assigned to an eligible specialist.
4. Unavailable specialists must not receive new assignments.
5. A specialist should not receive another customer while actively serving one, unless parallel services are supported.
6. Customers are called according to their active queue order and specialist eligibility.
7. A missed customer moves one position backward in the queue.
8. The next customer moves forward.
9. If multiple customers miss their turns, each missed turn causes one-position rotation.
10. A missed customer must manually confirm availability before becoming active again.
11. Reactivated customers retain their updated queue position; they are not automatically sent to the end.
12. Inactive customers must not be called.
13. Customers already In Progress or Completed cannot be moved by queue rotation.
14. Queue positions and estimated turn times must be recalculated after relevant changes.
15. Queue allocation and position changes must be atomic to prevent conflicting updates.

## 8. Token Status Lifecycle

The token can have the following statuses:

| Status | Meaning |
|---|---|
| Waiting | Customer is active and waiting |
| Called | Specialist has called the customer |
| Missed | Customer did not respond within the allowed window |
| In Progress | Service has started |
| Completed | Service is finished |
| Cancelled | Customer has cancelled the request |

**Availability confirmation:**

When a customer in Missed status clicks "I'm Available", the system reactivates the token and changes its status to Waiting.

A token must follow valid status transitions. A Completed or Cancelled token cannot become Waiting again.

## 9. Real-Time and Background Processing

### Redis

Used for:

- Fast access to active queue information.
- Temporary queue state.
- Specialist availability.
- Queue-related operational data.

MongoDB remains the permanent source of truth.

### BullMQ

Used for:

- Five-minute advance notification jobs.
- Missed-turn response deadline jobs.
- Delayed reminders.
- Background queue processing.
- Retry handling for failed jobs.

A delayed job must verify the latest token status in MongoDB before marking a customer as Missed. This prevents an outdated timer from changing a token that has already started service.

### Redis Pub/Sub

Used to broadcast live events:

- Customer joined.
- Specialist assigned.
- Queue position changed.
- Advance notification triggered.
- Customer called.
- Customer missed.
- Customer confirmed availability.
- Service started.
- Service completed.

A real-time connection such as Socket.IO will deliver these events to connected frontend clients. Important business records remain stored in MongoDB.

## 10. Non-Functional Requirements

- Responsive interface for mobile and desktop.
- Secure API endpoints.
- Input validation.
- Consistent error handling.
- Unique token generation.
- Reliable queue state management.
- Prevention of duplicate specialist assignments.
- Accurate queue position updates.
- Reliable background job processing.
- Maintainable and modular architecture.

## 11. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React.js |
| Backend | Node.js |
| API Framework | Express.js |
| Database | MongoDB |
| Queue and Cache | Redis |
| Background Jobs | BullMQ |
| Real-Time Events | Redis Pub/Sub |
| Client Real-Time Connection | Socket.IO |
| Version Control | Git + GitHub |
| AI Development Tool | Code0 |

## 12. MVP Scope

The first version will support:

- One unisex salon.
- Three services.
- Three specialists.
- QR-based customer queue joining.
- One service per customer queue entry.
- Automatic specialist assignment.
- Configurable service durations.
- Estimated turn-time calculation.
- Five-minute advance notifications.
- Specialist dashboard.
- Customer token tracking.
- Missed customer position rotation.
- Manual availability confirmation.
- Real-time queue updates.
- Basic queue statistics.

## 13. Out of Scope

The initial version will not include:

- Online payments.
- Multiple salon branches.
- SMS and email integrations.
- Customer loyalty programs.
- Advanced analytics.
- Native mobile applications.
- Complex appointment booking.
- Multiple services in a single customer queue entry.
- Sequential or parallel multi-service booking for one customer.
- Coordinating multiple specialists for different services requested by the same customer.
- Handling multiple services performed by the same specialist for one customer, including combined service duration, scheduling, and resource allocation.

**Example of excluded functionality:**

If a customer wants both Haircut and Beard Styling:

- The system will not create one combined booking for both services.
- It will not coordinate the two services if the same specialist performs both.
- It will not coordinate separate specialists if one specialist performs Haircut and another performs Beard Styling.

For the MVP, the customer must create a queue entry for only one service at a time.

## 14. Success Criteria

The MVP will be successful when:

1. Customers can join through a salon QR code.
2. Each customer receives a unique token.
3. Each queue entry contains only one service.
4. Customers are assigned only to eligible specialists.
5. Service durations are configurable.
6. Estimated turn times are displayed.
7. Customers receive advance notifications.
8. Specialists can manage service statuses.
9. Missed customers move one position backward.
10. Multiple missed turns rotate the queue correctly.
11. Missed customers can confirm availability and return to the active queue.
12. Connected dashboards receive real-time updates.
13. MongoDB maintains consistent queue records.

## 15. Expected Business Outcome

QueueLess will replace manual salon waiting-line management with a smart digital queue system.

It will help customers understand their waiting time, reduce uncertainty around missed turns, and allow specialists to manage their workload efficiently.

The missed-turn rotation mechanism will maintain fairness by giving customers an opportunity to retain their place in the queue without unfairly pushing them to the very end.

**Project Vision:**

"Making salon visits smarter by eliminating uncertainty from customer waiting and simplifying service allocation."