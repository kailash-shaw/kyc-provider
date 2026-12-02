Ensure the following tools are installed on your machine:

- **Node.js**: v20.x or v22.x LTS (`node -v`)
- **npm**: v10.x or later (`npm -v`)
- **Docker & Docker Desktop**: Running for PostgreSQL and Redis (`docker --version`, `docker compose version`)
- **Git**: (`git --version`)

---

## 3. Step-by-Step Setup & How to Run

### Step 1: Clone and Enter Repository

```bash
git clone <repository_url>
cd assessment1-backend
```

### Step 2: Configure Environment Variables

Copy the `.env.example` template to `.env`:

- **On macOS / Linux:**
  ```bash
  cp .env.example .env
  ```
- **On Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```

*The default `.env` includes development credentials and starts with mock adapters enabled (`KYC_MODE=mock`, `FIREBLOCKS_MODE=mock`), so you can run and test the complete system locally without external paid third-party vendor credentials.*

### Step 3: Start Infrastructure (PostgreSQL & Redis)

Use Docker Compose to start isolated instances of PostgreSQL 16 and Redis 7:

```bash
docker compose up -d
```

Verify that the containers are healthy:

```bash
docker compose ps
```

You should see:

- `assessment1-postgres` on port `5432` (healthy)
- `assessment1-redis` on port `6379` (healthy)

### Step 4: Install Dependencies

```bash
npm install
```

### Step 5: Seed Multi-Tenant Initial Data

Run the database seed script to populate demo tenants and KYC-approved investors:

```bash
npm run seed
```

This creates:

- **Tenant A:** `11111111-1111-4111-8111-111111111111`
  - **Investor A:** `22222222-2222-4222-8222-222222222222` (`kycStatus: 'approved'`)
- **Tenant B:** `33333333-3333-4333-8333-333333333333`
  - **Investor B:** `44444444-4444-4444-8444-444444444444` (`kycStatus: 'approved'`)

### Step 6: Start the Application

- **Development Mode (with auto-reload):**
  ```bash
  npm run start:dev
  ```
- **Production Build & Execution:**
  ```bash
  npm run build
  npm run start:prod
  ```

---

## 4. API Endpoints & Documentation

Once the server is running:

- **Base API URL:** `http://localhost:3000/api`
- **Interactive Swagger UI:** `http://localhost:3000/docs`
- **System Health Check:** `GET http://localhost:3000/api/health`

---

## 5. Running Automated Tests

The repository includes a comprehensive unit testing suite covering:

1. `kyc-retry.service.spec.ts`: Rate limit 429 exponential backoff, jitter, typed exhausted error, and non-retryable 4xx rejection (using Jest fake timers).
2. `kyc-token-manager.service.spec.ts`: OAuth token lifecycle, buffer-based cache refresh, single-flight request coalescing under concurrency.
3. `kyc-events.processor.spec.ts`: BullMQ worker idempotency and status transition handling.
4. `tenant-isolation.guard.spec.ts`: Rejection of client tenant overrides across body, query, and path parameters with HTTP 403.
5. `transactions.service.spec.ts`: Idempotent transfer creation, KYC check enforcement, and tenant-scoped isolation.
6. `auth.controller.spec.ts`: Dynamic UUID generation for tenantId/investorId and automatic database provisioning.

### Execute All Tests

```bash
npm test
```

### Run Tests with Coverage Report

```bash
npm run test:cov
```

### Type-Check TypeScript Without Emitting

```bash
node node_modules/typescript/bin/tsc --noEmit
```

*Results: **29 tests across 6 test suites — 100% passing. 0 TypeScript compiler errors.***

---

## 6. End-to-End Verification Scenarios (cURL)

### Scenario A: Obtain Development JWT (Dynamic or Custom)

Generate a signed JWT with **dynamically generated** `tenantId` and `investorId` (auto-provisioned with approved KYC in the database):

```bash
curl -X GET "http://localhost:3000/api/dev/token"
```

Or pass specific custom UUIDs:

```bash
curl -X GET "http://localhost:3000/api/dev/token?tenantId=11111111-1111-4111-8111-111111111111&investorId=22222222-2222-4222-8222-222222222222"
```

