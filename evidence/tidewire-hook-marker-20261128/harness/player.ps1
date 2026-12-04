param([Parameter(Mandatory)][ValidateSet('moss','tarn','vale','pike','rill','sedge','alder','birch','cairn','dune','esker','fell','check')][string]$Player,[Parameter(Mandatory)][string]$InputJson)
# One touch input for one playtester. Same driver calls as the 26 November study's player.ps1.
# The only change: the screenshot is copied to a folder that holds nothing else, so the path a
# player is given never sits beside the observer's telemetry.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$ports=@{moss=4393; tarn=4393; vale=4393; pike=4394; rill=4394; sedge=4394; alder=4393; birch=4393; cairn=4393; dune=4394; esker=4394; fell=4394; check=4393}
$base='http://127.0.0.1:'+$ports[$Player]
$choice=$InputJson|ConvertFrom-Json
if ($choice.type -eq 'start') {
  $reply=Invoke-RestMethod -TimeoutSec 70 -Method Post -Uri "$base/start/$Player" -ContentType application/json -Body '{"touch":true}'
} elseif ($choice.type -eq 'finish') {
  if (!$choice.note) {throw 'Supply a short final observation and outcome.'}
  $reply=Invoke-RestMethod -TimeoutSec 40 -Method Post -Uri "$base/close/$Player"
  [IO.File]::WriteAllText((Join-Path $PSScriptRoot ("finish-"+$Player+".txt")),[string]$choice.note)
  [pscustomobject]@{closed=$true;note=$choice.note}|ConvertTo-Json -Compress
  return
} else {
  if ($choice.type -notin @('tap','touch','wait','look') -or !$choice.note) {throw 'Supply the visible observation and next intent in note, with one touch gesture or wait.'}
  $reply=Invoke-RestMethod -TimeoutSec 70 -Method Post -Uri "$base/act/$Player" -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($InputJson))
}
$screens=Join-Path $PSScriptRoot ("screens\"+$Player)
[void][IO.Directory]::CreateDirectory($screens)
$shown=Join-Path $screens ($reply.step+'.png')
Copy-Item -LiteralPath $reply.screenshot -Destination $shown -Force
[pscustomobject]@{step=$reply.step;screenshot=$shown;gestures=$reply.usedGestures;activeMs=$reply.usedActiveMs;error=$reply.error}|ConvertTo-Json -Compress
