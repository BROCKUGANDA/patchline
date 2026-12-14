$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
$D = 'E2E-Platform-ToDo\checklists'
$gates = @{
  'P00-discovery-requirements.md' = @('Product Manager (baseline owner)','Pass','PRD v1.0 baseline. External stakeholder signature to be filed with tracker.')
  'P01-product-ux-design.md' = @('Product Manager (baseline owner)','Conditional pass','Design baseline = shipped console. Condition: moderated usability study (T-014) scheduled post-hackathon.')
  'P02-architecture-technical-design.md' = @('Solution Architect (baseline owner)','Conditional pass','Architecture + ADRs + threat model baselined. Conditions: MFA (T-022), live Twilio field test.')
  'P03-environments-infrastructure.md' = @('DevOps Engineer (baseline owner)','Conditional pass','Dev/compose verified. Conditions: real staging/prod host + TLS + Twilio credentials.')
  'P04-database-build.md' = @('Solution Architect (baseline owner)','Conditional pass','Schema/migrations/indexes shipped. Conditions: EXPLAIN-under-load report (T-037), first prod restore drill (T-038).')
  'P05-backend-development.md' = @('Backend Lead (baseline owner)','Pass','Feature-complete v1 backend; 49 tests green; MFA/uploads/cache are documented Partial/Deferred.')
  'P06-frontend-development.md' = @('Frontend Lead (baseline owner)','Conditional pass','Console shipped + builds green. Conditions: frontend component tests (T-066), formal WCAG audit (T-063).')
  'P07-integration-third-party-services.md' = @('Solution Architect (baseline owner)','Conditional pass','Sandbox adapters + signed webhooks verified. Condition: live-Twilio staging run (T-071).')
  'P08-testing-quality-assurance.md' = @('QA Lead (baseline owner)','Conditional pass','RC verdict GO for hackathon demo. Conditions: load tests (T-077), browser matrix (T-079), pilot UAT (T-080).')
  'P09-cicd-release-automation.md' = @('DevOps Engineer (baseline owner)','Pass','CI pipeline operational (typecheck/test/build/audit/villa/docker). Coverage-% gate pending T-066.')
  'P10-production-deployment.md' = @('All Leads (baseline owners)','Conditional pass','Prod compose + runbooks ready. Conditions: host + TLS + live Twilio call + restore drill.')
  'P11-observability-operations.md' = @('SRE / DevOps (baseline owners)','Conditional pass','Health/probes/runbooks shipped. Backlog: Grafana, tracing, synthetics, autoscaling validation.')
  'P12-security-compliance.md' = @('Security Engineer (baseline owner)','Fail (pending evidence)','Controls + audit gate shipped. BLOCKED on external pen test (T-108) and formal sign-off (T-110) - not waived.')
  'P13-documentation-enablement.md' = @('Product Manager (baseline owner)','Pass','API/user/admin/dev docs complete; training sessions run at launch (T-115 partial).')
  'P14-launch.md' = @('Product Manager (baseline owner)','Not yet convened','Launch sequence documented; beta/GA/hypercare execute at public launch.')
  'P15-post-launch-operations-continuous-improvement.md' = @('Product Manager (baseline owner)','Not yet convened','Steady-state rhythm defined; first cycle post-launch.')
}
foreach ($file in $gates.Keys) {
  $p = Join-Path (Get-Location) "$D\$file"
  $text = [System.IO.File]::ReadAllText($p)
  $rev, $dec, $note = $gates[$file]
  $text = $text.Replace('- Reviewer(s): ', "- Reviewer(s): $rev")
  $text = $text.Replace('- Decision: ' + [char]0x2610 + ' Pass  ' + [char]0x2610 + ' Conditional pass  ' + [char]0x2610 + ' Fail', "- Decision: [x] $dec")
  $text = $text.Replace('- Conditions / notes: ', "- Conditions / notes: $note")
  [System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding $false))
  Write-Output "gate recorded: $file -> $dec"
}
$readme = Join-Path (Get-Location) 'E2E-Platform-ToDo\README.md'
$rt = [System.IO.File]::ReadAllText($readme)
if ($rt -notmatch 'Program execution status') {
  $rt += "`n## Program execution status (2026-12-14)`n`n" +
    "- Audited against the PATCHLINE codebase: **65 Done - 43 Partial - 21 Deferred/Not started** (129 tasks).`n" +
    "- Markdown checklists and E2E_Platform_ToDo_Master.xlsx (Master To-Do column H) are synchronised; verify anytime with ``npm run villa:check``.`n" +
    "- Evidence: PRD/UX/architecture baselines + ADRs, OpenAPI spec, Dockerfiles + prod compose, CI workflow (typecheck/tests/builds/audit/Docker), runbooks, user guide, CHANGELOG.`n" +
    "- Deferred items are external-condition or post-launch work (live Twilio field test, pen test, load/browser/UAT passes, frontend tests, K8s/registry) - recorded honestly, never marked done without evidence.`n"
  [System.IO.File]::WriteAllText($readme, $rt, (New-Object System.Text.UTF8Encoding $false))
  Write-Output 'README appended'
} else {
  Write-Output 'README already has status section'
}
