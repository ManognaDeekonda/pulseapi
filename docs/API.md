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
| GET | /dashboard/stats | Lifetime statistics and current monitor counts |
| GET | /dashboard/trends | Hourly mean responseTimeMs (averageResponseTimeMs) and totalChecks over the last 24 hours, UTC, oldest first, empty hours omitted |

History and incident lists accept page (1–10000, default 1) and limit (1–100, default 20). Results contain items, page, limit and total. Filter incidents with `?status=OPEN` or `?status=RESOLVED`. Invalid filters return 400.

Manual checks require an enabled monitor. Paused monitors return 409 PAUSED. Concurrent checks, edits and confirmed deletion for a busy monitor return 409 MONITOR_BUSY. Retry after completion. All four slots occupied returns 503 CHECK_CAPACITY for a new manual check. The single cron task polls every second, takes up to four earliest due enabled monitors and waits for the batch before selecting more. Busy or excess work stays due. Both check paths set nextCheckAt to completion plus intervalSeconds. Slow batches can delay subsequent checks.

Response time includes DNS resolution and reading the response body through completion or failure. The checker discards chunks as it reads them. A timeout after headers is DOWN/TIMEOUT and retains the HTTP status. An exact status match is UP unless latency exceeds latencyThresholdMs (DEGRADED, LATENCY). Mismatches (HTTP), timeouts (TIMEOUT), DNS or connection failures (NETWORK) and blocked destinations (POLICY) are DOWN. A missing status means no HTTP response was observed.

DOWN and DEGRADED observations increment one OPEN incident and update severity to CRITICAL or WARNING respectively. UP resolves it. lastObservedAt tracks the last failure. durationMs measures time from first failure to recovery or now. A later failure starts a new incident.

Statistics include totalChecks, averageResponseTimeMs across all completed checks, uptimePercentage (100 × UP and DEGRADED checks divided by all completed checks), activeIncidents, resolvedIncidents and averageResolvedDurationMs. Empty counts are zero, unavailable averages and uptime are null. Dashboard totalMonitors includes mutually exclusive up, down, degraded, unknown and paused counts. Pausing retains all historical samples.

## Errors and recovery

Errors use `{"error":{"code":"INVALID_ID","message":"Expected a 24-digit hexadecimal ID"}}`. HTTP 400 covers invalid input, DNS failures, blocked destinations and missing delete confirmation. Missing monitors or routes return 404. Oversized bodies return 413, unsupported encodings 415, and rate limits 429 with Retry-After. Unexpected errors return 500 without database details.

Confirm deletion only after the user approves removing all history. Standalone MongoDB cleanup is non-atomic. The API disables the monitor, deletes matching checks and incidents, then deletes the monitor. After a failure some history may already be gone. Retry the confirmed DELETE if the monitor remains. Check, incident and monitor writes are also separate. A database interruption can leave partial results.

## Destination policy

Creation, URL edits and every probe validate literals or all addresses returned by the system resolver. Any non-public answer blocks the target. DNS failures block saving the URL. Only the exact string `http://127.0.0.1:4100/health` is exempt when both NODE_ENV=development and ALLOW_LOCAL_DEMO=true. See the [demo instructions](../README.md#run-the-local-monitoring-demo).

Axios uses the lookup from `resolveTarget` to pin one approved address while preserving the hostname. Socket reuse, environment proxies and redirects are disabled. A redirect is evaluated as the returned HTTP status.
