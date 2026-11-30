# Production readiness

This is an honest status, not a certification. EstateFlow has not been externally penetration-tested.

## Verified by tests or by running it (Nov 28, 2026)

- API tests: 211 passing. Web tests: 170 passing. API typecheck, API lint and web typecheck clean.
- Dependency audit of production dependencies: 0 vulnerabilities.
- Docker images build; `docker compose config` validates.
- MongoDB authentication enforced: anonymous and wrong-password access denied, application user limited to its own database, replica set primary. Checked with `verify-auth.sh` on both a fresh volume and a migrated existing volume.
- Backup and restore round trip with authentication on, run by the maintainer.

## Implemented, covered by automated checks

- Production start-up refuses weak or placeholder JWT secrets and invalid configuration.
- Refresh cookie: HttpOnly, SameSite=Strict, `Secure` when `PUBLIC_URL` is https.
- Request validation, operator-injection rejection, 100 kb body limit, CORS allowlist, CSRF header checks.
- Health endpoint reveals no environment details.
- Images only under `/uploads`; directory listing and traversal blocked.
- CSV export and backups never depend on the license.

## Implemented, not independently verified

- HTTPS reverse proxy guidance (not tested in this release).
- The CI workflow itself (written and linted, first run on GitHub pending).
- Graceful shutdown and failure handling in `server.ts` (reviewed, no dedicated test).
- The browser end-to-end journey in `e2e/` (written and type-checked; first run pending).

## Not implemented

- Load tests; container image scanning.
- Signed or authenticated image URLs: anyone with an image URL can open it (see `docs/SECURITY.md`).
- TLS between containers; encrypted backups; automatic backup scheduling and off-site copies.
- Shared rate-limit storage for multiple API instances (counters are in memory; one API process is supported).

## Known issues

- Two simultaneous first-run registrations could both pass the "no users yet" check.
- Automations run inside the reminder scheduler; setting `REMINDER_SCHEDULER_ENABLED=false` also stops automations.
- The license screens still list "CSV export" as a license feature although export is no longer gated.
- Settings, Team shows demo data and has no working invitation flow; members cannot be invited through the product.

## Before going live

HTTPS in front of the app, `.env` backed up, scheduled off-server backups, a tested restore, and an owner account with a strong password.