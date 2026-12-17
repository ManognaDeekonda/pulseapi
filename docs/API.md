# PulseAPI HTTP API

Use `http://127.0.0.1:4000/api` with the default local configuration. There is no authentication. Keep the server local. Send JSON with Content-Type `application/json` and a maximum body size of 16 KiB. The in-memory limit is 100 requests per client IP per minute across API routes, including readiness. Restarting the process resets the count.

| Method | Path | Result |
| --- | --- | --- |
| GET | /health | Readiness, HTTP 200 when connected or 503 with `{"data":{"ready":false}}` |
| POST | /monitors | Create a monitor, HTTP 201 |
| GET | /monitors | All monitors, newest first |
| GET | /monitors/:id | One monitor |
| PATCH | /monitors/:id | Change one or more configuration fields |
| PATCH | /monitors/:id/pause | Disable, no body needed |
| PATCH | /monitors/:id/resume | Enable and set nextCheckAt to now, no body needed |
| DELETE | /monitors/:id?confirm=true | Remove monitor and history, return `{"data":{"deleted":true,"id":"…"}}` |

Successful requests return HTTP 200 unless specified. The `data` property holds the result. Use the returned monitor’s `_id` (24 hexadecimal characters) for item requests.

## Try it in PowerShell

```powershell
$base = 'http://127.0.0.1:4000/api/monitors'
$body = @{ name = 'Example'; url = 'https://example.org/' } | ConvertTo-Json
$monitor = (Invoke-RestMethod -Method Post -Uri $base -ContentType 'application/json' -Body $body).data
$item = "$base/$($monitor._id)"
Invoke-RestMethod -Method Patch -Uri "$item/pause"
Invoke-RestMethod -Uri $item
```

## Accepted configuration

| Field | Rule | Default |
| --- | --- | --- |
| name | Trimmed string, 1–100 characters | Required |
| url | Public HTTP or HTTPS URL, up to 2048 characters, no credentials | Required |
| description | Trimmed string, up to 500 characters | Omitted |
| method | GET only | GET |
| expectedStatus | Integer 100–599 | 200 |
| intervalSeconds | Integer 10–86400 | 60 |
| timeoutMs | Integer 100–30000 | 5000 |
| latencyThresholdMs | Integer 1–30000 | 1000 |
| enabled | Boolean | true |

Unknown fields, server-managed state and numeric strings are rejected. New monitors start with health UNKNOWN. Enabled monitors are initially due immediately.

## Checks, incidents and reports

| Method | Path | Result under data |
| --- | --- | --- |
| POST | /monitors/:id/check | Completed check, including failures, HTTP 200 |
| GET | /monitors/:id/history | Paginated checks, newest first |
| GET | /monitors/:id/stats | Lifetime check and incident statistics |
| GET | /incidents | Paginated incidents, newest start first |
| GET | /incidents/:id | Incident with latest failure evidence and durationMs |
| POST | /incidents/:id/analyze | Queue unavailable or failed diagnosis, HTTP 202 |
| GET | /dashboard/stats | Lifetime statistics and current monitor counts |
| GET | /dashboard/trends | Hourly mean responseTimeMs (averageResponseTimeMs) and totalChecks over the last 24 hours, UTC, oldest first, empty hours omitted |

History and incident lists accept page (1–10000, default 1) and limit (1–100, default 20). Results contain items, page, limit and total. Filter incidents with `?status=OPEN` or `?status=RESOLVED`. Invalid filters return 400.

Manual checks require an enabled monitor. Paused monitors return 409 PAUSED. Concurrent checks, edits and confirmed deletion for a busy monitor return 409 MONITOR_BUSY. Retry after completion. All four slots occupied returns 503 CHECK_CAPACITY for a new manual check. The single cron task polls every second, takes up to four earliest due enabled monitors and waits for the batch before selecting more. Busy or excess work stays due. Both check paths set nextCheckAt to completion plus intervalSeconds. Slow batches can delay subsequent checks.

For a complete HTTP response, responseTimeMs includes DNS resolution through body completion. The checker discards chunks as it reads them. TIMEOUT, NETWORK and POLICY attempts have null responseTimeMs. A timeout after headers retains the HTTP status. An exact status match is UP unless latency exceeds latencyThresholdMs (DEGRADED, LATENCY). Mismatches (HTTP), timeouts (TIMEOUT), DNS or connection failures (NETWORK) and blocked destinations (POLICY) are DOWN.

New records store elapsedMs as the actual probe duration, including time waiting for a delayed timeout callback. It can exceed the deadline during host sleep. An overdue probe is a timeout even if its HTTP callback wins a race against the timer. Old incomplete checks and incidents expose their original duration as elapsedMs when serialized. Historical documents remain unchanged.

Each DOWN or DEGRADED observation increments the same OPEN incident. Severity follows the current observed condition. DOWN sets CRITICAL and DEGRADED sets WARNING, even after an earlier CRITICAL observation. UP resolves the incident and preserves its last failure severity. lastObservedAt tracks the last failure. durationMs measures time from first failure to recovery or now. A later failure starts a new incident with a distinct ID and one occurrence.

