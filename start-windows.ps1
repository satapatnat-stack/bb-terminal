param(
  [int]$ApiPort = 6900,
  [int]$UiPort = 5174,
  [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$appDir = Join-Path $root "app"
$venvApi = Join-Path $root ".venv\Scripts\openbb-api.exe"
$homeDir = Join-Path $root "home"
$logDir = Join-Path $root "logs"
$npmCache = Join-Path $appDir ".npm-cache"

$apiLog = Join-Path $logDir "bbterminal-api.log"
$apiErr = Join-Path $logDir "bbterminal-api.err.log"
$uiLog = Join-Path $logDir "bbterminal-ui-$UiPort.log"
$uiErr = Join-Path $logDir "bbterminal-ui-$UiPort.err.log"

function Write-Step([string]$msg) {
  Write-Host "==> $msg"
}

function Is-PortListening([int]$port) {
  return [bool](netstat -ano | Select-String "LISTENING" | Select-String ":$port\s")
}

function Wait-Url([string]$url, [int]$timeoutSeconds) {
  $deadline = (Get-Date).AddSeconds($timeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $res = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 4
      if ($res.StatusCode -ge 200 -and $res.StatusCode -lt 500) {
        return $true
      }
    } catch {}
    Start-Sleep -Seconds 1
  }
  return $false
}

if (-not (Test-Path $venvApi)) {
  throw "Missing $venvApi. Run setup first."
}
if (-not (Test-Path (Join-Path $appDir "node_modules"))) {
  throw "Missing app\node_modules. Run npm install in app first."
}

New-Item -ItemType Directory -Force -Path $homeDir | Out-Null
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
New-Item -ItemType Directory -Force -Path $npmCache | Out-Null

if (-not (Is-PortListening $ApiPort)) {
  Write-Step "Starting OpenBB API on :$ApiPort"
  $apiCmd = "cd /d `"$root`" && set USERPROFILE=$homeDir && start `"`" /b .venv\Scripts\openbb-api.exe --host 127.0.0.1 --port $ApiPort > `"$apiLog`" 2> `"$apiErr`""
  cmd.exe /c $apiCmd | Out-Null
} else {
  Write-Step "OpenBB API already listening on :$ApiPort"
}

if (-not (Wait-Url "http://127.0.0.1:$ApiPort/openapi.json" 60)) {
  throw "API did not become ready on :$ApiPort. Check $apiErr"
}

if (-not (Is-PortListening $UiPort)) {
  Write-Step "Starting UI on :$UiPort"
  $uiCmd = "cd /d `"$appDir`" && set USERPROFILE=$homeDir && set npm_config_cache=$npmCache && start `"`" /b npm.cmd run dev -- --host 127.0.0.1 --port $UiPort > `"$uiLog`" 2> `"$uiErr`""
  cmd.exe /c $uiCmd | Out-Null
} else {
  Write-Step "UI already listening on :$UiPort"
}

if (-not (Wait-Url "http://127.0.0.1:$UiPort/" 45)) {
  throw "UI did not become ready on :$UiPort. Check $uiErr"
}

$uiUrl = "http://127.0.0.1:$UiPort/"
Write-Host ""
Write-Host "BBterminal is live"
Write-Host "UI:       $uiUrl"
Write-Host "API docs: http://127.0.0.1:$ApiPort/docs"
Write-Host "Logs:     $apiLog, $apiErr, $uiLog, $uiErr"
Write-Host ""
Write-Host "Stop with: .\stop-windows.ps1"

if ($OpenBrowser) {
  Start-Process $uiUrl | Out-Null
}
