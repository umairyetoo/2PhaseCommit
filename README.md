# Distributed Two-Phase Commit in NestJS (RabbitMQ)

## What Is Two-Phase Commit? (Plain English)
Imagine a wedding coordinator managing a bride and groom at the altar. Instead of forcing them to instantly say "I do," the coordinator first asks both parties, "Are you ready?" Only if *both* answer "Yes!" simultaneously does the coordinator finalize the ceremony and declare them married; if either person hesitates or says "No," the entire wedding is immediately called off for both. 

In distributed systems and microservices, the **Two-Phase Commit (2PC)** protocol works exactly the same way. When a user action spans multiple physically separated databases, you must ensure that all databases update together (atomically) or fail together. The central **coordinator** asks every **participant** to execute the **prepare** phase (locking resources to guarantee success). If everyone reports readiness, the coordinator broadcasts the **commit** phase to finalize the data. If any participant encounters an error, the coordinator broadcasts a **rollback**, reverting all databases to their original state and preventing corrupted, partial data.

---

## Project Architecture
This project is deployed across four distinct network boundaries using native RabbitMQ microservices:
- **TransactionCoordinator (API Gateway)**: Manages the global transaction state and broadcasts prepare/commit/rollback messaging over RabbitMQ.
- **OrderService**: Manages the local `order_service.db`; acts as a 2PC participant handling exact order persistence.
- **PaymentService**: Manages the local `payment_service.db`; acts as a 2PC participant securing the financial balance.
- **UserService**: A standard microservice managing `user_service.db` purely to hold referenceable customer data.

```text
       [ HTTP Client ]
             │
             ▼
  ┌──────────────────────┐
  │ TransactionCoordinator│
  │    (API Gateway)     │
  └──────────┬───────────┘
             │ (RabbitMQ RPC)
             ▼
  ┌──────────────────────┐
  │   Message Broker     │
  └────┬────────────┬────┘
       │            │
       ▼            ▼
┌──────────────┐ ┌──────────────┐
│ OrderService │ │PaymentService│
│ Participant  │ │ Participant  │
└──────────────┘ └──────────────┘
```

---

## How Two-Phase Commit Is Implemented Here (Step by Step)

**Happy Path (Full Commit):**
1. Client calls `POST /orders/place` (See: `coordinator.controller.ts`).
2. Coordinator generates a unique global `transactionId` (UUID) (See: `transaction-coordinator.service.ts` → `executeTransaction()`).
3. **Phase 1** — Coordinator calls `OrderService` `prepare()` via RabbitMQ RPC.
   → `OrderService` inserts order with `status = PENDING`.
   → Returns `READY`.
4. **Phase 1** — Coordinator calls `PaymentService` `prepare()` via RabbitMQ RPC.
   → `PaymentService` inserts payment block with `status = PENDING`.
   → Returns `READY`.
5. Both services returned `READY` → **Phase 1** passed!
6. **Phase 2** — Coordinator broadcasts `commit()` to `OrderService`.
   → `OrderService` updates database status to **COMMITTED**.
7. **Phase 2** — Coordinator broadcasts `commit()` to `PaymentService`.
   → `PaymentService` updates database status to **COMMITTED**.
8. Transaction complete. Successfully committed response is aggregated and returned to the HTTP client.

**Failure Path (Rollback):**
1. Client calls `POST /orders/place` with `simulateFailure: "payment"`.
2. Coordinator generates a unique `transactionId`.
3. **Phase 1** — Coordinator maps `prepare()` to `OrderService`.
   → `OrderService` inserts pending order, returns `READY`.
4. **Phase 1** — Coordinator maps `prepare()` to `PaymentService`.
   → `PaymentService` intentionally fails local validation and returns `ABORT`.
5. Coordinator detects the `ABORT` vote! → triggers a global rollback protocol.
6. **Phase 2** — Coordinator broadcasts `rollback()` to `OrderService`.
   → `OrderService` updates pending database entry to **ROLLED_BACK**.