Statistics include totalChecks, averageResponseTimeMs across complete HTTP responses (including unexpected status codes), uptimePercentage (100 × UP and DEGRADED checks divided by all completed checks), activeIncidents, resolvedIncidents and averageResolvedDurationMs. Totals and uptime include failed attempts. Hourly latency uses the same response-only rule. Buckets with attempts but no completed responses have null latency. Empty counts are zero, unavailable averages and uptime are null. Dashboard totalMonitors includes mutually exclusive up, down, degraded, unknown and paused counts. Pausing retains all historical samples.

## Incident diagnosis

The incident insert sets aiStatus to PENDING when a key is configured, otherwise UNAVAILABLE. Repeated failures update incident evidence without scheduling another request. One worker atomically claims the oldest pending document, sets PROCESSING and writes the outcome to that same document. It never reopens a resolved incident or recreates a deleted one.

GET `/api/incidents/:id` exposes aiStatus, aiRequestedAt, aiStartedAt, aiFinishedAt, aiModel and aiError when applicable. Lifecycle timestamps are UTC. A COMPLETED diagnosis includes the following fields under `data.analysis`.

| Field | Source and interpretation |
| --- | --- |
| observedFacts | String array built locally from the evidence snapshot |
| summary | Generated symptom summary |
| possibleCauses | Generated hypotheses requiring independent confirmation |
| troubleshooting | Suggested human investigation steps |
| prevention | Suggested preventive measures |
| limitations | Model description of uncertainty and missing evidence |

The input contains current monitor configuration (expected status, latency threshold, timeout), last failure status and elapsed time, an allowlisted error category with a locally reconstructed message, occurrence count, severity and up to five checks through lastObservedAt. It excludes raw messages, arbitrary free text, identifiers, URLs, credentials, headers and bodies. The worker validates generated JSON with Zod and constructs observedFacts separately. A diagnosis is a snapshot at processing time. Later observations can change severity or resolve the incident without updating that snapshot. Configuration may have changed since the failure. Render generated content as untrusted plain text. No commands or remediation actions are executed.

POST `/api/incidents/:id/analyze` takes no body. It accepts FAILED or UNAVAILABLE incidents, including resolved ones. A successful response contains `data._id`, `data.aiStatus` (PENDING) and `data.aiRequestedAt`. Poll the detail endpoint for completion.

| HTTP | Meaning |
| --- | --- |
| 400 / 404 | Invalid ID or missing incident |
| 409 | PENDING, PROCESSING or already COMPLETED |
| 429 | One manual request per incident per minute, or global API limit reached |
| 503 | No Gemini key configured |

The single worker polls idle storage every second and waits six seconds after each job. It makes one SDK attempt with a 20-second deadline. Failures record safe codes such as CREDENTIALS, INVALID_REQUEST_OR_KEY, MODEL_UNAVAILABLE, RATE_LIMITED, NETWORK, TIMEOUT, SERVICE_UNAVAILABLE or INVALID_OUTPUT. No automatic provider retries occur. Check configuration and quota before a manual retry. At restart, interrupted PROCESSING jobs become FAILED with INTERRUPTED because a previous call may have been billed. PENDING jobs resume when configured or become UNAVAILABLE without a key. Failed jobs require manual retry.

## Monitoring and analytics limitations

- Run one backend process. The scheduler, per-monitor locks and shared check limit operate within that process.
- Multiple instances can apply observations out of order. The unique index limits open incidents but cannot guarantee which observation sets severity or resolves an incident.
- Uptime measures the share of completed check samples that were available. It does not measure elapsed time in each state.
- Dashboard uptime pools all checks. Monitors checked more often contribute more samples and have greater weight.
- MongoDB references do not enforce foreign keys. The application must maintain relationships and clean up dependent records.
- Check insertion, incident updates and monitor updates are separate, non-transactional writes. An interruption can leave partial results.

## Errors and recovery

Errors use `{"error":{"code":"INVALID_ID","message":"Expected a 24-digit hexadecimal ID"}}`. HTTP 400 covers invalid input, DNS failures, blocked destinations and missing delete confirmation. Missing monitors or routes return 404. Oversized bodies return 413, unsupported encodings 415, and rate limits 429 with Retry-After. Unexpected errors return 500 without database details.

Confirm deletion only after the user approves removing all history. Standalone MongoDB cleanup is non-atomic. The API disables the monitor, deletes matching checks and incidents, then deletes the monitor. After a failure some history may already be gone. Retry the confirmed DELETE if the monitor remains. Check, incident and monitor writes are also separate. A database interruption can leave partial results.

## Destination policy

Creation, URL edits and every probe validate literals or all addresses returned by the system resolver. Any non-public answer blocks the target. DNS failures block saving the URL. Only the exact string `http://127.0.0.1:4100/health` is exempt when both NODE_ENV=development and ALLOW_LOCAL_DEMO=true. See the [demo instructions](../README.md#run-the-local-monitoring-demo).

Axios uses the lookup from `resolveTarget` to pin one approved address while preserving the hostname. Socket reuse, environment proxies and redirects are disabled. A redirect is evaluated as the returned HTTP status.
