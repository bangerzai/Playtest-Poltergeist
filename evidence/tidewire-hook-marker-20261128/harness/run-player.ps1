# Run one fresh AI playtester through Codex CLI, from an empty folder, and keep its transcript.
param([Parameter(Mandatory)][ValidateSet('moss','tarn','vale','pike','rill','sedge','alder','birch','cairn','dune','esker','fell')][string]$Player)
$ErrorActionPreference='Stop'
$study=$PSScriptRoot
$room=Join-Path $study ("rooms\"+$Player)
[void][IO.Directory]::CreateDirectory($room)
$brief=Get-Content -Raw -Encoding utf8 (Join-Path $study ("brief-"+$Player+".txt"))
$log=Join-Path $study ("player-"+$Player+".log")
$last=Join-Path $study ("player-"+$Player+"-final.txt")
$brief | codex exec -m gpt-6.2-astra -c 'model_reasoning_effort="max"' --skip-git-repo-check -C $room -o $last - *> $log
"$Player exit $LASTEXITCODE"
