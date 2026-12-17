# Code0 activity log

This log preserves four Code0 activities. Code0 reviews, Codex implementation and developer verification are recorded separately. Pending verification fields refer to the specific activities, even where the developer has separately exercised the application.

## 1. Review and validate MongoDB schema design

- **Development task:** Review PulseAPI's MongoDB schema, validation, relationships, partial unique indexes, incident deduplication, persistence, and test isolation; then implement the approved subset of improvements.
- **Actual review prompt:** “Review the PulseAPI project, focusing on `server/src/models/index.js`, `server/src/config/database.js`, `server/scripts/local-db.js`, and `server/tests/setup.test.js`. Analyze MongoDB schema design, field validation, database relationships, partial unique indexes, incident deduplication, database persistence and test isolation. Identify potential bugs and suggest improvements. Explain your findings with relevant file names and code references. Do not modify any files until I approve your suggestions.”
- **Actual implementation prompt:** “Implement only the following improvements based on your findings: improve incident schema validation; improve the local MongoDB launcher path and awaited shutdown; improve test isolation and replace the one-hour setup timeout with a reasonable configurable timeout; add relevant automated tests. Do not implement monitor CRUD, incident deduplication services, monitoring schedulers, retention policies or AI integration yet. Run all existing and new tests after implementing the changes.”
- **Approved implementation scope:** Enforce incident status and timestamp invariants with tests; make the local MongoDB directory project-relative and await shutdown without deleting persistent data; isolate tests and replace the one-hour setup timeout with a configurable timeout. Monitor CRUD, incident deduplication services, schedulers, retention policies, and AI integration were explicitly excluded.
- **Problems identified in the review:** Incident documents lacked timestamp-order checks and could have `resolvedAt` while OPEN; the partial unique index limits OPEN incidents but does not implement deduplication; ObjectId references do not enforce referential integrity; evidence and severity fields allow inconsistent combinations; check-result retention is unbounded; the local database path depended on the process working directory and shutdown was not awaited; tests shared data and had a one-hour setup timeout.
- **Code0's contribution:** Added validation that rejects `resolvedAt` on OPEN incidents and enforces `startedAt ≤ lastObservedAt ≤ resolvedAt`; retained the existing requirement for `resolvedAt` on RESOLVED incidents; documented update-operation requirements; anchored `.local-db` to the project location and awaited shutdown with cleanup disabled; reset all three test collections before each case; added an isolated test database assertion and configurable setup timeout.
- **Relevant files modified:** `server/src/models/index.js`, `server/scripts/local-db.js`, `server/tests/setup.test.js`; added `server/scripts/local-db-utils.js`.
- **Before and after:** Previously, timestamp order was unchecked, the local data directory varied with the launch directory, shutdown was not awaited, test records could leak between cases, and setup could wait up to an hour. Now those incident invariants are validated, the persistent path is stable, shutdown preserves data while awaiting MongoDB stop, each test starts with empty collections, and setup defaults to 10 minutes with `PULSEAPI_TEST_DB_TIMEOUT_MS` as an override.
- **Automated tests:** `npm.cmd test` — passed; Vitest reported 1 test file and 6 tests passed. New coverage checks invalid incident states and timestamp order, database/test collection isolation, local path resolution, and awaited shutdown with `doCleanup: false`.
- **Changes accepted or rejected:** Implemented the four approved improvement areas. No monitor CRUD, incident deduplication service, monitoring scheduler, retention policy, or AI integration was added.
- **Independent verification performed:** To be completed by applicant.
- **Remaining limitations:** Mongoose query updates do not execute the document middleware; future updates must load and save a validated document or enforce the same invariants themselves. The deduplication service, referential cleanup, retention, stricter evidence/severity rules, and runtime reconnection handling remain unimplemented. Shutdown helper behavior is unit-tested, but the launcher was not tested end-to-end with an operating-system signal.
- **Final outcome:** Approved work completed in the existing local PulseAPI workspace. No commit or push was made.

## 2. Review the monitoring service and timeout handling

- **Development task:** Review the Phase 3 monitoring engine and add deterministic tests for body timeouts, DNS timeouts, mixed manual/scheduled concurrency, and graceful scheduler shutdown. Fix only confirmed defects, defer OS-signal/server-bind lifecycle tests, and do not start Phase 4.
- **Actual prompt:** “Based on your monitoring engine review, implement the following missing automated test cases: slow or stalled HTTP response body after receiving headers and verify timeout; DNS resolution timeout and verify no delayed outbound request; concurrent manual and scheduled checks and verify the concurrency limit; graceful shutdown during a slow check if achievable without significant architectural changes. If a test reveals a bug, explain the root cause and implement the smallest reliable fix. Run the complete test suite. Defer OS-signal and server bind-error lifecycle tests. Update Activity 2, leave independent verification for me, and do not start Phase 4.”

### Code0 — review and test-gap identification

Code0 identified gaps in monitoring-engine coverage. The original review excerpt ends mid-word and is reproduced as supplied.

> Test gaps: Existing tests cover slow/timeout classification, due/paused selection, bounded scheduler batches, live cron stop, per-monitor conflicts during active checks, deletion retry, and SSRF protections (`server/tests/engine.test.js`, `server/tests/monitors.test.js`). Missing useful cases include a slow or stalled response body after headers, timeout during DNS with proof no late request starts, the actual maximum simultaneous check count including manual checks, shutdown while a slow check is in flight, and the server’s OS-signal/bind-error lifecy

