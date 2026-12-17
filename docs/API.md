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

Unknown fields, server-managed state and numeric strings are rejected. New monitors start with health UNKNOWN. Phase 2 makes no outbound HTTP checks.

## Errors and recovery

Errors use `{"error":{"code":"INVALID_ID","message":"Expected a 24-digit hexadecimal ID"}}`. HTTP 400 covers invalid input, DNS failures, blocked destinations and missing delete confirmation. Missing monitors or routes return 404. Oversized bodies return 413, unsupported encodings 415, and rate limits 429 with Retry-After. Unexpected errors return 500 without database details.

Confirm deletion only after the user approves removing all history. Standalone MongoDB cleanup is non-atomic. The API disables the monitor, deletes matching checks and incidents, then deletes the monitor. After a failure some history may already be gone. Retry the confirmed DELETE if the monitor remains. Coordinate future check writers with deletion before introducing concurrent checks.

## Destination policy

Creation and URL edits validate literals or all addresses returned by the system resolver. Any non-public answer blocks the target. DNS failures block saving the URL. Local demo targets have no exception in Phase 2.

For future checks, call `resolveTarget` from `server/src/services/target.js` immediately before every connection. Pass its URL and options together to native Node HTTP or HTTPS. The lookup pins one approved address while preserving the original hostname and disabling socket reuse. Never use a proxy, automatically follow redirects or cache the approval. Reject redirects or separately validate and pin each new destination.
