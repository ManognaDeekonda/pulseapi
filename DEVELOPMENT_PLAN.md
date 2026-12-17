# PulseAPI development plan

Each phase ends with checks, a report and explicit approval before the next phase.

- [x] 1. Initialize npm workspaces, Vite and Express, environment settings, MongoDB connection and schemas. Vite build passed. Three isolated tests passed for readiness, validation and incident uniqueness/history. Local development startup returned ready=true. Browser check pending. Awaiting Phase 2 approval.
- [x] 2. Phase 1 approved. Implemented [monitor CRUD and pause/resume](docs/API.md), strict request and ID validation, centralized errors, rate limits, public destination checks, DNS pinning and retryable standalone MongoDB cleanup. All 13 tests and the client build passed. Phase 2 approved.
- [x] 3. Shared manual and cron checks, atomic incident deduplication, recovery, history, analytics and local demo. Verified UP → DOWN → DOWN → UP with one resolved incident and two occurrences. All 22 initial tests passed, followed by 28 after review activities. Phase 3 approved.
- [x] 4. Implemented [asynchronous Gemini diagnosis](docs/API.md#incident-diagnosis), bounded evidence, local observed facts, structured validation, manual retry and restart recovery. All 45 tests passed, including 17 mocked diagnosis tests. One live SDK request with synthetic evidence passed schema validation. Awaiting approval for Phase 5.
- [ ] 5. Build responsive dashboard, monitor list, details and incident views. Verify live records, actions and empty/error states.
- [ ] 6. Run regression and workflow tests, review security, finish API, architecture, testing and submission documentation. Leave Code0 evidence for the applicant.

Use a single backend instance. Keep credentials local. Do not publish without approval.