Response:

```json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "Bearer",
  "tenantId": "c8a14b03-51b7-4b53-9d41-9486c738e4a9",
  "investorId": "e22a46e1-95c8-47d3-92f5-b7781dafe637"
}
```

Save the returned `access_token` into an environment variable:

```bash
TOKEN="<PASTE_ACCESS_TOKEN>"
```

---

### Scenario B: KYC Webhook Delivery & Deduplication

1. Send initial webhook event from KYC provider:

```bash
curl -X POST "http://localhost:3000/api/webhooks/kyc" \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "investor_id": "22222222-2222-4222-8222-222222222222",
    "new_status": "approved",
    "timestamp": "2026-11-04T12:00:00.000Z"
  }'
```

Response: `{"received": true, "duplicate": false}`

2. Resend the exact same payload (simulating duplicate provider delivery):

```bash
curl -X POST "http://localhost:3000/api/webhooks/kyc" \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "investor_id": "22222222-2222-4222-8222-222222222222",
    "new_status": "approved",
    "timestamp": "2026-11-04T12:00:00.000Z"
  }'
```

Response: `{"received": true, "duplicate": true}`
*(Handled cleanly via PostgreSQL unique index without duplicate jobs or errors).*

---

### Scenario C: Fireblocks Asynchronous Transfer (HTTP 202)

Initiate a transfer:

```bash
curl -i -X POST "http://localhost:3000/api/transactions/transfer" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Idempotency-Key: tx-idem-key-001" \
  -H "Content-Type: application/json" \
  -d '{
    "investorId": "22222222-2222-4222-8222-222222222222",
    "asset": "USDC",
    "amount": "5000.00"
  }'
```

Response Header: **`HTTP/1.1 202 Accepted`**
Response Body:

```json
{
  "transactionId": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "status": "PENDING",
  "statusUrl": "/api/transactions/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "message": "Transfer accepted; final settlement status is asynchronous"
}
```

Check status via polling:

```bash
curl -X GET "http://localhost:3000/api/transactions/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d" \
  -H "Authorization: Bearer $TOKEN"
```

---

### Scenario D: Cross-Tenant Attack & IDOR Verification

1. **Tampering with `tenantId` in the request body:**

```bash
curl -i -X POST "http://localhost:3000/api/transactions/transfer" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Idempotency-Key: tx-attack-001" \
  -H "Content-Type: application/json" \
  -d '{
    "tenantId": "33333333-3333-4333-8333-333333333333",
    "investorId": "22222222-2222-4222-8222-222222222222",
    "asset": "USDC",
    "amount": "100.00"
  }'
```

Response: **`HTTP 403 Forbidden`**

```json
{
  "statusCode": 403,
  "message": {
    "code": "CROSS_TENANT_ACCESS_DENIED",
    "message": "You are not authorized to access this resource"
  }
}
```

2. **Cross-tenant resource query (IDOR):**
   A user authenticated with Tenant B's token queries Tenant A's transfer UUID:

```bash
curl -i -X GET "http://localhost:3000/api/transactions/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d" \
  -H "Authorization: Bearer $TENANT_B_TOKEN"
```

Response: **`HTTP 404 Not Found`**
*(Cross-tenant record existence is never disclosed).*

---

## 7. Production Hardening Checklist

For actual mainnet/institutional deployment, the following production extensions are recommended:

1. **Webhook Signatures:** Implement provider-specific RSA/HMAC-SHA256 signature verification headers for KYC callbacks.
2. **Transactional Outbox:** Replace immediate BullMQ dispatch with an atomic transactional outbox pattern to eliminate the crash window between PostgreSQL commit and queue publication.
3. **Fireblocks SDK:** Replace the `FireblocksHttpAdapter` seam with the official `@fireblocks/ts-sdk` and hardware/KMS-backed API signing keys.
4. **Distributed Cron Lock:** Use Redis Redlock for the reconciliation cron service when horizontally scaling backend API replicas.
5. **Database Migrations:** Switch from TypeORM `synchronize: true` to strict migration scripts (`npm run migration:run`).

---
