param(
    [string]$ApiUrl = $env:QUOTA_API_URL,
    [string]$Secret = $env:QUOTA_SYNC_SECRET,
    [int]$IntervalMinutes = 0
)

$ErrorActionPreference = 'Stop'

# Optionally load .quota-sync.env from script directory or $HOME
$envCandidates = @(
    (Join-Path $PSScriptRoot '.quota-sync.env'),
    (Join-Path $HOME '.quota-sync.env')
)

foreach ($file in $envCandidates) {
    if (Test-Path $file) {
        Get-Content $file | ForEach-Object {
            if ($_ -match '^\s*([^#=]+?)\s*=\s*(.+?)\s*$') {
                $k = $matches[1]
                $v = $matches[2].Trim('"').Trim("'")
                if ($k -eq 'QUOTA_API_URL' -and -not $ApiUrl) { $ApiUrl = $v }
                if ($k -eq 'QUOTA_SYNC_SECRET' -and -not $Secret) { $Secret = $v }
            }
        }
    }
}

if (-not $ApiUrl) { $ApiUrl = 'https://hoanganhdinhngoc.io.vn/api/quota' }
if (-not $Secret) {
    Write-Error "QUOTA_SYNC_SECRET is missing. Set `$env:QUOTA_SYNC_SECRET or create $HOME\.quota-sync.env"
    exit 1
}

function Invoke-SyncOnce {
    $raw = agy usage --json | Out-String
    if (-not $raw -or -not $raw.Trim()) {
        throw "agy usage --json returned empty output."
    }

    $headers = @{
        'Authorization' = "Bearer $Secret"
        'Content-Type'  = 'application/json'
    }

    $res = Invoke-RestMethod -Uri $ApiUrl -Method Post -Headers $headers -Body $raw
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Write-Host "[$ts] Synced -> historyCount=$($res.historyCount) storedAt=$($res.storedAt)"
}

if ($IntervalMinutes -gt 0) {
    Write-Host "Starting Antigravity quota sync every $IntervalMinutes minute(s) -> $ApiUrl"
    while ($true) {
        try {
            Invoke-SyncOnce
        } catch {
            Write-Warning "[$(Get-Date -Format 'HH:mm:ss')] Sync failed: $($_.Exception.Message)"
        }
        Start-Sleep -Seconds ($IntervalMinutes * 60)
    }
} else {
    Invoke-SyncOnce
}
