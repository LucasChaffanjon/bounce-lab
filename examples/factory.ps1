# Run in a second PowerShell session with the same temporary environment token.
$ErrorActionPreference = 'Stop'
if (-not $env:BOUNCE_LAB_API_TOKEN) { throw 'BOUNCE_LAB_API_TOKEN absent' }
$api = 'http://127.0.0.1:8787'
$headers = @{ Authorization = 'Bearer ' + $env:BOUNCE_LAB_API_TOKEN }
$root = Split-Path -Parent $PSScriptRoot
$body = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'plinko-fullhd30.json') -Raw -Encoding UTF8
$job = Invoke-RestMethod -Uri "$api/jobs" -Method Post -Headers $headers -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 15
$id = [guid]::Parse($job.id).ToString()
$deadline = (Get-Date).AddMinutes(80)
while ($job.status -in @('queued', 'running')) {
    if ((Get-Date) -ge $deadline) { throw "Timeout $id" }
    Write-Host "$id $($job.status) $($job.progress.phase) $($job.progress.completed)"
    Start-Sleep -Seconds 2
    $job = Invoke-RestMethod -Uri "$api/jobs/$id" -Headers $headers -TimeoutSec 15
}
if ($job.status -ne 'completed') { throw $job.error }
$mp4 = Join-Path $root "renders/factory/$id.mp4"
$manifest = Get-Content -LiteralPath (Join-Path $root "renders/factory/$id.manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$hash = (Get-FileHash -LiteralPath $mp4 -Algorithm SHA256).Hash
if ($hash -ne $job.result.sha256 -or $hash -ne $manifest.mp4.sha256 -or
    -not $manifest.mp4.fullyDecoded -or $manifest.mp4.video.nb_read_frames -ne '150' -or
    $manifest.mp4.video.codec_name -ne 'h264' -or $manifest.mp4.audio.codec_name -ne 'aac') {
    throw 'MP4 invalide'
}
Get-Item -LiteralPath $mp4 | Select-Object FullName, Length
