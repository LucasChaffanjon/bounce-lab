param(
    [ValidateSet('quick', 'standard', 'deep')]
    [string]$Preset = 'standard',
    [string]$Game = 'color-infection-v2',
    [ValidateRange(1, 65535)]
    [int]$Port = 8787
)

$ErrorActionPreference = 'Stop'
if (-not $env:BOUNCE_LAB_API_TOKEN) { throw 'BOUNCE_LAB_API_TOKEN required' }
$base = "http://127.0.0.1:$Port"
$headers = @{ Authorization = "Bearer $env:BOUNCE_LAB_API_TOKEN" }

function Send-BounceRequest($Route, $Body) {
    $bytes = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 15 -Compress))
    Invoke-RestMethod -Uri "$base/$Route" -Method Post -Headers $headers -ContentType 'application/json' -Body $bytes -MaximumRedirection 0
}

function Wait-BounceResult($Route, $Id, $Attempts) {
    for ($i = 0; $i -lt $Attempts; $i++) {
        Start-Sleep -Seconds 2
        $result = Invoke-RestMethod -Uri "$base/$Route/$Id" -Headers $headers -MaximumRedirection 0
        if ($Route -eq 'searches') {
            Write-Host "$Id $($result.status) $($result.completed)/$($result.total)"
        } else {
            Write-Host "$Id $($result.status) $($result.progress.phase)"
        }
        if ($result.status -eq 'completed') { return $result }
        if ($result.status -notin @('queued', 'running')) { throw $result.error }
    }
    throw "Polling timeout for $Id"
}

$draft = Send-BounceRequest 'creative/plan' @{ mode = 'production'; search = $true; game = $Game }
$search = Send-BounceRequest 'searches' @{ conceptId = $draft.conceptId; preset = $Preset }
$selection = Wait-BounceResult 'searches' $search.id 100
$plan = $selection.plan
if ($plan.preview -or $plan.selection.end.tick -lt 7800 -or $plan.selection.end.tick -gt 10440 -or
    $plan.config.duration -ne ([Math]::Ceiling($plan.selection.end.tick / 120) + 3)) {
    throw 'Invalid selection'
}
$headers['X-Bounce-Concept-Id'] = $plan.conceptId
$job = Send-BounceRequest 'jobs' $plan.config
$render = Wait-BounceResult 'jobs' $job.id 2400
if (-not $render.result.verified -or -not $render.result.fullyDecoded -or
    $render.result.outcome.tick -ne $plan.selection.end.tick -or
    $render.result.outcome.label -ne $plan.selection.end.label) { throw 'Outcome mismatch' }
$path = Join-Path $PSScriptRoot "../renders/factory/$($job.id).mp4"
if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $render.result.sha256) { throw 'Invalid SHA-256' }
$plan.selection
$render.result
