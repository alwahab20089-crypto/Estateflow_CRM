# CI/CD

The workflow is `.github/workflows/ci.yml`. It runs on pushes to `main` and on pull requests. It does not deploy anything and uses no repository secrets; the Docker job generates throw-away credentials while it runs.

## Jobs

| Job | What it does |
|---|---|
| `quality` | `npm ci`, API and web typecheck, API and web lint |
| `api-tests` | Starts MongoDB 7 as a replica set, runs `npm run test:api` |
| `web-tests` | Runs `npm run test:web` |
| `build` | `npm run build:api` and `npm run build:web` |
| `audit` | `npm audit --omit=dev --audit-level=high` (production dependencies, all workspaces) |
| `docker` | Builds a throw-away `.env`, validates Compose, builds the images, starts the stack and waits for it to be healthy, checks MongoDB authentication (`verify-auth.sh`), checks the health endpoints through the web container, runs a backup and restore round trip, prints logs on failure, then removes everything |
| `e2e` | Installs Playwright and Chromium, then runs `sh e2e/run.sh`: a throw-away stack with generated secrets and license key, the browser journey, and teardown. Uploads the report if it fails |

Jobs run in parallel. Node and npm downloads are cached with `actions/setup-node`. Runs for the same branch cancel older runs. Actions are pinned by version tag (`@v4`).

## Running the same checks locally

See `docs/TESTING.md` for the test commands. For the Docker job: create a `.env` (see `docs/SELF_HOSTED_DEPLOYMENT.md`), then `docker compose config --quiet`, `docker compose build`, `docker compose up -d --wait`, and `docker compose exec -T mongo sh /estateflow/verify-auth.sh`.

## Not included

- Container image vulnerability scanning.
- A code formatting check (Prettier is only configured for Markdown and JSON, and is not enforced).
- Deployment. Releases are installed by the customer following `docs/SELF_HOSTED_DEPLOYMENT.md`.
