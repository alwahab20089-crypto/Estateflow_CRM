#!/bin/sh
# EstateFlow backup (Linux/macOS). Usage:  sh scripts/backup.sh [backup-root]      Strict consistency: QUIESCE=1 sh scripts/backup.sh
# Produces <backup-root>/<UTC timestamp>/{mongo.archive.gz,uploads.tgz,SHA256SUMS}. Run from anywhere; needs Docker.
set -eu
cd "$(dirname "$0")/.."

ROOT="${1:-./backups}"
DIR="$ROOT/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$DIR"
DIR_ABS="$(cd "$DIR" && pwd)"

if [ "${QUIESCE:-0}" = "1" ]; then docker compose stop api; trap 'docker compose start api' EXIT; fi

docker compose exec -T mongo sh /estateflow/dump.sh
docker compose cp mongo:/tmp/estateflow.archive "$DIR/mongo.archive.gz"
docker compose exec -T mongo rm -f /tmp/estateflow.archive

docker run --rm -v estateflow_uploads:/data:ro -v "$DIR_ABS":/backup alpine tar czf /backup/uploads.tgz -C /data .
tar tzf "$DIR/uploads.tgz" >/dev/null   # the archive must be readable

( cd "$DIR" && sha256sum mongo.archive.gz uploads.tgz > SHA256SUMS )
echo "Backup written to $DIR"