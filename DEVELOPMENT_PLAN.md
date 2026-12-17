# PulseAPI development plan

Each phase ends with checks, a report and explicit approval before the next phase.

- [x] 1. Initialize npm workspaces, Vite and Express, environment settings, MongoDB connection and schemas. Vite build passed. Three isolated tests passed for readiness, validation and incident uniqueness/history. Local development startup returned ready=true. Browser check pending. Awaiting Phase 2 approval.
- [x] 2. Phase 1 approved. Implemented [monitor CRUD and pause/resume](docs/API.md), strict request and ID validation, centralized errors, rate limits, public destination checks, DNS pinning and retryable standalone MongoDB cleanup. All 13 tests and the client build passed. Phase 2 approved.
- [x] 3. Shared manual and cron checks, atomic incident deduplication, recovery, history, analytics and local demo. Verified UP → DOWN → DOWN → UP with one resolved incident and two occurrences. All 22 initial tests passed, followed by 28 after review activities. Phase 3 approved.
- [x] 4. Implemented [asynchronous Gemini diagnosis](docs/API.md#incident-diagnosis), bounded evidence, local observed facts, structured validation, manual retry and restart recovery. All 45 tests passed, including 17 mocked diagnosis tests. One live SDK request with synthetic evidence passed schema validation. Phase 4 approved.
- [x] 5. Built the responsive [React dashboard](README.md#dashboard-walkthrough), monitor management and incident diagnosis pages. Production build and 45 backend tests passed. Verified the demo workflow in headless Chrome using isolated MongoDB, including live Gemini completion, repeated failure, recovery, dashboard metrics, mobile controls and operation without Gemini. Phase 5 approved.
- [x] 6. Separated elapsed probe time from HTTP latency, tested host suspension and server lifecycle, reviewed credentials and dependencies, and captured real screenshots. All 51 tests passed in 7 files. Production build passed. npm audit reported zero findings. Added the [demo](docs/DEMO.md) and [interview guide](docs/INTERVIEW_GUIDE.md). Developer verification remains separate in the [activity log](docs/CODE0_USAGE.md). Awaiting submission approval.

Use a single backend instance. Keep credentials local. Do not publish without approval.
