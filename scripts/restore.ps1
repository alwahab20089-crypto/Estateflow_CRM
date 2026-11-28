# EstateFlow restore (Windows PowerShell). Usage:  .\scripts\restore.ps1 -BackupDir .\backups\<timestamp> -Yes
# REPLACES the current database and uploaded files with the backup. The API is stopped during the restore.
param([Parameter(Mandatory)][string]$BackupDir, [switch]$Yes)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

function Run { & $args[0] $args[1..($args.Length - 1)]; if ($LASTEXITCODE -ne 0) { throw "Command failed: $($args -join ' ')" } }

if (-not $Yes) { throw "Refusing to overwrite data without -Yes" }
$src = (Resolve-Path $BackupDir).Path

# Refuse a damaged or altered backup.
foreach ($line in Get-Content (Join-Path $src "SHA256SUMS")) {
  $hash, $name = $line -split "\s+", 2
  $actual = (Get-FileHash (Join-Path $src $name) -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $hash) { throw "Checksum mismatch for $name" }
}

Run docker compose stop api
try {
  Run docker compose cp (Join-Path $src "mongo.archive.gz") "mongo:/tmp/estateflow.archive"
  Run docker compose exec -T mongo sh /estateflow/restore-db.sh
  Run docker run --rm -v "estateflow_uploads:/data" -v "${src}:/backup:ro" alpine sh -c "find /data -mindepth 1 -delete && tar xzf /backup/uploads.tgz -C /data"
  Write-Host "Restore complete."
}
finally { docker compose start api }