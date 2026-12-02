# Step-by-step explanation for the Assessment1 assessment

This guide follows the same order as the assessment document.

## Step 0 — Read the scenario correctly

Assessment1 is a regulated real-world asset tokenization platform. Its backend integrates investors, KYC/identity providers, property registries, custody infrastructure and blockchain settlement. Investor actions touching money must be idempotent, auditable and resilient to third-party failures.

The assessment explicitly says the database engineer owns schema design and query performance. Therefore, explain application-layer enforcement and use only the persistence structures needed to demonstrate the flow.

## Step 1 — OAuth client credentials

**What problem does it solve?** Your backend needs permission to call the KYC provider's protected API. The backend, not the investor, authenticates as a machine client.

1. Store client ID and secret in environment/secret manager, never source control.
2. POST `grant_type=client_credentials` to the provider's token endpoint.
3. Receive `access_token` and `expires_in`.
4. Cache token until a refresh buffer before expiry.
5. Reuse token for API calls.
6. Coalesce concurrent token requests.
7. If refresh fails, use an old token only if it is still valid; otherwise return a temporary service error and do not send expired credentials.

**Interview phrase:** “I use a token manager to centralize the OAuth lifecycle, reduce authentication traffic and avoid expiry races.”

## Step 2 — KYC webhook and idempotency

The provider can deliver the same event more than once. A webhook is at-least-once in practice, so the receiver must tolerate duplicates.

1. Validate required fields and allowed KYC statuses.
2. Verify provider signature (the assessment does not define the signature scheme; use provider documentation).
3. Persist the provider `event_id` under a unique constraint.
4. If the event ID already exists, acknowledge it as a duplicate and do not enqueue it again.
5. Enqueue the persisted event for asynchronous processing.
6. Return HTTP 200 immediately after durable acceptance.
7. Worker loads event, updates investor status, marks event processed.
8. Make worker retry-safe. If it is invoked again after success, it should do nothing.

**Important nuance:** The database write and queue publish can fail between each other. A transactional outbox is the robust production pattern: persist event and outbox row in one DB transaction, then a dispatcher publishes pending outbox rows to Redis/BullMQ.

**Interview phrase:** “I make the provider event ID the idempotency key, durably accept it before acknowledging, and process it asynchronously with a retry-safe worker.”

## Step 3 — Retry wrapper

Provider limit is 100 outbound requests per minute. The assessment specifically requires 429 handling, exponential backoff, maximum retries and a typed error.

- Retry 429 and transient network/5xx errors.
- Do not retry validation/authentication 4xx errors without a reason.
- Delay grows exponentially, for example 500 ms, 1 s, 2 s, 4 s, with a cap.
- Add jitter to avoid many app instances retrying together.
- Respect `Retry-After` if supplied.
- After max retries, throw a typed `KycRetriesExhaustedError` with attempts/status.

A retry wrapper is not a full rate limiter. If multiple app instances share the provider quota, add a distributed limiter (for example Redis token bucket) to enforce the aggregate 100/minute limit.

## Step 4 — Tenant authorization

JWT is useful only after signature, issuer, audience and expiry validation by the authentication layer. The assessment says the claims include `tenant_id` and `investor_id`.

Request lifecycle:
1. JWT guard validates token.
2. Attach verified claims to request context.
3. Tenant guard rejects explicit tenant overrides.
4. Controller passes tenant ID from verified claims to service.
5. Service performs tenant-scoped resource lookup/update, e.g. `findOne({ where: { id, tenantId: claims.tenant_id } })`.
6. Log suspicious cross-tenant attempts without logging tokens or sensitive personal data.

**Attack vector:** IDOR. An attacker guesses or substitutes another tenant's resource ID. Tenant-scoped query prevents it. Also never trust `tenantId` from a body/query/header.

For a resource known to exist in another tenant, a 403 response is defensible as the assessment requests. A 404 response for tenant-scoped lookups can reduce resource enumeration. State the policy consistently; do not reveal the other tenant's details.

## Step 5 — Fireblocks async gap

The provider returns an immediate transaction ID, while final status arrives minutes later. A synchronous “success” response would be misleading.

1. Validate request, authorization, investor KYC and idempotency key.
2. Create internal transfer record in PENDING state.
3. Call custody provider with a stable external reference/idempotency identifier.
4. Return HTTP 202 Accepted, internal transaction ID and status URL.
5. Receive signed provider webhook; map provider status to PENDING/COMPLETED/FAILED/BLOCKED.
6. Frontend polls status endpoint or receives SSE/WebSocket update.
7. Reconciliation job finds stale pending transfers and queries provider state.

**Critical money movement nuance:** If provider call times out, the provider may have accepted it even though your app did not receive the response. Do not blindly send another transfer. Query by stable external reference or reconcile first. A transactional outbox and provider-supported idempotency key are important.

## Step 6 — Reconciliation record

Keep enough to correlate local and provider records:
- internal transfer ID
- tenant and investor IDs
- idempotency key/external reference
- provider transaction ID
- asset, amount
- status, failure reason
- created/updated timestamps
- webhook event IDs, provider event timestamp and payload/audit record
- reconciliation attempt count and last attempt time

The provided entity demonstrates the core fields. A real regulated platform should keep immutable audit history and provider callback IDs separately.

## Step 7 — Communication samples

**Frontend team — send as soon as the mismatch is discovered (day 2):**

> We found an important provider behavior in the Fireblocks integration: transfer initiation returns a transaction ID immediately, but settlement status is asynchronous and can arrive minutes later by webhook. Returning a synchronous success/failure from our endpoint would incorrectly imply settlement has completed. I propose `POST /transactions/transfer` return HTTP 202 with our internal transaction ID, `PENDING` status and a status URL. The UI should show “Processing” and poll the status endpoint initially; we can add SSE/WebSocket if needed. Final states will be `COMPLETED`, `FAILED` or `BLOCKED`. Please confirm the UI contract today so we can integrate and test within the remaining three days.

**CPO (Sylvester) — send the same day after confirming the technical option:**

> I want to flag a provider constraint discovered during the custody integration. Fireblocks accepts a transfer request asynchronously: it returns a transaction ID first and confirms the outcome later. We should not present the initial acknowledgement as a completed transfer because that creates a financial-status accuracy risk. With three days remaining, I recommend shipping a reliable pending-state workflow: accept the request idempotently, return 202/PENDING, update status from verified provider callbacks, and reconcile missed callbacks. I have aligned the proposed API contract with frontend and will share any delivery risk immediately. This preserves correctness rather than implementing a misleading synchronous response.

## Step 8 — AI usage review

If AI helped create or review code, disclose it. A good review should be specific and honest:
- Prompts used: e.g. “Review this NestJS webhook handler for duplicate event delivery and crash windows.”
- What it got right: e.g. unique event ID, queue-based processing, bounded retry.
- What it got wrong/incomplete: e.g. a DB commit followed by queue publish is not atomic; provider signature details cannot be guessed; a mock Fireblocks endpoint is not production contract.
- What you changed: e.g. documented transactional outbox, made adapter boundary explicit, added tenant-scoped lookups and test coverage.

Do not claim tests or production integration were completed unless you actually ran them.