7. **Phase 2** — Coordinator broadcasts `rollback()` to `PaymentService`.
   → `PaymentService` updates tracking entry to **ROLLED_BACK**.
8. Transaction failed cleanly. Rolled-back response is returned to the client safely preventing isolated ghost orders.

### A Note on Strict Database Locking (Implicit vs Explicit)
In this repository, we purposefully enact **Strict Physical Locking** natively at the database level using `TypeORM QueryRunners`. 
During Phase 1 (Prepare), the code executes `queryRunner.startTransaction()` and issues an SQL `INSERT` command but intentionally *suspends the active connection* inside an in-memory cache without finishing it. This forces modern relational databases to automatically attach an **Implicit Exclusive Lock** to that new uncommitted row. It remains physically suspended and completely invisible to all other incoming database queries (ACID Isolation) until Phase 2 finally arrives and successfully executes `queryRunner.commitTransaction()`.

---

## 🗄️ Database State After Each Scenario

| Scenario          | Order Status    | Payment Status  | Transaction Result |
|-------------------|-----------------|-----------------|--------------------|
| Happy Path        | **COMMITTED**   | **COMMITTED**   | SUCCESS            |
| Payment Aborts    | **ROLLED_BACK** | **ROLLED_BACK** | FAILED             |
| Order Aborts      | **ROLLED_BACK** | **ROLLED_BACK** | FAILED             |

---

## Getting Started

#### Prerequisites
- Node.js >= 18
- npm
- Docker (Required for RabbitMQ container)

#### Installation & Run
```bash
# 1. Install workspace dependencies
npm install

# 2. Boot the RabbitMQ Container cluster
docker-compose up -d

# 3. Launch the API Gateway and 3 independent Microservices in parallel
npm run start:all
```

#### Environment
Because this is a true microservices architecture pattern, the system runs a database-per-service setup. Three physically isolated SQLite files get dynamically generated upon first boot: `user_service.db`, `order_service.db`, and `payment_service.db`.

---

## API Reference (Swagger)

