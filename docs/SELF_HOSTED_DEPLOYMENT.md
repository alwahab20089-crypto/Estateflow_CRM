# Self-hosted deployment

EstateFlow runs as three Docker Compose services: `mongo` (MongoDB 7, authentication on), `api` and `web` (nginx).
Only `web` is published to the host. MongoDB and the API are reachable only inside the Compose network.

## Prerequisites
- A Linux, macOS or Windows host with Docker Engine 24+ and Docker Compose v2 (`docker compose version`).
- About 2 GB of free memory and 5 GB of disk. Port 8080 free (or choose another with `WEB_PORT`).
- A domain name and HTTPS in front of the app for production (see "HTTPS").
- Node.js is only needed to generate secrets (any other random generator works too).

## Install
1. Get the release files and open a terminal in the project folder.
2. Create your configuration file:
   - Linux/macOS: `cp .env.production.example .env`
   - Windows PowerShell: `Copy-Item .env.production.example .env`
3. Generate four different random values and put them in `.env` as `MONGO_ROOT_PASSWORD`, `MONGO_APP_PASSWORD`,
   `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`:
   `node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"`
   Use only URL-safe characters for the two MongoDB passwords (the generator above does).
4. Set `PUBLIC_URL` to the exact address people will type, for example `https://crm.example.com`.
5. Validate and start:
   ```bash
   docker compose config --quiet
   docker compose up -d --build
   docker compose ps
   ```
   The first start builds the images, which can take several minutes. All three services should become healthy.

`.env` holds your secrets. Never commit it, and keep a copy somewhere safe: it is needed to restore a backup onto a
new server.

## First administrator
Open `PUBLIC_URL` in a browser. A brand-new install shows the setup screen: create the owner account there. Setup
closes as soon as the first account exists; everyone else joins through invitations.

## License
Sign in as the owner and open Settings, License tab, then paste the license key. A new install without a license is
restricted: existing data stays readable and can be exported, but new records cannot be created. If you set
`LICENSE_PUBLIC_KEY` in `.env`, only keys signed by the matching private key are accepted. An expired or missing license
never deletes data and never blocks CSV export or backups.

## Verify
```bash
docker compose ps
curl -fsS http://localhost:8080/healthz
curl -fsS http://localhost:8080/api/v1/health
docker compose exec -T mongo sh /estateflow/verify-auth.sh
```
`verify-auth.sh` must print `ALL CHECKS PASSED`.

## HTTPS
The bundled nginx listens on plain HTTP (port 8080). Put a reverse proxy that terminates HTTPS in front of it.
Example with Caddy (automatic certificates):
```
crm.example.com {
  reverse_proxy localhost:8080
}
```
Set `PUBLIC_URL=https://crm.example.com` and `TRUST_PROXY=2` (your proxy plus the bundled nginx). With an `https`
`PUBLIC_URL` the sign-in cookie is sent with the `Secure` flag. Over plain HTTP the app works, but the cookie is not
protected in transit and the API logs a warning at start-up. The proxy examples are guidance and have not been
tested as part of this release.

## Upgrade
1. Take a backup (see `docs/BACKUP_AND_RESTORE.md`).
2. Replace the project files with the new release, keeping your `.env`.
3. `docker compose up -d --build`
Database, uploads and keyfile live in Docker volumes and survive the rebuild. There is no separate migration step:
the API creates any new database indexes when it starts.

## Installs created before MongoDB authentication existed
If `docker compose up` leaves `mongo` unhealthy with `UserNotFound` in `docker compose logs mongo`, your database
volume predates authentication. Migrate it once:
```bash
docker compose stop mongo
docker run --rm -v estateflow_mongo-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/mongo-data-pre-auth.tgz -C /data .
docker compose start mongo
docker compose exec -T mongo sh /estateflow/enable-auth-existing.sh
docker compose up -d
docker compose exec -T mongo sh /estateflow/verify-auth.sh
```
The first three commands keep a raw copy of the old data. Check that `mongo-data-pre-auth.tgz` is not empty.

## Troubleshooting
| Symptom | Likely cause and fix |
|---|---|
| `api` keeps restarting | Run `docker compose logs api --tail 30`. `Invalid environment configuration` names the bad variable; a JWT secret that looks like a placeholder (starts with `change`, `your`, `example`, `test`, `secret`, `password`, or has few distinct characters) is refused in production. |
| `api` cannot connect to MongoDB | `MONGO_APP_PASSWORD` contains characters that are not URL-safe. Choose a new one, run `docker compose exec -T mongo sh /estateflow/create-app-user.sh`, then `docker compose up -d`. |
| `mongo` unhealthy on first start | Wait up to a few minutes while the replica set initializes; otherwise see the migration section above. |
| Port 27017 or 8080 already in use | Stop the other service, or change `WEB_PORT`. MongoDB is not published. |
| Scripts fail with strange `\r` errors | Windows line endings in a `.sh` file. Run `sed -i 's/\r$//' docker/mongo/*.sh scripts/*.sh`. |
| Very slow builds on Windows | Keep the project inside the WSL filesystem (for example `~/estateflow`), not under `/mnt/c` or `/mnt/d`. |
| Signed out after changing JWT secrets | Expected; everyone signs in again. |

`docker compose down` stops the app and keeps your data. `docker compose down -v` deletes the database and uploads.