$ErrorActionPreference = "Stop"

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $WorkerDir
$EnvFile = Join-Path $RootDir ".env"
$Wrangler = Join-Path $WorkerDir "node_modules\wrangler\bin\wrangler.js"

if (-not (Test-Path $Wrangler)) {
    Write-Host "[1/6] Installing Worker dependencies..."
    Push-Location $WorkerDir
    npm install
    Pop-Location
}

function Read-DotEnv($Path) {
    $map = @{}
    if (Test-Path $Path) {
        foreach ($line in Get-Content $Path) {
            $trimmed = $line.Trim()
            if (-not $trimmed -or $trimmed.StartsWith("#") -or -not $trimmed.Contains("=")) { continue }
            $idx = $trimmed.IndexOf("=")
            $k = $trimmed.Substring(0, $idx).Trim()
            $v = $trimmed.Substring($idx + 1).Trim()
            $map[$k] = $v
        }
    }
    return $map
}

function New-RandomHex([int]$ByteCount = 24) {
    $bytes = New-Object byte[] $ByteCount
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return ([System.BitConverter]::ToString($bytes) -replace "-", "").ToLowerInvariant()
}

function Set-DotEnvValue($Path, $Key, $Value) {
    $lines = if (Test-Path $Path) { Get-Content $Path } else { @() }
    $updated = $false
    $out = foreach ($line in $lines) {
        if ($line -match "^$Key=") {
            $updated = $true
            "$Key=$Value"
        } else {
            $line
        }
    }
    if (-not $updated) {
        $out += "$Key=$Value"
    }
    Set-Content -Path $Path -Value $out -Encoding UTF8
}

$envMap = Read-DotEnv $EnvFile
$BotToken = $envMap["TELEGRAM_BOT_TOKEN"]
$UserId = $envMap["AUTHORIZED_USER_ID"]

if (-not $BotToken -or $BotToken -eq "replace_with_botfather_token") {
    throw "TELEGRAM_BOT_TOKEN missing in $EnvFile"
}
if (-not $UserId -or $UserId -eq "0") {
    throw "AUTHORIZED_USER_ID missing in $EnvFile"
}

$DeviceToken = $envMap["DEVICE_AUTH_TOKEN"]
if (-not $DeviceToken -or $DeviceToken -eq "replace_with_shared_device_secret") {
    $DeviceToken = New-RandomHex 24
}
$WebhookSecret = New-RandomHex 24

Push-Location $WorkerDir
try {
    Write-Host "[2/6] Checking Wrangler authentication..."
    $ErrorActionPreference = "Continue"
    & node $Wrangler whoami *> $null
    $loggedIn = ($LASTEXITCODE -eq 0)
    $ErrorActionPreference = "Stop"

    if (-not $loggedIn) {
        Write-Host "Opening browser for Cloudflare Wrangler login..."
        & node $Wrangler login
        if ($LASTEXITCODE -ne 0) { throw "Wrangler login failed." }
    }

    Write-Host "[3/6] Deploying Worker + DeviceHub Durable Object..."
    $deployOut = & node $Wrangler deploy 2>&1 | Tee-Object -Variable deployLines
    if ($LASTEXITCODE -ne 0) { throw "Wrangler deploy failed." }

    $WorkerUrl = ($deployLines | Select-String -Pattern "https://[a-zA-Z0-9.-]+\.workers\.dev" | ForEach-Object { $_.Matches[0].Value } | Select-Object -First 1)
    if (-not $WorkerUrl) {
        $WorkerUrl = "https://rdm-cloudflare-hub.mamoninath017-369.workers.dev"
    }

    Write-Host "[4/6] Uploading Worker secrets via stdin bulk upload..."
    $secretsPayload = @{
        TELEGRAM_BOT_TOKEN      = $BotToken
        AUTHORIZED_USER_ID      = $UserId
        DEVICE_AUTH_TOKEN       = $DeviceToken
        TELEGRAM_WEBHOOK_SECRET = $WebhookSecret
    } | ConvertTo-Json -Compress

    $secretsPayload | & node $Wrangler secret bulk
    if ($LASTEXITCODE -ne 0) { throw "Failed to upload Worker secrets." }

    Write-Host "[5/6] Registering Telegram webhook at $WorkerUrl/telegram/webhook..."
    Start-Sleep -Seconds 2
    $webhookResp = Invoke-RestMethod -Method Post -Uri "$WorkerUrl/admin/set-webhook" -Headers @{ Authorization = "Bearer $DeviceToken" }
    Write-Host ("Webhook response: " + ($webhookResp | ConvertTo-Json -Compress))

    $healthResp = Invoke-RestMethod -Method Get -Uri "$WorkerUrl/health"
    Write-Host ("Health check: " + ($healthResp | ConvertTo-Json -Compress))

    Write-Host "[6/6] Updating $EnvFile with CLOUDFLARE_HUB_WS_URL and DEVICE_AUTH_TOKEN..."
    $WsUrl = ($WorkerUrl -replace "^https://", "wss://") + "/ws/device"
    Set-DotEnvValue $EnvFile "CLOUDFLARE_HUB_WS_URL" $WsUrl
    Set-DotEnvValue $EnvFile "DEVICE_AUTH_TOKEN" $DeviceToken
    if (-not $envMap["DEVICE_ID"]) { Set-DotEnvValue $EnvFile "DEVICE_ID" "phone-1" }
    if (-not $envMap["DEVICE_NAME"]) { Set-DotEnvValue $EnvFile "DEVICE_NAME" '"Secondary Android"' }

    Write-Host "`nDone! Cloudflare Hub is live at: $WorkerUrl"
    Write-Host "Device WebSocket endpoint: $WsUrl"
}
finally {
    Pop-Location
}
