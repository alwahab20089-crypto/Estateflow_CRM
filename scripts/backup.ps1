# EstateFlow backup (Windows PowerShell). Usage:  .\scripts\backup.ps1 [-BackupRoot .\backups] [-Quiesce]
# Produces <BackupRoot>\<UTC timestamp>\{mongo.archive.gz, uploads.tgz, SHA256SUMS}. Needs Docker Desktop.
param([string]$BackupRoot = ".\backups", [switch]$Quiesce)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

function Run { & $args[0] $args[1..($args.Length - 1)]; if ($LASTEXITCODE -ne 0) { throw "Command failed: $($args -join ' ')" } }

$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$dir = Join-Path $BackupRoot $stamp
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$dirAbs = (Resolve-Path $dir).Path

if ($Quiesce) { Run docker compose stop api }
try {
  Run docker compose exec -T mongo sh /estateflow/dump.sh
  Run docker compose cp "mongo:/tmp/estateflow.archive" (Join-Path $dirAbs "mongo.archive.gz")
  Run docker compose exec -T mongo rm -f /tmp/estateflow.archive

  Run docker run --rm -v "estateflow_uploads:/data:ro" -v "${dirAbs}:/backup" alpine tar czf /backup/uploads.tgz -C /data .
  Run docker run --rm -v "${dirAbs}:/backup:ro" alpine tar tzf /backup/uploads.tgz | Out-Null  # must be readable

  $sums = Get-ChildItem $dirAbs -File | Where-Object { $_.Name -in "mongo.archive.gz", "uploads.tgz" } |
    ForEach-Object { "{0}  {1}" -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name }
  [System.IO.File]::WriteAllText((Join-Path $dirAbs "SHA256SUMS"), (($sums -join "`n") + "`n"))
  Write-Host "Backup written to $dirAbs"
}
finally { if ($Quiesce) { docker compose start api } }