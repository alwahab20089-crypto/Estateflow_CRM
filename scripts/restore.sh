#!/bin/sh
# EstateFlow restore (Linux/macOS). Usage:  sh scripts/restore.sh <backup-dir> --yes
# REPLACES the current database and uploaded files with the backup. The API is stopped during the restore.
set -eu
cd "$(dirname "$0")/.."

SRC="${1:?Usage: sh scripts/restore.sh <backup-dir> --yes}"
[ "${2:-}" = "--yes" ] || { echo "Refusing to overwrite data without --yes"; exit 1; }
SRC_ABS="$(cd "$SRC" && pwd)"

( cd "$SRC_ABS" && sha256sum -c SHA256SUMS )   # refuse a damaged or altered backup

docker compose stop api
docker compose cp "$SRC_ABS/mongo.archive.gz" mongo:/tmp/estateflow.archive
docker compose exec -T mongo sh /estateflow/restore-db.sh

docker run --rm -v estateflow_uploads:/data -v "$SRC_ABS":/backup:ro alpine \
  sh -c 'find /data -mindepth 1 -delete && tar xzf /backup/uploads.tgz -C /data'

docker compose start api
echo "Restore complete."