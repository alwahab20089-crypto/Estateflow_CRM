# Testing

## Prerequisites
- Node.js 22 (20 or newer works) and `npm ci` run once at the repository root.
- Docker, for the MongoDB the API tests need. The tests use transactions, so MongoDB must be a replica set.

```bash
docker compose -f docker/docker-compose.dev.yml up -d
```

## Commands (run from the repository root)
| Purpose | Command |
|---|---|
| API typecheck | `npm run typecheck:api` |
| API lint | `npm run lint:api` |
| Web typecheck | `npm run typecheck:web` |
| Web lint | `npm run lint:web` |
| API tests | `npm run test:api` |
| Web tests | `npm run test:web` |
| Production builds | `npm run build:api` and `npm run build:web` |
| Dependency audit | `npm audit --omit=dev --audit-level=high` |

Run one API test file: `npm run test -w apps/api -- tests/hardening.test.ts`.

## How the API tests work
- They call the real Express app through supertest against a real MongoDB. Nothing in MongoDB is mocked.
- `apps/api/tests/setup.ts` sets all required environment variables itself, so no `.env` file is needed.
- The database comes from `MONGODB_TEST_URI` (default `mongodb://127.0.0.1:27017/estateflow_test`). The name must
  end in `_test` or the run refuses to start. Each Vitest worker gets its own database (`estateflow_w<N>_test`), and
  every collection is wiped after each test. Never point `MONGODB_TEST_URI` at real data.
- Most tests run with unlimited license entitlements. `licensing.test.ts` and `export-portability.test.ts` use the
  real license logic.
- Speed depends on the database. Against a remote database (every query roughly 120 ms) the full run took about 35
  minutes. Against a local MongoDB it is much faster.

## What the tests cover
**API (17 files):** authentication (register, login, logout, refresh rotation and reuse detection, password reset,
expired and invalid tokens), role permissions, organization isolation, leads and lead-to-contact conversion,
contacts, properties and image upload validation, deals and pipeline rules, tasks, reminders and notifications,
analytics, reports and CSV export (including formula-injection protection), automations and their engine,
licensing (valid, invalid, tampered, expired, grace period, replacement, deactivation), CSV export without a
license, and security hardening (cookie flags, operator injection, body limits, static uploads, CSRF, health).

**Web (30 files):** setup flow, leads, contacts, properties, pipeline, tasks, calendar, analytics, reports,
notifications, automation builder and history, license settings and banner, notification preferences. They cover
form validation, loading, empty and error states, successful operations, permission-based UI and double-submit
protection. The API is mocked; no network is used. Asynchronous waits are allowed up to 5 seconds so slow machines
do not fail on first render.

## Not covered
- Browser end-to-end tests (Playwright). They are not written yet.
- Automated accessibility audits; accessibility is only exercised through role- and label-based queries.
- Load and performance tests.
- No coverage threshold is enforced.

## Last recorded results (Nov 28, 2026, maintainer machine)
API: 17 files, 211 tests passed. Web: 30 files, 170 tests passed. `npm audit --omit=dev`: 0 vulnerabilities.
Re-run the commands above to refresh these numbers; they are not updated automatically.