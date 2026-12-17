# Code0 activity log

Reserved for the applicant. Complete 3–5 entries only after genuine Code0 extension use. Keep Codex work separate.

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

- Development task
- Actual prompt given to Code0
- Code0's contribution
- Changes accepted or rejected
- Independent verification performed
- Final outcome

## 3. Debug and validate incident deduplication

- Development task
- Actual prompt given to Code0
- Code0's contribution
- Changes accepted or rejected
- Independent verification performed
- Final outcome

## 4. Improve or refactor a backend component

- Development task
- Actual prompt given to Code0
- Code0's contribution
- Changes accepted or rejected
- Independent verification performed
- Final outcome

## 5. Generate and independently validate additional test cases

- Development task
- Actual prompt given to Code0
- Code0's contribution
- Changes accepted or rejected
- Independent verification performed
- Final outcome

