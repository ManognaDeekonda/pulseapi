# PulseAPI

A local MERN application for tracking API availability, latency and incident recovery. Phase 1 provides a connection screen, readiness API and database schemas. See [the development plan](DEVELOPMENT_PLAN.md) for remaining work.

Phase 2 adds the [monitor management API](docs/API.md). It works with standalone local MongoDB and needs no Gemini key.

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

PORT and VITE_API_URL must agree. CLIENT_ORIGIN should match the Vite origin. Leave GEMINI_API_KEY and GEMINI_MODEL blank for now. ALLOW_LOCAL_DEMO defaults to false and can only take effect in development. Monitoring, demo and AI support are planned in later phases.

If MongoDB is not installed, run `npm.cmd run db` first in a separate terminal. Leave it running while developing. This optional launcher downloads MongoDB on first use (about 600 MB on Windows) and keeps development data in the ignored .local-db folder. It requires port 27017 to be free.

## Checks

- `npm.cmd run build` compiles the client.
- `npm.cmd test` runs Vitest and Supertest against a temporary MongoDB process. The first run needs internet access for a MongoDB binary. Tests ignore the application database URI.

## Design

The React client calls Express over HTTP. Mongoose manages monitors, checkResults and incidents. Health and scheduling are independent. Checks are indexed by monitor and time. A partial unique index limits open incidents to one per monitor. Duration is calculated from timestamps. Confirmed deletion removes associated checks and incidents before removing the monitor.

This unauthenticated project is intended for one localhost backend. Keep it off the public internet. URL format validation alone does not establish network safety. Outbound monitoring will require the Phase 2 network policy.

