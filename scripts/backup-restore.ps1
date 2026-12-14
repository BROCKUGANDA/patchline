<#
.SYNOPSIS
  Backup + restore drill (T-038/T-103). Logical pg_dump backup, restore into a
  scratch database, verify row counts, optionally drop the scratch DB.
.PARAMETER DatabaseUrl
  e.g. postgres://user:pass@host:5432/patchline
.PARAMETER ScratchDatabase
  Scratch DB name for the drill (created if missing). Default: patchline_restore_drill
.PARAMETER KeepScratch
  Leave the scratch DB in place after verification.
.EXAMPLE
  powershell -File scripts\backup-restore.ps1 -DatabaseUrl $env:DATABASE_URL
.NOTES
  Requires pg_dump/pg_restore/psql on PATH. For PGlite (local dev), back up by
  copying the data directory instead (see docs/operations/data-and-backups.md).
#>
param(
  [Parameter(Mandatory=$true)][string]$DatabaseUrl,
  [string]$ScratchDatabase = 'patchline_restore_drill',
  [switch]$KeepScratch
)
$ErrorActionPreference = 'Stop'

foreach ($tool in @('pg_dump','pg_restore','psql')) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "Required tool not found on PATH: $tool"
  }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir = Join-Path (Get-Location) 'backups'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$dump = Join-Path $backupDir "patchline-$stamp.dump"

Write-Output "== dump -> $dump"
& pg_dump $DatabaseUrl -Fc -f $dump
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed ($LASTEXITCODE)" }
Write-Output "dump size: $((Get-Item $dump).Length) bytes"

# Scratch connection string: swap db name in the URL path.
$scratchUrl = $DatabaseUrl -replace '/[^/?]+(\?|$)', "/$ScratchDatabase`$1"
if ($scratchUrl -eq $DatabaseUrl) { $scratchUrl = "$($DatabaseUrl.TrimEnd('/'))/$ScratchDatabase" }

Write-Output "== ensure scratch db exists: $ScratchDatabase"
& psql $DatabaseUrl -c "CREATE DATABASE `"$ScratchDatabase`"" 2>$null | Out-Null

Write-Output "== restore into scratch"
& pg_restore -d $scratchUrl --clean --if-exists $dump
if ($LASTEXITCODE -ne 0) { throw "pg_restore failed ($LASTEXITCODE)" }

Write-Output "== verify counts (source vs scratch)"
$srcCount = (& psql $DatabaseUrl -t -A -c "SELECT count(*) FROM incidents").Trim()
$dstCount = (& psql $ScratchUrl -t -A -c "SELECT count(*) FROM incidents").Trim()
Write-Output "incidents source=$srcCount scratch=$dstCount"
if ($srcCount -ne $dstCount) { throw "Row count mismatch: $srcCount vs $dstCount" }

if (-not $KeepScratch) {
  Write-Output "== drop scratch db"
  & psql $DatabaseUrl -c "DROP DATABASE `"$ScratchDatabase`"" | Out-Null
}
Write-Output "BACKUP+RESTORE DRILL OK (dump kept at $dump)"