#### Code0 execution error

> The user pressed Run all on work item 6b238eeeaed68358e1521cb3. None of the repositories this plan names are checked out here (pulseapi), so there is nothing to edit. Tell the user they need to clone them before this can be built.

#### Code0 final response

> The repository isn’t checked out for this work item, so I can’t complete its remaining tasks here. Please check out `pulseapi` in CodeZero, then run the work item again.

Code0 could not implement the recommendations or run the tests in that work item because its workspace lacked a checkout of `pulseapi`.

### Codex — test implementation, confirmed fix and automated results

- **Confirmed defect.** Against the committed checker at `7f6fe4e`, the focused stalled-body test failed. HTTP 200 headers produced UP before the body completed. Codex verified and retained the minimal fix already present in the local implementation in `server/src/services/checks.js`. The checker drains the response stream without retaining chunks, so the existing deadline covers the body and a stall yields DOWN/TIMEOUT with HTTP 200 preserved.
- **Test changes.** In `server/tests/engine.test.js`, Codex completed the four recommended tests from existing drafts using controlled abort signals, mocked DNS and Axios, promise barriers and a captured cron callback. A late public DNS answer triggered zero HTTP requests. Two manual API checks and a scheduled batch peaked at four simultaneous requests and another manual request received 503. Scheduler stop remained pending until the held check was released and its result and monitor state were saved. No further runtime changes were needed.
- **Full suite.** Codex ran `npm.cmd test` against the working tree. Vitest reported 5 test files passed, 26 tests passed, 0 failed in 8.99 seconds. The focused failure above was a separate run against the committed version.
- **Remaining gaps.** OS-signal handling and the server-bind error lifecycle remain untested. The controlled tests exercise the scheduler stop function directly and mock network boundaries. Concurrency is process-local.

### Developer — independent verification

Pending. The developer will record independent verification here separately from Codex’s automated runs.

## 3. Review incident automation and validate incident transitions

### Code0 — read-only review

Code0 reviewed incident automation and reported a clean working tree with no files modified. Its baseline run passed 26 tests across 5 files in 7.41 seconds. Code0 found atomic incident upserts, partial unique index enforcement, duplicate-key retry, occurrence counting and automatic resolution sound for the normal single-process workflow.

### Codex — integration tests and documentation

Codex added two integration tests in `server/tests/engine.test.js` using the local demo API and isolated MongoDB. No runtime code changed.

- Healthy → failure → repeated failure → recovery → new failure preserved the entire resolved record with two occurrences. The next failure created a distinct OPEN incident with one occurrence.
- DOWN → DEGRADED changed CRITICAL to WARNING on the same OPEN incident. Severity reflects the current observation and can decrease during an incident.

Codex documented [monitoring and analytics limitations](API.md#monitoring-and-analytics-limitations), including process-local concurrency, cross-instance observation ordering, sample-based uptime, dashboard weighting by check frequency, unenforced foreign keys and non-transactional writes.

Codex ran `npm.cmd test` after adding both tests. All 28 tests across 5 files passed in 8.99 seconds, with 0 failures.

### Developer — independent verification

Pending the developer's own test run.

## Subsequent QA (Codex)

The developer reported manually exercising public and local monitoring, HTTP 500 handling, deduplication, degradation, recovery and Gemini diagnosis. This report does not establish independent execution of the activity-specific automated suites.

Phase 6 added separate server lifecycle and timing regression tests. The server tests cover a real occupied port and handler-driven shutdown, with simulated process signal events on Windows. They do not test native Windows console delivery or the separate persistent database launcher's OS-signal lifecycle. The original findings above describe the state at the time of each activity.

## 4. Final pre-submission engineering review

### Code0 — read-only review

- **Review scope:** Final review of the current modified and untracked PulseAPI files, covering atomic incident upserts and partial unique indexes; severity transitions and automatic recovery; scheduler concurrency and response-body deadlines; SSRF protections, DNS pinning and the exact loopback demo exception; Gemini evidence validation and credential handling; sample-based uptime; and frontend polling, stale-request cancellation and latency charts.
- **Review outcome:** No mandatory fixes were identified for the intended local, single-backend GitHub submission. Public/shared deployment still requires authentication, authorization and additional outbound-network controls.
- **Code0 verification:** Code0 independently ran `npm.cmd test`: 7 test files passed, 51 tests passed, 0 failures, in 13.24 seconds. This was a read-only implementation review; no application source was changed.
- **Reported review duration and usage:** 7 minutes 24 seconds; 316k tokens and 104 tools.
- **Not run by Code0:** The production build and dependency audit were not independently rerun.

### Developer — independent verification

The developer separately reported:

- `npm.cmd test`: 7 files, 51 tests passed, 0 failures, in 12.82 seconds.
- `npm.cmd run build`: successful in 6.86 seconds, with 2361 modules transformed.
- `git check-ignore` confirmed `server/.env` and `.local-db/` are ignored; `git ls-files` confirmed neither is tracked.

These results are separate from Code0's test run. The build was not rerun by Code0.

### Remaining limitations

- No frontend automated test suite.
- Native Windows console signal delivery remains a manual verification item.
- Scheduling, locks and check concurrency support one backend process.
- No retention or rollup policies.
- Authentication, authorization and additional outbound-network controls are required before public/shared deployment.

