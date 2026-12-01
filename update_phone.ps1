param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$DeployArgs
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$VenvDir = Join-Path $ProjectRoot ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Host "[Setup] Creating local .venv..."
    python -m venv $VenvDir
}

& $VenvPython -c "import paramiko" 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "[Setup] Installing local deploy tools (paramiko)..."
    & $VenvPython -m pip install -e "$ProjectRoot[deploy]"
}

& $VenvPython (Join-Path $ProjectRoot "scripts\pc_deploy.py") @DeployArgs
exit $LASTEXITCODE
