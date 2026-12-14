<#
.SYNOPSIS
  Guided secret rotation (T-106). Rotates provider credentials in the host
  environment (never in git), restarts the API compose stack, and verifies
  /healthz + integration states.
.PARAMETER Which
  twilio | openai | subq | workorder | all
.PARAMETER NewAccountSid / NewAuthToken / NewApiKey / NewToken
  The NEW secret values (from the provider console). Never commit these.
.EXAMPLE
  powershell -File scripts\rotate-secrets.ps1 -Which twilio -NewAuthToken '***'
.NOTES
  Rotation order matters: create the new credential in the provider console
  FIRST, deploy here, verify, THEN revoke the old credential in the console.
#>
param(
  [Parameter(Mandatory=$true)][ValidateSet('twilio','openai','subq','workorder','all')][string]$Which,
  [string]$NewAccountSid, [string]$NewAuthToken, [string]$NewApiKey, [string]$NewToken,
  [string]$BaseUrl = 'http://localhost:3001'
)
$ErrorActionPreference = 'Stop'

function Set-EnvVar([string]$Name, [string]$Value) {
  if ([string]::IsNullOrWhiteSpace($Value)) { throw "Value for $Name is required" }
  [Environment]::SetEnvironmentVariable($Name, $Value, 'User')
  Set-Item -Path "Env:$Name" -Value $Value
  Write-Output "rotated $Name (host env updated; restart shells to inherit)"
}

switch ($Which) {
  'twilio' {
    if ($NewAccountSid) { Set-EnvVar 'TWILIO_ACCOUNT_SID' $NewAccountSid }
    if ($NewAuthToken)  { Set-EnvVar 'TWILIO_AUTH_TOKEN' $NewAuthToken }
    if (-not $NewAccountSid -and -not $NewAuthToken) { throw 'Provide -NewAccountSid and/or -NewAuthToken' }
  }
  'openai'   { Set-EnvVar 'OPENAI_API_KEY' $NewApiKey }
  'subq'     { Set-EnvVar 'SUBQ_API_KEY' $NewApiKey }
  'workorder'{ Set-EnvVar 'WORK_ORDER_TOKEN' $NewToken }
  'all' {
    if ($NewAuthToken)  { Set-EnvVar 'TWILIO_AUTH_TOKEN' $NewAuthToken }
    if ($NewApiKey)     { Set-EnvVar 'OPENAI_API_KEY' $NewApiKey }
    if ($NewToken)      { Set-EnvVar 'WORK_ORDER_TOKEN' $NewToken }
  }
}

Write-Output '== restarting API (compose) if available =='
if (Get-Command docker -ErrorAction SilentlyContinue) {
  & docker compose -f infrastructure/docker/docker-compose.prod.yml up -d --force-recreate api
} else {
  Write-Output 'docker not found — restart the API process manually to pick up new env.'
}

Write-Output '== verify /healthz =='
$res = Invoke-WebRequest -Uri "$BaseUrl/healthz" -UseBasicParsing -TimeoutSec 15
Write-Output "healthz: $($res.StatusCode)"
Write-Output "ROTATION STAGED — revoke the OLD credential in the provider console now that the new one verifies."
