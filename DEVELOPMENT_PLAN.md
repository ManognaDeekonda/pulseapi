# PulseAPI development plan

Each phase ends with checks, a report and explicit approval before the next phase.

- [x] 1. Initialize npm workspaces, Vite and Express, environment settings, MongoDB connection and schemas. Vite build passed. Three isolated tests passed for readiness, validation and incident uniqueness/history. Local development startup returned ready=true. Browser check pending. Awaiting Phase 2 approval.
- [ ] 2. Add monitor CRUD, request validation, rate limits, centralized errors and SSRF safeguards including pinned DNS. Test invalid inputs and unsafe destinations.
- [ ] 3. Share a bounded check service between manual requests and one scheduler. Add atomic incident transitions, history, analytics and local demo. Verify failure, deduplication and recovery.
- [ ] 4. Integrate asynchronous Gemini diagnosis with sanitized evidence, structured validation and retry. Test missing credentials and provider failures.
- [ ] 5. Build responsive dashboard, monitor list, details and incident views. Verify live records, actions and empty/error states.
- [ ] 6. Run regression and workflow tests, review security, finish API, architecture, testing and submission documentation. Leave Code0 evidence for the applicant.

Use a single backend instance. Keep credentials local. Do not publish without approval.
