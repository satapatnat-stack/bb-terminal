param(
  [int[]]$Ports = @(6900, 5173, 5174)
)

$ErrorActionPreference = "Stop"

function Stop-ByPort([int]$port) {
  $lines = netstat -ano | Select-String "LISTENING" | Select-String ":$port\s"
  if (-not $lines) {
    Write-Host ":$port was not running"
    return
  }

  $pids = @()
  foreach ($line in $lines) {
    $parts = ($line.ToString() -replace "\s+", " ").Trim().Split(" ")
    $procId = [int]$parts[-1]
    if ($procId -gt 0 -and $pids -notcontains $procId) {
      $pids += $procId
    }
  }

  foreach ($procId in $pids) {
    Write-Host "Stopping PID $procId on :$port"
    taskkill /PID $procId /F | Out-Null
  }
}

foreach ($port in $Ports) {
  Stop-ByPort -port $port
}

Write-Host "BBterminal ports stopped."
