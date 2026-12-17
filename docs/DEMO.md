# PulseAPI | Four-minute demonstration

## Before presenting

Use Node 24 and run `npm.cmd ci` from the repository root. Follow the [setup](../README.md#local-setup) once. Keep your terminals out of view when editing credentials. For live diagnosis, configure a valid server key before startup. Provider requests can incur charges. Without a key, demonstrate UNAVAILABLE and explain that monitoring continues.

Use separate PowerShell terminals in the repository root. Skip services already running. Start exactly one backend. For the persistent database, use an existing MongoDB service or run this in terminal 1.

```powershell
npm.cmd run db
```

Start the loopback demo in terminal 2.

```powershell
npm.cmd run demo -w server
```

In terminal 3, opt in for this session only.

```powershell
$env:NODE_ENV = 'development'
$env:ALLOW_LOCAL_DEMO = 'true'
npm.cmd run dev
```

Use terminal 4 to switch modes. This demo server has one shared mode. Pause other demo monitors first.

```powershell
$demo = 'http://127.0.0.1:4100'
Invoke-RestMethod -Method Post -Uri "$demo/mode/healthy"
```

## 0:00–0:45 | Overview and baseline

Open http://127.0.0.1:5173. Point out backend connectivity, health counts, sample-based uptime and the hourly chart. Choose **Add monitor** and enter the following values.

| Field | Value |
| --- | --- |
| Name | Checkout API |
| GET URL | `http://127.0.0.1:4100/health` |
| Interval | 10 seconds |
| Expected HTTP status | 200 |
| Timeout | 3000 ms |
| Latency threshold | 500 ms |
| Monitoring enabled | Yes |

Open the monitor. Wait for the first UP sample. Keep the URL unchanged. Refresh the dashboard with the refresh icon if needed. Refresh reads data without running another check.

## 0:45–1:50 | Failure, deduplication and diagnosis

```powershell
Invoke-RestMethod -Method Post -Uri "$demo/mode/failure"
```

Wait for DOWN and HTTP 500. Open the incident, note the ID in the address bar and point out OPEN and CRITICAL. Leave this mode active for at least two checks. Show the occurrence count increasing on that same incident. Explain that the partial unique index limits each monitor to one open incident.

Show the Gemini state. If completed, compare observed facts with the suggested hypotheses. The model has no application logs or remediation privileges. If processing, continue the demo and return later. If unavailable or failed, show the actual state and explain manual retry.

## 1:50–2:35 | Degradation

```powershell
Invoke-RestMethod -Method Post -Uri "$demo/mode/slow?delay=1500"
```

Show HTTP 200 with latency above 500 ms. The existing incident becomes WARNING and the monitor becomes DEGRADED. This check counts as available. A diagnosis generated earlier remains a snapshot.

## 2:35–3:15 | Automatic recovery

```powershell
Invoke-RestMethod -Method Post -Uri "$demo/mode/healthy"
```

Let the scheduler act without pressing **Check now**. Confirm UP and RESOLVED, the recovery timestamp, duration and preserved evidence. Allow a check interval plus UI refresh time.

## 3:15–4:30 | Timeout and a separate incident

```powershell
Invoke-RestMethod -Method Post -Uri "$demo/mode/timeout"
```

The demo delays for 35 seconds. The 3-second deadline should yield DOWN/TIMEOUT and a new incident ID. A timeout counts against uptime and has no complete response latency. Check history shows probe elapsed time. Restore service.

```powershell
Invoke-RestMethod -Method Post -Uri "$demo/mode/healthy"
```

Wait for recovery, then pause the demo monitor before stopping the demo server. Closing terminal 3 clears its temporary settings. If you enabled the demo in the server environment file, restore `ALLOW_LOCAL_DEMO=false` and restart the backend.
