# PulseAPI

PulseAPI is a local dashboard for checking HTTP endpoints, investigating outages and confirming recovery. A failing endpoint can produce dozens of failed checks during one outage. PulseAPI groups those checks into a single incident, keeps the evidence and shows when the service recovered. Optional Gemini analysis suggests questions for an operator to investigate.

[Written demonstration guide](docs/DEMO.md) · [API reference](docs/API.md) · [Interview guide](docs/INTERVIEW_GUIDE.md) · [Code0 activity log](docs/CODE0_USAGE.md) · [Development plan](DEVELOPMENT_PLAN.md)

## Features

- Create, edit, pause, resume, check and delete HTTP GET monitors. Filter by status or search by name and URL.
- Set an expected status, check interval, request timeout and latency threshold for each endpoint.
- Follow a monitor from a failed check to an open incident, severity changes and automatic recovery.
- Compare lifetime uptime, hourly response times, recent check history and incident durations.
- Request advisory Gemini diagnosis without interrupting monitoring. Run the entire monitoring workflow without a key.
- Demonstrate HTTP 500, slow responses, timeouts and recovery at one fixed loopback URL.

## Local setup

Use Windows PowerShell, Node.js 24 LTS and npm. Run the commands from the repository root. The server listens on loopback and has no authentication. Keep it on a trusted local machine.

### 1. Install and configure

```powershell
npm.cmd ci
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (!(Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
```

Preserve existing environment files. The variables below are read at startup. Restart the relevant process after editing.

| File | Variable | Default or purpose |
| --- | --- | --- |
| server/.env | NODE_ENV | `development`. The local demo requires this exact mode. |
| server/.env | PORT | `4000` |
| server/.env | CLIENT_ORIGIN | `http://127.0.0.1:5173` |
| server/.env | MONGODB_URI | `mongodb://127.0.0.1:27017/pulseapi` |
| server/.env | ALLOW_LOCAL_DEMO | `false`. Opt in only for the local walkthrough. |
| server/.env | GEMINI_API_KEY | Optional. Leave empty to disable diagnosis requests. |
| server/.env | GEMINI_MODEL | `gemini-3.1-flash-lite` when blank or omitted |
| client/.env | VITE_API_URL | `http://127.0.0.1:4000/api` |

Every VITE_ variable is public. Keep credentials exclusively in the ignored server file. Never paste a real key into an example file, a screenshot or a submitted archive.

### 2. Start MongoDB

Use a running local MongoDB service or start the included launcher in its own terminal. Atlas is optional.

```powershell
npm.cmd run db
```

The launcher requires port 27017 and stores data under the ignored `.local-db/` directory. It uses MongoDB 7.0.50. Allow time and disk space for the initial binary download (about 610 MiB on Windows). The launcher and tests share the binary cache but use separate data directories. Stop with Ctrl+C. Preserve a backup before upgrading existing database files.

### 3. Start the application

In another terminal run the following command.

```powershell
npm.cmd run dev
```

