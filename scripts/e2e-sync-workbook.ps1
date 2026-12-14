$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
$statusJson = Get-Content 'E2E-Platform-ToDo\status.json' -Raw | ConvertFrom-Json
function BoxToStatus($box) {
  switch ($box) { 'x' { 'Done' } '~' { 'Partial' } default { 'Not started' } }
}
$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false
try {
  $path = (Resolve-Path 'E2E-Platform-ToDo\E2E_Platform_ToDo_Master.xlsx').Path
  $wb = $excel.Workbooks.Open($path)
  $ws = $wb.Worksheets.Item('Master To-Do')
  $updated = 0
  for ($r = 5; $r -le 133; $r++) {
    $id = ([string]$ws.Cells.Item($r, 2).Text).Trim()
    if ($id -match '^T-\d{3}$') {
      $entry = $statusJson.$id
      if ($entry) {
        $ws.Cells.Item($r, 8).Value2 = (BoxToStatus $entry.box)
        $updated++
      }
    }
  }
  Write-Output "workbook rows updated: $updated"
  $wb.Save()
  $wb.Close($true)
} finally {
  $excel.Quit()
}
