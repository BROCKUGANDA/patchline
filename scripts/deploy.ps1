<#
.SYNOPSIS
  Blue-green style deploy (T-085/T-092/T-095). Builds tagged images, flips the
  compose stack to the new tag, runs smoke, and rolls back to the previous tag
  on failure. Single-host approximation of blue-green (see runbook).
.PARAMETER Version
  Image tag to deploy, e.g. v1.2.0 (default: git short sha).
.PARAMETER BaseUrl
  Public API base URL for smoke checks.
.EXAMPLE
  powershell -File scripts\deploy.ps1 -Version v1.2.0
#>
param(
  [string]$Version = '',
  [string]$BaseUrl = 'http://localhost:3001'
)
$ErrorActionPreference = 'Stop'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'docker not found on PATH — deploy requires Docker (see docs/operations/release-and-rollback.md)'
}
if (-not $Version) {
  $Version = (git rev-parse --short HEAD).Trim()
  if (-not $Version) { $Version = 'dev' }
}
$prevTagFile = '.tmp\last-deploy-tag.txt'
$prevVersion = if (Test-Path $prevTagFile) { (Get-Content $prevTagFile -Raw).Trim() } else { '' }

Write-Output "== building images tag=$Version =="
& docker build -f infrastructure/docker/Dockerfile.api -t "patchline-api:$Version" .
if ($LASTEXITCODE -ne 0) { throw 'api image build failed' }
& docker build -f infrastructure/docker/Dockerfile.web -t "patchline-web:$Version" --build-arg NEXT_PUBLIC_API_URL=$BaseUrl .
if ($LASTEXITCODE -ne 0) { throw 'web image build failed' }

Write-Output "== pre-deploy backup reminder: run scripts\\backup-restore.ps1 first =="
Write-Output "== migrating + flipping stack to $Version =="
$env:PATCHLINE_IMAGE_TAG = $Version
& docker compose -f infrastructure/docker/docker-compose.prod.yml up -d --force-recreate
if ($LASTEXITCODE -ne 0) { throw 'compose up failed' }

Write-Output "== smoke =="
& node scripts/smoke.mjs $BaseUrl
if ($LASTEXITCODE -ne 0) {
  Write-Warning "SMOKE FAILED on $Version"
  if ($prevVersion) {
    Write-Output "== ROLLBACK to $prevVersion =="
    $env:PATCHLINE_IMAGE_TAG = $prevVersion
    & docker compose -f infrastructure/docker/docker-compose.prod.yml up -d --force-recreate
    Write-Output "rolled back. Investigate before re-deploying $Version."
  } else {
    Write-Output 'no previous tag recorded — manual rollback required (see runbook).'
  }
  exit 1
}

New-Item -ItemType Directory -Force -Path '.tmp' | Out-Null
$Version | Out-File $prevTagFile -Encoding ascii
Write-Output "DEPLOY OK: $Version (previous: $prevVersion)"
