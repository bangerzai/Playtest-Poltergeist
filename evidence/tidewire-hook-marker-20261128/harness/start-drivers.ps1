# Start one test driver per build. Same launch as the 26 November study, on two new ports.
param([Parameter(Mandatory)][string]$ControlGame,[Parameter(Mandatory)][string]$TreatmentGame)
$ErrorActionPreference='Stop'
$study=$PSScriptRoot
$ports=4393,4394
foreach ($port in $ports) { if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port already bound" } }
if (-not $env:TIDEWIRE_PLAYWRIGHT) { $env:TIDEWIRE_PLAYWRIGHT=($env:USERPROFILE -replace '\\','/')+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.mjs' }
$env:TIDEWIRE_CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:TOUCH_CAPTURE_ROOT=Join-Path $study 'sessions'
$roots=@($ControlGame,$TreatmentGame)
for ($i=0; $i -lt $ports.Count; $i++) {
  if (!(Test-Path (Join-Path $roots[$i] 'index.html'))) { throw "No game at $($roots[$i])" }
  $env:TIDEWIRE_PERSONA_PORT=[string]$ports[$i]
  $env:TOUCH_BUILD_ROOT=$roots[$i]
  $p=Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'facilitator.mjs' -WorkingDirectory $study -RedirectStandardOutput (Join-Path $study ("driver-"+$ports[$i]+".out")) -RedirectStandardError (Join-Path $study ("driver-"+$ports[$i]+".err")) -WindowStyle Hidden -PassThru
  [pscustomobject]@{port=$ports[$i];pid=$p.Id;game=$roots[$i]}
}
