# PulseAPI interview guide

## Opening explanation

PulseAPI checks whether an HTTP endpoint responds correctly and quickly. It groups repeated failures into a single incident, records recovery and optionally asks Gemini to suggest investigation steps. The dashboard remains usable without a model provider. The design targets one local backend and standalone MongoDB.

## Trace one request

1. React Router selects a page. `client/src/api.js` unwraps the Axios response and cancels obsolete reads. Requests run again after completion to avoid polling overlap. The app uses local React state, with the backend as the source of truth.
2. Express mounts routes in `server/src/app.js`. Middleware applies a JSON size limit, a per-client rate limit, identifier checks and Zod configuration validation. Controllers translate HTTP requests into service calls.
3. `services/checks.js` coordinates a manual or scheduled check. It reloads the monitor, checks eligibility and calls `services/target.js`. Axios uses the approved address, the original hostname and a deadline covering DNS through the response body.
4. Mongoose persists the check. `services/incidents.js` updates an incident or records recovery. The monitor stores current health and the next due time. `services/reports.js` aggregates records for the dashboard.
5. A separate worker in `services/diagnosis.js` claims a pending document and invokes `services/gemini.js`. The UI polls the detail route while a diagnosis is pending.

## Questions to rehearse

**Why one cron task instead of a timer per monitor?**

A single one-second tick selects up to four enabled documents ordered by nextCheckAt using the compound index. The tick waits for the batch. Next due time uses completion plus interval. This avoids overlapping batches but slow checks can delay the next selection. A manual check also resets the due time.

**What if two people check the same endpoint or delete it during a check?**

`guard.js` holds a per-monitor key until work finishes, releasing it in finally. Concurrent operations on that monitor receive 409. A separate four-slot budget shared by both check paths returns 503 on exhaustion. A confirmed delete pauses the parent, deletes children and finally deletes the parent. Partial cleanup is retryable. Multiple processes would need coordinated ownership and observation ordering.

**How can two failures update one incident safely?**

The upsert filters on monitorId and OPEN. $setOnInsert initializes start time and diagnosis state, $inc counts occurrences, $max advances lastObservedAt and $set refreshes evidence. A unique partial index applies only to OPEN documents. On duplicate key, an update targets the winning record. An UP observation saves a validated RESOLVED document. A later failure can insert a fresh record. The index alone does not order concurrent observations.

**Why can severity fall before recovery?**

Severity tracks the latest condition. A mismatched status produces DOWN/CRITICAL. A slow expected status produces DEGRADED/WARNING on the same incident. UP closes it. Duration is the difference from startedAt to resolvedAt or the current time.

**What does MongoDB guarantee here?**

Each document write is atomic. Check insertion, incident updates and monitor saves are separate writes. A crash can leave them inconsistent. References do not enforce foreign keys. Document middleware protects timestamp ordering on save. Query updates must preserve those invariants explicitly. A replica set and transactions could improve consistency at additional operational cost.

**How do you prevent SSRF and DNS rebinding?**

Normalize HTTP(S) URLs, reject credentials, validate every resolved address and repeat validation just before connecting. Pin one approved IP in the lookup callback, keep the hostname for TLS, disable connection reuse, proxies and automatic redirects. The only local exception requires development mode, explicit opt-in and the exact demo URL. Production ignores the flag. A deployment would also need outbound network restrictions and access controls.

**How could a five-second timeout produce a hundred-minute measurement?**

A timer callback cannot run while the computer sleeps. The original code measured elapsed time until callback delivery and averaged timeout records as latency. The fix checks the deadline explicitly, keeps elapsed time for audit and measures response latency only for complete HTTP responses. A header followed by a stalled body can still time out. A completed HTTP 500 is a real response latency even though its availability check may fail.

**What does 99% uptime mean?**

99% of recorded checks were UP or DEGRADED. Unobserved intervals are unknown. Frequent monitors and manual checks have more influence on the pooled dashboard value. Hourly means use UTC buckets and render local times. A time-weighted service-level indicator would need a policy for gaps.

**How do you control AI cost and uncertainty?**

Queue once per new incident, claim atomically, process serially, wait six seconds after each job and limit manual retries. Interrupted PROCESSING records become FAILED for explicit retry. Pending records can resume. Only bounded measurements and reconstructed error descriptions reach the provider. Zod validates output structure. Observed facts are built locally. Hypotheses can still be wrong, and no commands run.

**Why polling?**

Polling keeps a local application simple. New data appears after a delay. Diagnosis polls faster while processing. Hidden tabs defer polling. At larger scale, consider a batched summary endpoint before adding server-push infrastructure.

## What the tests prove

- Vitest, Supertest and isolated MongoDB exercise the real API, indexes, cleanup and aggregation. The loopback demo uses an isolated test listener.
- Controlled promises hold requests open to measure peak concurrency. Injected deadlines exercise slow bodies and late DNS without sleep-based assertions. Clock simulation reproduces resumed-host outliers.
- Lifecycle tests launch the entry point against a temporary database and exercise port collision and shutdown. Windows uses child-process signal events because POSIX delivery differs.
- The mocked Gemini SDK covers failure modes without paid calls. The optional live script tests connectivity and output validation with synthetic evidence. A successful schema check cannot prove a diagnosis correct.

## AI-assisted development and scope

Use [the activity log](CODE0_USAGE.md) to explain the distinction between Code0 reviews, Codex implementation and developer verification. Code0's Activity 2 checkout failed. Do not claim that it edited the repository in that work item. Describe what you personally verified and distinguish provider-assisted development from the runtime Gemini feature.

## What would you improve next?

Prioritize authentication and authorization before shared deployment. Then evaluate retention and rollups for check history, distributed check ownership for multiple instances, and explicit reconciliation for interrupted writes. These are future improvements. The current application has no accounts, distributed locks or automated remediation.
