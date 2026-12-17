# PulseAPI

A local MERN application for tracking API availability, latency and incident recovery. Phase 1 provides a connection screen, readiness API and database schemas. See [the development plan](DEVELOPMENT_PLAN.md) for remaining work.

The [backend API](docs/API.md) supports monitor management, scheduled and manual checks, automatic incidents, analytics and optional Gemini diagnosis. Standalone local MongoDB is sufficient. Monitoring and incident recovery work without a Gemini key.

## Windows setup

Open the project folder in VS Code. In its PowerShell terminal, use Node.js 22.12+ or Node.js 24 and npm.

```powershell
npm.cmd ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

Copy examples only on first setup. Start your local MongoDB service or set MONGODB_URI in server/.env to an Atlas connection string with a database name. The default is mongodb://127.0.0.1:27017/pulseapi. Keep credentials in server/.env. All VITE_ values are public.

```powershell
npm.cmd run dev
```

Open http://127.0.0.1:5173 and check for Connected. The server waits for MongoDB and index initialization before listening. Verify directly with `Invoke-RestMethod http://127.0.0.1:4000/api/health`. Use `npm.cmd run dev -w client` or `npm.cmd run dev -w server` for separate terminals.

PORT and VITE_API_URL must agree. CLIENT_ORIGIN should match the Vite origin. ALLOW_LOCAL_DEMO defaults to false and can only take effect in development.

If MongoDB is not installed, run `npm.cmd run db` first in a separate terminal. Leave it running while developing. This optional launcher downloads MongoDB on first use (about 600 MB on Windows) and keeps development data in the ignored .local-db folder. It requires port 27017 to be free.

## Optional Gemini diagnosis

Use [Google AI Studio](https://aistudio.google.com/apikey) to create a key. Edit only the ignored `server/.env` file relative to the repository root. Replace the placeholder locally and restart the backend. Keep credentials out of both example files, the client and all VITE_ variables.

```dotenv
GEMINI_API_KEY=replace_with_your_private_key
GEMINI_MODEL=gemini-3.1-flash-lite
```

Leave the key empty to disable external requests. A blank model uses [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite). With a key enabled, new incidents automatically send bounded status, timing and failure evidence to Google. Pending work resumes on startup. Provider usage may incur charges. The server sends no monitored URLs, names, response bodies, headers or raw error text.

To verify credentials separately, run the following from the repository root. This explicitly makes one live SDK request with synthetic HTTP 500 evidence. It uses no MongoDB records and prints only the validation result or a safe error code.

```powershell
Push-Location server
try { node scripts/verify-gemini.js } finally { Pop-Location }
```

## Run the local monitoring demo

Start MongoDB, then run `npm.cmd run demo -w server` in a separate terminal. Start one backend in another PowerShell terminal with the following temporary settings. Stop any existing backend first. Enabled monitors are checked automatically on startup.

```powershell
$env:NODE_ENV = 'development'
$env:ALLOW_LOCAL_DEMO = 'true'
npm.cmd start -w server
```

In a third terminal, run the following sequence within the one-hour interval. Pausing at creation and then resuming schedules an immediate check, so allow that initial scheduled check to finish first.

```powershell
$api = 'http://127.0.0.1:4000/api'
$demo = 'http://127.0.0.1:4100'
Invoke-RestMethod -Method Post -Uri "$demo/mode/healthy"
$body = @{name='Demo'; url="$demo/health"; intervalSeconds=3600; timeoutMs=3000; latencyThresholdMs=500; enabled=$false} | ConvertTo-Json
$id = (Invoke-RestMethod -Method Post -Uri "$api/monitors" -ContentType 'application/json' -Body $body).data._id
$item = "$api/monitors/$id"
Invoke-RestMethod -Method Patch -Uri "$item/resume"
Start-Sleep -Seconds 3
foreach ($mode in 'healthy','failure','failure','healthy') {
  Invoke-RestMethod -Method Post -Uri "$demo/mode/$mode" | Out-Null
  (Invoke-RestMethod -Method Post -Uri "$item/check").data | Select-Object health,httpStatus,responseTimeMs
  (Invoke-RestMethod -Uri "$api/incidents").data.items | Where-Object monitorId -eq $id | Select-Object _id,status,occurrences,durationMs
}
(Invoke-RestMethod -Uri "$item/stats").data
Invoke-RestMethod -Method Patch -Uri "$item/pause"
```

The two failures share an incident ID. Recovery leaves one RESOLVED incident with two occurrences. If a scheduled check is still running, wait for it to finish and retry the busy action. For slow or timeout responses use POST `/mode/slow?delay=1500` or `/mode/timeout` on the demo server. Timeout mode waits 35 seconds. Pause demo monitors before stopping the demo. Close the temporary terminals to discard the settings.

## Inspect the demo diagnosis

After the demo sequence above, use the same PowerShell terminal. The new incident automatically queues one diagnosis when a key is configured. Resolution does not cancel it.

```powershell
$incident = (Invoke-RestMethod -Uri "$api/incidents?limit=100").data.items |
  Where-Object monitorId -eq $id | Select-Object -First 1
$detail = "$api/incidents/$($incident._id)"
$result = (Invoke-RestMethod -Uri $detail).data
$result | Select-Object status,aiStatus,aiModel,aiRequestedAt,aiStartedAt,aiFinishedAt,aiError
$result.analysis | ConvertTo-Json -Depth 5
```

Repeat the last three lines to refresh. If FAILED or UNAVAILABLE, address the cause, restart after configuration changes and run `Invoke-RestMethod -Method Post -Uri "$detail/analyze"` once. A 202 means queued. The [diagnosis API](docs/API.md#incident-diagnosis) explains retry limits. Compare locally computed observedFacts with the original check history. Treat all generated text as unverified guidance for a human operator.

## Checks

- `npm.cmd run build` compiles the client.
- Gemini tests use a mocked SDK. Only the explicit verification script or a running configured backend makes live diagnosis requests.
- `npm.cmd test` runs Vitest and Supertest against isolated temporary MongoDB processes. The first run needs internet access for a MongoDB binary. Tests ignore the application database URI. Stop the standalone demo first so the integration suite can bind loopback port 4100.

## Design

The React client calls Express over HTTP. Mongoose manages monitors, checkResults and incidents. Health and scheduling are independent. Checks are indexed by monitor and time. A partial unique index limits open incidents to one per monitor. Duration is calculated from timestamps. Confirmed deletion removes associated checks and incidents before removing the monitor.

This unauthenticated project requires one localhost backend. Keep it off the public internet. One cron task and manual checks share four slots and per-monitor locks in memory. Each check loads current settings, resolves and pins the target, probes with Axios, writes a check, updates the incident and saves monitor health and scheduling. Multiple backend processes would bypass the shared limits and locks.

