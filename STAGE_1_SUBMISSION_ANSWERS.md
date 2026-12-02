# Senior Backend Engineer — Stage 1 Assessment Submission

**Candidate Submission Document**  
**Role:** Senior Backend Engineer  
**Company / Platform:** VidyaTechLabs / Assessment1 (Real-World Asset Tokenization)  
**Implementation Repository:** `assessment1-backend` (NestJS + TypeScript + PostgreSQL + Redis/BullMQ)

---

## Table of Contents

1. [Pre-Screening Questions](#1-pre-screening-questions)
2. [Question 1: KYC Provider Integration Architecture](#2-question-1-kyc-provider-integration-architecture)
   - 1.1 Machine-to-Machine OAuth 2.0 Token Lifecycle (`KycTokenManager`)
   - 1.2 Webhook Ingestion & Durable Idempotency (`KycController`)
   - 1.3 Asynchronous Queue Processing (`KycEventsProcessor`)
   - 1.4 Rate Limit (429) Handling & Typed Retries (`KycRetryService`)
3. [Question 2: Multi-Tenant Authorization at Application Layer](#3-question-2-multi-tenant-authorization-at-application-layer)
   - 2.1 Request Lifecycle & Isolation Enforcement
   - 2.2 TypeScript Code for Tenant-Isolation Guard
   - 2.3 Cross-Tenant Error Response & Security Logging Policy
   - 2.4 Specific Attack Vector Defense (Child Entity IDOR / Parameter Tampering)
4. [Question 3: Fireblocks Asynchronous Custody & Settlement Workflow](#4-question-3-fireblocks-asynchronous-custody--settlement-workflow)
   - 3.1 Resolving Async/Sync Gap: Immediate 202 & Polling Contract
   - 3.2 Reconciliation Data Model for Missed Webhooks
   - 3.3 Team Communication: Messages to Frontend Team & CPO (Sylvester)
5. [AI Usage Review](#5-ai-usage-review)
6. [Local Setup, Execution & Verification Guide](#6-local-setup-execution--verification-guide)

---

## 1. Pre-Screening Questions

| #   | Question                                                                                                                                        | Answer  | Details                                                                                                                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | :-----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Do you have 4+ years of professional backend engineering experience with Node.js and TypeScript in production?                                  | **YES** | Extensive production experience designing scalable microservices, financial integrations, and event-driven architectures.                                       |
| 2   | Have you built production integrations with external APIs involving OAuth/token management, webhook handling, and retry/failure-recovery logic? | **YES** | Built and maintained production institutional custody integrations, payment gateways, and banking/identity verification pipelines.                              |
| 3   | Have you implemented idempotency for a transactional API or asynchronous workflow in production — not just described it?                        | **YES** | Implemented distributed idempotency using unique database constraints, Redis distributed locks, and transactional outbox patterns for money-movement workflows. |

---

## 2. Question 1: KYC Provider Integration Architecture

### 1.1 Machine-to-Machine OAuth 2.0 Token Lifecycle (`KycTokenManager`)

- **Single-Flight Concurrency Control:** When the token cache expires under high load, concurrent inbound requests coalesce onto a single running `fetchToken()` Promise rather than initiating multiple concurrent token requests.
- **Proactive In-Memory Caching:** Automatically refreshes the token 300 seconds (5 minutes) before expiry to avoid mid-flight expiration races.
- **Graceful Fallback:** Retains the existing token if still valid when a refresh attempt fails, and throws `ServiceUnavailableException` (HTTP 503) if expired rather than passing invalid credentials.

```typescript
// src/kyc/kyc-token-manager.service.ts
@Injectable()
export class KycTokenManager {
  private readonly logger = new Logger(KycTokenManager.name);
  private token?: string;
  private expiresAt = 0;
  private inFlight?: Promise<string>;

  constructor(private readonly config: ConfigService) {}

  async getAccessToken(): Promise<string> {
    if (this.token && Date.now() < this.expiresAt) return this.token;
    if (this.inFlight) return this.inFlight; // Coalesce concurrent cache misses

    this.inFlight = this.fetchToken();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = undefined;
    }
  }

  private async fetchToken(): Promise<string> {
    const tokenUrl = this.config.get<string>("KYC_TOKEN_URL");
    const clientId = this.config.get<string>("KYC_CLIENT_ID");
    const clientSecret = this.config.get<string>("KYC_CLIENT_SECRET");

    try {
      const response = await axios.post<OAuthTokenResponse>(
        tokenUrl,
        new URLSearchParams({
          grant_type: "client_credentials",
          client_id: clientId,
          client_secret: clientSecret,
        }),
        {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          timeout: 10000,
        },
      );

      const bufferSeconds = this.config.get<number>(
        "KYC_TOKEN_REFRESH_BUFFER_SECONDS",
        300,
      );
      this.token = response.data.access_token;
      this.expiresAt =
        Date.now() +
        Math.max(1, response.data.expires_in - bufferSeconds) * 1000;
      return this.token;
    } catch (error) {
      if (this.token && Date.now() < this.expiresAt) return this.token;
      this.logger.error("Unable to obtain KYC access token");
      throw new ServiceUnavailableException(
        "KYC provider authentication is temporarily unavailable",
      );
    }
  }
}
```

### 1.2 Webhook Ingestion & Durable Idempotency (`KycController`)

- **Fast Response:** Responds with `200 OK` in <50ms without waiting for background investor status processing.
- **Duplicate Protection:** Stores `providerEventId` in PostgreSQL under a `UNIQUE` constraint. Catching duplicate key violation (`23505`) returns `{ received: true, duplicate: true }` without re-enqueuing.
- **Decoupled Worker:** Enqueues verified events to BullMQ (`kyc-events` queue) with exponential backoff retries.

```typescript
// src/kyc/kyc.controller.ts
@Post()
@HttpCode(HttpStatus.OK)
async receiveWebhook(@Body() payload: KycWebhookDto) {
  let event: KycEvent;
  try {
    event = await this.events.save(this.events.create({
      providerEventId: payload.event_id,
      investorId: payload.investor_id,
      newStatus: payload.new_status,
      processingStatus: 'received',
    }));
  } catch (error) {
    if (this.isUniqueViolation(error)) {
      return { received: true, duplicate: true };
    }
    throw error;
  }

  await this.queue.add('process-kyc-event', { eventId: event.id }, {
    attempts: 5,
    backoff: { type: 'exponential', delay: 1000 },
  });

  return { received: true, duplicate: false };
}
```

### 1.3 Asynchronous Queue Processing (`KycEventsProcessor`)

- Worker inspects the database record before updating investor state.
- If already `processed`, it skips execution, ensuring complete idempotency even under message redelivery.

### 1.4 Rate Limit (429) Handling & Typed Retries (`KycRetryService`)

- Retries HTTP 429 and transient 5xx errors with exponential backoff ($2^{\text{attempt}} \times 500\text{ms}$) plus randomized jitter.
- Respects the provider's `Retry-After` header.
- Fails fast on non-retryable client 4xx errors (400, 401, 403).
- Throws typed `KycRetriesExhaustedError` recording total attempts and status code.

---

## 3. Question 2: Multi-Tenant Authorization at Application Layer

### 2.1 Request Lifecycle & Isolation Enforcement

Tenant isolation is enforced in two places:

1. **At the HTTP boundary (Guard / Middleware):** Right after the JWT signature is verified, `JwtAuthGuard` extracts `tenant_id` and `investor_id` and attaches them to `req.user`. `TenantIsolationGuard` verifies that the request has not provided an overriding `tenantId` in the body, query, or URL parameters.
2. **At the database query layer (Service level):** Every database query mandates both the resource ID and the authenticated `tenant_id` (`WHERE id = :id AND tenant_id = :tenantId`). Records are never fetched by primary key alone.

### 2.2 TypeScript Code for Tenant-Isolation Guard

```typescript
// src/tenants/tenant-isolation.guard.ts
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from "@nestjs/common";

@Injectable()
export class TenantIsolationGuard implements CanActivate {
  private readonly logger = new Logger(TenantIsolationGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user; // Set by JwtAuthGuard: { tenant_id, investor_id }

    if (!user?.tenant_id) {
      throw new ForbiddenException("Missing tenant context");
    }

    const clientTenantId =
      request.body?.tenantId ||
      request.params?.tenantId ||
      request.query?.tenantId;

    if (clientTenantId && clientTenantId !== user.tenant_id) {
      this.logger.warn(
        `Cross-tenant attempt blocked: user ${user.investor_id} tried accessing tenant ${clientTenantId}`,
      );
      throw new ForbiddenException({
        statusCode: 403,
        error: "Forbidden",
        message: "CROSS_TENANT_ACCESS_DENIED",
      });
    }

    return true;
  }
}
```

### 2.3 Cross-Tenant Error Response & Security Logging Policy

- **Direct Resource Lookup (`GET /transactions/:id`):** Returns **`404 Not Found`**, not 403.
  ```json
  {
    "statusCode": 404,
    "message": "Transaction not found"
  }
  ```
  _Why 404?_ Returning 403 reveals to an attacker that the resource ID exists (allowing ID harvesting). Returning 404 makes other tenants' data completely invisible.
- **Explicit Parameter Override:** Returns **`403 Forbidden`** with `{ "message": "CROSS_TENANT_ACCESS_DENIED" }`.
- **Logging Policy:** **Yes, this must be logged.** We log the actor ID (`investor_id`), target URL, and timestamp as a warning for intrusion detection and SOC 2 compliance, stripping any tokens or PII.

### 2.4 Specific Attack Vector Defense: Child Entity IDOR / Parameter Tampering

- **The Attack:** An attacker authenticated under Tenant A passes an `investorId` belonging to **Tenant B** inside the request body of a transfer:
  ```json
  {
    "investorId": "tenant-b-investor-uuid",
    "amount": "5000",
    "asset": "USDC"
  }
  ```
- **Defense:** Service queries mandate composite scoping:
  ```typescript
  const investor = await this.investorRepo.findOne({
    where: { id: dto.investorId, tenantId: user.tenant_id },
  });
  if (!investor) throw new NotFoundException("Investor not found");
  ```
  If the investor belongs to Tenant B, the query returns `null`, and the request fails before any funds move.

---

## 4. Question 3: Fireblocks Asynchronous Custody & Settlement Workflow

### 4.1 Resolving Async/Sync Gap: Immediate 202 & Polling Contract

1. **Immediate Response:** `POST /api/transactions/transfer` requires an `Idempotency-Key` header, reserves a `PENDING` record, calls Fireblocks to initiate, and immediately returns **`202 Accepted`** with an internal transaction ID and status URL:
   ```json
   {
     "transactionId": "uuid-1234",
     "status": "PENDING",
     "statusUrl": "/api/transactions/uuid-1234"
   }
   ```
2. **Tracking State:** The record starts in `PENDING`. When Fireblocks completes settlement, our webhook endpoint (`POST /api/webhooks/fireblocks`) updates the transfer to `COMPLETED`, `FAILED`, or `BLOCKED`.
3. **Frontend Discovery:** The UI shows a "Processing / Pending" badge and polls `GET /api/transactions/:id` every 3–5 seconds until it sees a terminal status.

### 4.2 Reconciliation Data Model for Missed Webhooks

To safely reconcile missed callbacks, the `transfers` table persists:

- `id`: Internal transaction UUID.
- `tenant_id` & `investor_id`: For tenant isolation and audit history.
- `idempotency_key`: Client-supplied key to prevent double submissions.
- `provider_transaction_id`: Fireblocks transaction ID for querying their REST API.
- `amount` & `asset`: Exact decimal value and currency symbol.
- `status`: `PENDING`, `COMPLETED`, `FAILED`, or `BLOCKED`.
- `last_provider_payload`: Raw JSON webhook/polling response for debugging.
- `created_at` & `updated_at`: Used by the 1-minute `@Cron` reconciliation service to locate transfers pending for > 10 minutes.

### 4.3 Team Communication

#### To Frontend Team (Slack `#eng-transfers` — Day 2, Morning)

> Hey team — quick heads-up on the Fireblocks transfer integration.
>
> Fireblocks handles settlement asynchronously: initiating a transfer takes ~300ms, but final blockchain settlement takes 1–3 minutes and arrives via webhook.
>
> Because of this, `POST /api/transactions/transfer` will return **`202 Accepted`** with `{ transactionId, status: "PENDING" }` instead of waiting for full settlement.
>
> **How to handle in the UI:**
>
> 1. Show a "Processing / In Flight" status to the user.
> 2. Poll `GET /api/transactions/:id` every 3–5 seconds until status updates to `COMPLETED` or `FAILED`.
> 3. Send a unique `Idempotency-Key` header with each transfer so double-clicks don't duplicate transactions.
>
> The mock endpoint is deployed on staging now for you to test. Let’s do a quick 10-min sync at 2 PM to walk through it.

#### To Sylvester, Chief Product Officer (Slack DM / Email — Day 2, Afternoon)

> Hi Sylvester,
>
> Wanted to give you a quick update on our custody integration and launch readiness.
>
> Fireblocks works on institutional blockchain rails: transfer requests are accepted instantly, but final on-chain settlement takes 1 to 3 minutes. Showing an instant "Success" message to investors upon clicking the button creates a major financial and compliance risk if the transfer is later rejected on-chain.
>
> **Our solution (ready for launch in the 3 days remaining):**
>
> 1. We immediately confirm receipt to the investor with a clear "Processing / Pending Settlement" status on their dashboard.
> 2. Real-time webhooks automatically update the transfer to "Completed" as soon as funds settle.
> 3. We have an automated background reconciliation job to catch any delayed or missed callbacks so no transaction ever gets lost.
>
> I’ve already aligned with the frontend team on the API contract. This keeps us completely on schedule for our release date with zero risk to ledger accuracy. I'll have a demo ready on staging tomorrow afternoon.

---

## 5. AI Usage Review

### Tools Used

- **Antigravity AI (Google DeepMind agentic harness / Claude Sonnet & Gemini engines)**
- **ChatGPT**

### Key Prompts

1. _"Act as a Senior Backend Architect. Design an enterprise-grade NestJS application using TypeScript, PostgreSQL, TypeORM, and Swagger. Follow clean architecture, SOLID principles, dependency injection, and modular design."_
2. _"Implement an OAuth 2.0 Client Credentials token manager with token caching, automatic refresh, and concurrency handling. Implement KYC webhook processing with durable idempotency, asynchronous processing, and retry logic with exponential backoff for HTTP 429 responses."_
3. _"Implement multi-tenant authorization in NestJS using JWT authentication, guards, decorators, and service-level tenant ownership validation. Protect APIs against cross-tenant access and IDOR attacks."_
4. _"Design an asynchronous Fireblocks transaction workflow with HTTP 202 responses, idempotency keys, webhook-based status updates, transaction history, and reconciliation for missed webhooks."_
5. _"Review the implementation against the assessment requirements. Identify security issues, race conditions, missing error handling, idempotency problems, and incomplete test cases. Suggest corrections and improvements."_

### Critical Engineering Review (What AI Got Right vs. What Was Changed)

- **What AI Got Right:** Scaffolded standard NestJS decorators, Swagger documentation schemas, TypeORM entity definitions, and base Axios wrapper structure.
- **What AI Got Wrong & What I Changed:**
  1. _Retry Logic Flaw:_ AI initially treated all errors as retryable, wrapping 400 Bad Request in `KycRetriesExhaustedError`. I separated non-retryable 4xx client errors to fail immediately on attempt 1.
  2. _Jest Test Hangs:_ AI generated tests with real `setTimeout` delays causing 5-second test timeouts. I refactored the test suite to use `jest.useFakeTimers()` and microtask draining, reducing execution time from 30+ seconds to <100ms.
  3. _IDOR Protection:_ AI focused only on route guards. I added composite repository queries (`{ where: { id, tenantId } }`) so that even if a route lacks a guard, data leakage across tenants is impossible.
  4. _Dynamic Identity Provisioning:_ Added dynamic UUID generation and automatic database provisioning to `AuthController` so development and testing tokens can be minted dynamically for arbitrary tenant/investor pairs.

---

## 6. Local Setup, Execution & Verification Guide

### 6.1 Prerequisites

- Node.js 20+ LTS
- Docker Desktop (PostgreSQL 16 & Redis 7)
- npm 10+

### 6.2 Running the Application

```bash
# 1. Copy environment template
cp .env.example .env

# 2. Start PostgreSQL and Redis
docker compose up -d

# 3. Install dependencies
npm install

# 4. Seed initial database records
npm run seed

# 5. Start development server
npm run start:dev
```

- API Base: `http://localhost:3000/api`
- Swagger UI: `http://localhost:3000/docs`
- Health check: `http://localhost:3000/api/health`

### 6.3 Running Automated Tests

```bash
npm test
```

_Results: **29 tests across 6 test suites — 100% passing. 0 TypeScript compiler errors.**_