Open [the dashboard](http://127.0.0.1:5173). The server connects to MongoDB and initializes indexes before listening. Check readiness from PowerShell with `Invoke-RestMethod http://127.0.0.1:4000/api/health`. If the backend is offline, check the database and port settings, then use the dashboard refresh button.

For separate terminals use `npm.cmd run dev -w server` and `npm.cmd run dev -w client`. To run just the backend without file watching, use `npm.cmd start -w server`. Run only one backend.

### 4. Check an endpoint

Choose **Add monitor**, enter a name and a public HTTP(S) endpoint you are authorized to monitor, and save. The first enabled check is due immediately. Open the monitor to inspect its last 30 checks. Use **Check now** to run a manual check. For a repeatable outage using the local demo, follow the [four-minute script](docs/DEMO.md). The demo server starts with `npm.cmd run demo -w server`.

## Dashboard walkthrough

Follow the [written demonstration guide](docs/DEMO.md) to trigger an outage, inspect the incident and verify automatic recovery. Checks within one hour produce a single hourly point on Overview. Open the monitor to see individual measurements and gaps for timeouts. With Gemini disabled, incident details still show the monitoring evidence and timeline.

## Architecture and technology

| Layer | Implementation |
| --- | --- |
| Browser | React, React Router, Vite, Tailwind CSS, Lucide, Recharts and Axios |
| HTTP API | Node.js, Express, Helmet, CORS, express-rate-limit and Zod |
| Monitoring | node-cron, Axios, Node DNS and ipaddr.js |
| Storage | MongoDB and Mongoose |
| Diagnosis | Official Google Gen AI SDK and Zod |
| Verification | Vitest, Supertest and mongodb-memory-server-core |

```mermaid
flowchart TD
  UI[React dashboard] -->|Axios| API[Express routes and controllers]
  API -->|Configuration and reports| DB[(MongoDB)]
  API -->|Manual check| Check[Shared check service]
  Cron[One cron scheduler] -->|Due monitors| Check
  Check --> Policy[URL policy and DNS pinning]
  Policy -->|Bounded GET| Target[Public endpoint or opted-in demo]
  Target -->|Status and timing| Check
  Check -->|Check and monitor state| DB
  Check --> Incident[Incident transitions]
  Incident -->|Upsert or resolve| DB
  DB -->|Claim pending incident| Worker[Diagnosis worker]
  Worker -->|Sanitized measurements| Gemini[Gemini API]
  Gemini -->|Structured output| Worker
  Worker -->|Validated advice| DB
```

### Repository structure

```text
client/
  src/            React shell, pages, charts, shared UI and Axios hooks
server/
  src/
    config/       Environment validation and database connection
    routes/       Express endpoint registration
    controllers/  HTTP input and response handling
    middleware/   Validation and centralized errors
    models/       Mongoose schemas and indexes
    services/     Checks, scheduler, incidents, reports and Gemini
  scripts/        Local database, demo service and live Gemini verification
  tests/          Isolated API, lifecycle and service tests
docs/             API, demonstration, screenshots, interview and Code0 records
```

### Database schemas

| Collection | Key fields and indexes |
| --- | --- |
| monitors | Name, URL, GET method, expected status, interval, timeout, latency threshold, enabled flag, health and scheduling timestamps. Compound index on enabled and nextCheckAt. |
| checkResults | monitorId, checkedAt, health, HTTP status, responseTimeMs, elapsedMs and sanitized error evidence. Indexes on monitor/time and time. |
| incidents | monitorId, status, incidentType, severity, occurrences, evidence, first/last observations, recovery time and embedded diagnosis. Partial unique monitorId index for OPEN, history indexes and a diagnosis queue index. |

An open incident has no resolvedAt. A resolved one requires it. Validation enforces startedAt ≤ lastObservedAt ≤ resolvedAt where applicable. Duration is computed from timestamps. MongoDB references do not enforce foreign keys. Confirmed deletion disables the monitor, removes checks and incidents, then removes the parent. An interrupted cleanup can be retried.

## Monitoring and incident lifecycle

One cron task polls every second. Scheduled and manual checks share four slots and a per-monitor lock. A busy monitor rejects conflicting edits, checks or deletion with HTTP 409. Paused monitors reject manual checks. The next due time is completion plus the configured interval. A slow batch can delay later work.

| Observation | Health | Incident action |
| --- | --- | --- |
| Expected status within threshold | UP | Resolve any open incident |
| Expected status above threshold | DEGRADED | Open or update WARNING |
| Unexpected status, timeout, network error or blocked target | DOWN | Open or update CRITICAL |

An atomic upsert increments occurrences and updates evidence. The partial unique index limits each monitor to one OPEN incident. A duplicate-key race retries against the winning record. Severity follows the current observation, so a DOWN incident can become DEGRADED before recovery. A later failure after recovery receives a new incident ID.

**Uptime** is 100 × (UP + DEGRADED checks) / all recorded checks. The dashboard pools samples across monitors. Frequent checks carry greater weight. Unobserved periods do not contribute samples.

**Latency** covers DNS through completion of the HTTP body. A complete HTTP 500 has a measurable latency. Timeout, network and policy failures count toward uptime but lack complete responses. Their latency is null. Probe elapsed time remains available separately, including delays when the host sleeps. Historical incomplete attempts receive the same interpretation without rewriting MongoDB. The dashboard groups 24 hours of measurements into UTC hours and labels them in local time. No measured response means no average.

## API endpoints

The default API base is `http://127.0.0.1:4000/api`. Success responses wrap the result in `data`. Errors carry `error.code` and `error.message`. See the [API reference](docs/API.md) for configuration limits, paging, examples and status codes.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Database readiness |
| GET, POST | /monitors | List or create |
| GET, PATCH | /monitors/:id | Retrieve or edit |
| DELETE | /monitors/:id?confirm=true | Delete monitor and history |
| PATCH | /monitors/:id/pause, /monitors/:id/resume | Change monitoring state |
| POST | /monitors/:id/check | Run a manual check |
| GET | /monitors/:id/history, /monitors/:id/stats | Recent checks and lifetime metrics |
| GET | /incidents, /incidents/:id | Filtered incident list or details |
| POST | /incidents/:id/analyze | Queue unavailable or failed analysis |
| GET | /dashboard/stats, /dashboard/trends | Aggregate counts, uptime and hourly latency |

## Optional Gemini diagnosis

Create a key in [Google AI Studio](https://aistudio.google.com/apikey) and configure GEMINI_API_KEY in `server/.env`. Restart the backend. New incidents automatically queue a request when configured. Calls may incur charges. A single worker claims pending documents, waits six seconds after each job and enforces a 20-second deadline. Repeated failures do not trigger more calls. Interrupted work becomes FAILED on restart. Pending work resumes if configured.

The provider receives configuration thresholds, observed status, measured latency, standardized error evidence, severity, occurrence count and at most five recent samples. The input excludes names, URLs, credentials, headers, response bodies and arbitrary messages. Zod validates generated JSON. PulseAPI builds observed facts locally. Suggested causes and recommendations require human verification. The app executes no generated commands.

Open an incident to see PENDING, PROCESSING, COMPLETED, FAILED or UNAVAILABLE. Manual retry is limited to one request per incident per minute. Diagnosis is a snapshot and can differ from later incident evidence.

To make one optional live request with synthetic evidence, run from the root. This is separate from the automated tests.

```powershell
Push-Location server
try { node scripts/verify-gemini.js } finally { Pop-Location }
```

## Security boundaries

- Use public HTTP(S) targets without embedded credentials. Do not include sensitive values in endpoint URLs. URLs appear in the dashboard and database.
- The server checks every resolved address on creation, URL changes and each probe. It pins an approved address while preserving the hostname for TLS. Redirects, proxies and connection reuse are disabled.
- Only `http://127.0.0.1:4100/health` is exempt, and only with NODE_ENV=development and ALLOW_LOCAL_DEMO=true. The default is false. Production ignores the opt-in.
- The API limits JSON to 16 KiB and allows 100 requests per client IP per minute. CORS and rate limits do not provide authentication. Do not expose this backend publicly.
- Keep environment files and database directories out of version control. Revoke any exposed credential even when it was never committed.

## Verification

```powershell
npm.cmd test
npm.cmd run build
npm.cmd audit
```

The tests use temporary databases, an isolated demo listener and mocked Gemini calls. A first run can require the MongoDB download. The original setup suite accepts PULSEAPI_TEST_DB_TIMEOUT_MS for slow downloads. The build emits `client/dist`; a static host needs an index.html fallback for React Router and a matching CLIENT_ORIGIN.

**Code0 final review (read-only):** `npm.cmd test` passed 7 files and 51 tests with 0 failures in 13.24 seconds. Code0 did not independently rerun the production build or dependency audit.

**Developer independent verification on Windows with Node 24.4.1:** `npm.cmd test` passed 7 files and 51 tests with 0 failures in 12.82 seconds. `npm.cmd run build` succeeded in 6.86 seconds with 2361 modules transformed. `git check-ignore` confirmed `server/.env` and `.local-db/` are ignored; `git ls-files` confirmed neither is tracked. Phase 6 developer-reported verification also records an npm audit with zero reported vulnerabilities and Chrome smoke checks for offline recovery, empty states, real demo data and responsive layouts. Windows shutdown tests emit process signal events in child processes; native console delivery remains a manual check.

## Limitations and next steps

- Locks, rate limits and scheduling assume one backend instance. Multiple instances could apply observations out of order.
- Standalone MongoDB writes across documents are non-transactional. A crash can leave partial results. Recovery and reconciliation merit additional work.
- History grows without retention. Add retention and rollups before increasing volume. Related incidents are filtered locally from groups of 100 workspace incidents.
- Polling adds display delay. Provider availability and quotas affect advice. Host sleep interrupts checks, and sample-based uptime does not estimate unsampled downtime.
- Before any shared deployment, add authentication, authorization, outbound network controls and an operational backup plan.

See [Code0 usage](docs/CODE0_USAGE.md) for contribution attribution and [the development plan](DEVELOPMENT_PLAN.md) for phase status.