A fully interactive Swagger UI is available at: [http://localhost:3001/api](http://localhost:3001/api)

### 1. `POST /users`
Create an account reference for the simulated transaction.
- **Request Body**: `{"name": "string", "email": "string"}` (User identifier data)
- **Response Shape**: `{"id": "uuid", "name": "string" ... }` (Returns generated UUID)

### 2. `GET /users/:id`
Retrieves a successfully generated user.

### 3. `POST /orders/place`
Initiates a distributed Phase 1 and Phase 2 global transaction across the mesh.

#### The `simulateFailure` Field
This field explicitly exists strictly for debug purposes to test partial execution failure rates in distributed networks. 
- It accepts: `"payment"`, `"order"`, or omit entirely.
- Injecting `"payment"` deliberately forces the PaymentService to cast a fatal `ABORT` vote during **Phase 1**, immediately cascading a network-wide **Phase 2** rollback command to ensure the `OrderService` does not strand its database.

**Happy Path (cURL):**
```bash
curl -X POST http://localhost:3001/orders/place \
  -H 'Content-Type: application/json' \
  -d '{
    "userId": "REPLACE_WITH_UUID",
    "amount": 250
  }'
```

**Failure Path (Payment Rollback):**
```bash
curl -X POST http://localhost:3001/orders/place \
  -H 'Content-Type: application/json' \
  -d '{
    "userId": "REPLACE_WITH_UUID",
    "amount": 250,
    "simulateFailure": "payment"
  }'
```

---

## 🧪 Testing the 2PC Flow (Manual Test Guide)

**Step 1: Create a user**
```bash
curl -X POST http://localhost:3001/users \
  -H 'Content-Type: application/json' \
  -d '{"name": "Umair", "email": "umair@faang.com"}'
```
→ Look closely at the response JSON and copy the `"id"` string!

**Step 2: Place an order (happy path)**
```bash
# Substitute your copied ID
curl -X POST http://localhost:3001/orders/place \
  -H 'Content-Type: application/json' \
  -d '{
    "userId": "COPY_ID_HERE",
    "amount": 100
  }'
```
→ Expected response showing `phase1` fully `READY`, leading directly into a `phase2` `COMMITTED` resolution block containing explicit order and payment database nodes.

**Step 3: Place an order (simulate payment failure)**
```bash
# Substitute your copied ID
curl -X POST http://localhost:3001/orders/place \
  -H 'Content-Type: application/json' \
  -d '{
    "userId": "COPY_ID_HERE",
    "amount": 100,
    "simulateFailure": "payment"
  }'
```
→ Expected response displaying `phase1.paymentService: "ABORT"`, immediately triggering `phase2: "ROLLED_BACK"`.

**Step 4: Check the local databases to confirm consistency!**
Because we are utilizing a Database-per-Service architecture, there are three distinct physical database files immediately generated in your project root: `user_service.db`, `order_service.db`, and `payment_service.db`.

To peek inside them and verify the finalized `COMMITTED` or `ROLLED_BACK` database rows, you can use:
- **VS Code Extention (Fastest)**: Install the "SQLite Viewer" (by Florian Klampfer). Just click directly on `payment_service.db` in your file explorer to see the table GUI natively!
- **Terminal (SQLite3 CLI)**: Run `sqlite3 payment_service.db`, then execute `SELECT * FROM payment;`. Type `.quit` to exit.
- **GUI Application**: Download [DB Browser for SQLite](https://sqlitebrowser.org/), click "Open Database", and visually browse the raw tables.

If you search for the broken `transactionId`, you will firmly see that *BOTH* database silos state `ROLLED_BACK`. There are absolutely zero "strangers" caught locked in a `COMMITTED` state, proving the atomicity is flawlessly intact.

---

## Limitations & Real-World Notes

- **In-Memory Coordinator**: The orchestrator in this demo uses memory mapping. In an actual production mesh, the coordinator's state *must* survive crashes utilizing a persistent **Transaction Log / Write-Ahead Log (WAL)** so it can resume mid-air commits upon rebooting. 
- **Timeouts**: There is currently no active retry pooling or timeout ejection. If a message broker queue hangs indefinitely, the overall transaction suspends instead of timing out. 
- **Production Alternatives**: Two-Phase Commit is historically infamous for inducing severe locking latency across synchronous networks. Large distributed clusters (like FAANG infrastructure) generally gravitate toward asynchronous **Saga Patterns** (choreography/orchestration with compensating transactions) rather than stringent blocking lock steps.

---

## The Problem with Two-Phase Commit (and the Solution)

While the **Two-Phase Commit (2PC)** guarantees absolute data consistency, it suffers from two fatal architectural flaws: 

1. **Synchronous Blocking**: Because Phase 2 cannot proceed until *every single participant* successfully locks their local database and casts a vote in Phase 1, the entire transaction is only as fast as the absolute slowest microservice in the network. 
2. **Single Point of Failure (The Coordinator Crash)**: If the Coordinator itself crashes *after* Phase 1 but *before* broadcasting the Phase 2 decision, all participants are left "in doubt" holding hard database locks forever. They cannot safely commit nor roll back because they are waiting indefinitely for a Coordinator decision that will never arrive. 

These hard deadlocks make 2PC extremely brittle and unscalable for high-availability cloud environments.

### The Solution: The Saga Pattern
Modern distributed architectures (like Amazon or Netflix) solve this by abandoning 2PC entirely in favor of the **Saga Pattern**. 

Instead of freezing databases and waiting for a synchronized global lock, a Saga breaks the distributed transaction down into a sequence of smaller, independent local transactions that execute instantly. If a downstream microservice fails in the middle of a flow, the orchestrator triggers asynchronous **Compensating Transactions** (e.g., firing a RabbitMQ event to automatically issue a refund) to logically undo the previous steps rather than triggering a rigid database rollback. This guarantees high-availability, zero deadlocking, and massive scalability at the cost of "Eventual Consistency."
