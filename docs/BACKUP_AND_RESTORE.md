# Backup and restore

## What is backed up
A backup folder contains:
- `mongo.archive.gz`: the application database (all CRM data, users, the license record, audit logs).
- `uploads.tgz`: uploaded property images.
- `SHA256SUMS`: checksums, checked before every restore.

Not included: your `.env` file and the MongoDB administrator account. Keep `.env` safe separately. To restore onto a
new server, install first with the same `.env`, then restore.

## Back up
Run from the project folder, with the stack running.

Windows PowerShell:
```powershell
.\scripts\backup.ps1
```
Linux, macOS or WSL:
```bash
sh scripts/backup.sh
```
Output goes to `backups/<UTC timestamp>/`. Pass a different folder as the argument (`-BackupRoot` in PowerShell).

During the backup the database dump is read back to prove it is valid, and the uploads archive is listed to prove it
is readable. A failure stops the script with an error.

The database and the images are copied one after the other. For a strictly consistent pair, stop the API while the
backup runs: `.\scripts\backup.ps1 -Quiesce` or `QUIESCE=1 sh scripts/backup.sh`.

Keep copies outside the server (another machine or object storage). A backup on the same disk does not protect against
disk loss. Run backups on a schedule with your operating system's scheduler.

## Restore
This replaces the current database and images with the backup. The API is stopped while it runs and started again after.

Windows PowerShell:
```powershell
.\scripts\restore.ps1 -BackupDir .\backups\<timestamp> -Yes
```
Linux, macOS or WSL:
```bash
sh scripts/restore.sh backups/<timestamp> --yes
```
The script checks `SHA256SUMS` first and refuses a damaged backup. The `--yes` / `-Yes` flag is required.

## Recovery scenarios
- **Deleted something by mistake:** restore the latest backup from before the deletion. Everything created after that
  backup is replaced, so export recent work first (CSV reports) if needed.
- **A container failed or was recreated:** nothing to restore. Data lives in the `mongo-data` and `uploads` volumes,
  which survive `docker compose up -d` and rebuilds.
- **The server is lost:** install on a new server with the same `.env`, then restore a backup.
- **Data from before authentication was added:** see the migration section of `docs/SELF_HOSTED_DEPLOYMENT.md`.

## Testing your backups
Restore into a test installation now and then. A backup you have never restored is not proven. The CI workflow runs a
backup and restore round trip on a throw-away stack on every push (see `docs/CI_CD.md`).

## Limits
- The scripts assume the Compose project name `estateflow` (set in `docker-compose.yml`) and the volume
  `estateflow_uploads`. If you run Compose with another project name (`-p`), they will not find the volume.
- There is no built-in scheduler, encryption or off-site upload. Backups are not encrypted; protect the folder.