# Start several players at once, detached, then wait until every one has exited.
param([Parameter(Mandatory)][string[]]$Players)
$ErrorActionPreference='Stop'
$study=$PSScriptRoot
$started=foreach ($name in $Players) {
  if (Test-Path (Join-Path $study "player-$name.log")) { throw "$name has already run" }
  Start-Process -FilePath (Get-Command pwsh.exe).Source -ArgumentList '-NoProfile','-File',(Join-Path $study 'run-player.ps1'),'-Player',$name -WorkingDirectory $study -WindowStyle Hidden -PassThru
  Start-Sleep -Seconds 4
}
$started | Wait-Process -Timeout 3300 -ErrorAction SilentlyContinue
foreach ($name in $Players) {
  $final=Join-Path $study "player-$name-final.txt"
  $finish=Join-Path $study "finish-$name.txt"
  "$name final=$(Test-Path $final) finish=$(Test-Path $finish)"
}
