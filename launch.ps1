[CmdletBinding()]
param(
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173,
    [switch]$NoBrowser,
    [switch]$CheckOnly
)

$ErrorActionPreference = "Stop"
$ProjectRoot = $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Trading Intelligence V2 -- Local Windows Launcher       " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Check Python installation
$PythonExe = "python"
if (Test-Path "$env:LOCALAPPDATA\Programs\Python\Python314\python.exe") {
    $PythonExe = "$env:LOCALAPPDATA\Programs\Python\Python314\python.exe"
} elseif (Test-Path "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe") {
    $PythonExe = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
}

try {
    $PyVersion = & $PythonExe --version 2>&1
    Write-Host "[OK] Python detected: $PyVersion ($PythonExe)" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] Python interpreter not found! Please install Python 3.12+ or 3.14." -ForegroundColor Red
    Exit 1
}

# 2. Check Python critical packages
$RequiredModules = @("fastapi", "uvicorn", "pydantic", "sqlalchemy", "alembic", "httpx", "keyring")
$MissingModules = @()

foreach ($mod in $RequiredModules) {
    & $PythonExe -c "import $mod" 2>$null
    if ($LASTEXITCODE -ne 0) {
        $MissingModules += $mod
    }
}

if ($MissingModules.Count -gt 0) {
    Write-Host "[ERROR] Missing required Python packages: $($MissingModules -join ', ')" -ForegroundColor Red
    Write-Host "Run: $PythonExe -m pip install -r requirements.txt" -ForegroundColor Yellow
    Exit 1
} else {
    Write-Host "[OK] Python core packages verified." -ForegroundColor Green
}

# 3. Check SQLite Production Database & Alembic State (READ-ONLY, NO AUTO-UPGRADE)
$DbPath = Join-Path $ProjectRoot "data\trading_v2.db"
$CheckScript = Join-Path $ProjectRoot "scripts\check_db_status.py"

if (-not (Test-Path $DbPath)) {
    Write-Host "[WARNING] Database file does not exist at $DbPath." -ForegroundColor Yellow
} else {
    $DbCheckResult = & $PythonExe $CheckScript $DbPath 2>&1
    $Parts = $DbCheckResult.Split('|')
    if ($Parts.Count -ge 3) {
        $Integ = $Parts[0].Trim()
        $FkCount = $Parts[1].Trim()
        $AlembicRev = $Parts[2].Trim()
        $HeadRev = if ($Parts.Count -ge 4) { $Parts[3].Trim() } else { "none" }
        $HasExitCol = if ($Parts.Count -ge 5) { $Parts[4].Trim() } else { "1" }

        if ($Integ -eq "ok" -and $FkCount -eq "0") {
            if ($AlembicRev -ne $HeadRev -and $HasExitCol -eq "0") {
                Write-Host "[WARNING] Database schema revision ($AlembicRev) is behind application head ($HeadRev)!" -ForegroundColor Yellow
                Write-Host "          Table 'executions' lacks 'exit_attachment_id'." -ForegroundColor Yellow
                Write-Host "          Automatic migration is DISABLED to guarantee production database safety." -ForegroundColor Yellow
                Write-Host "          Please apply the approved migration (b7_execution_exit_attachment_001) before launching." -ForegroundColor Yellow
                if (-not $CheckOnly) {
                    Write-Host "`n[STOP] Launcher halted safely. No data was modified and no third-party processes were affected." -ForegroundColor Red
                    Exit 1
                }
            } else {
                Write-Host "[OK] SQLite Database Integrity: OK | Alembic Revision: $AlembicRev (Protected, No auto-migration)" -ForegroundColor Green
            }
        } else {
            Write-Host "[WARNING] SQLite issues detected: integrity='$Integ', fk_violations=$FkCount" -ForegroundColor Yellow
        }
    }
}

# 4. Check Node.js and NPM
$NpmCmd = "npm.cmd"
if (Test-Path "C:\Program Files\nodejs\npm.cmd") {
    $NpmCmd = "C:\Program Files\nodejs\npm.cmd"
    $env:PATH = "C:\Program Files\nodejs;$env:PATH"
}

try {
    $NodeVersion = node --version 2>&1
    Write-Host "[OK] Node.js detected: $NodeVersion" -ForegroundColor Green
} catch {
    Write-Host "[WARNING] Node.js not detected in PATH. Serving pre-built static bundle." -ForegroundColor Yellow
}

if ($CheckOnly) {
    Write-Host "[DONE] System readiness check completed successfully." -ForegroundColor Cyan
    Exit 0
}

# 5. Detect Port Availability and handle collisions
function Test-PortOccupied([int]$Port) {
    $listener = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
    return ($null -ne $listener)
}

if (Test-PortOccupied $BackendPort) {
    Write-Host "[WARNING] Port $BackendPort is already in use!" -ForegroundColor Yellow
    $BackendPort = 8001
    Write-Host "Switching Backend port to $BackendPort..." -ForegroundColor Cyan
}

# 6. Start Backend Process (FastAPI)
Write-Host "Starting Backend API on http://127.0.0.1:$BackendPort..." -ForegroundColor Green
$BackendProc = Start-Process -FilePath $PythonExe `
    -ArgumentList "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "$BackendPort" `
    -PassThru -NoNewWindow

# Wait for backend readiness
$BackendReady = $false
for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 400
    try {
        $resp = Invoke-RestMethod -Uri "http://127.0.0.1:$BackendPort/api/health" -TimeoutSec 1 -ErrorAction SilentlyContinue
        if ($resp.status -eq "healthy") {
            $BackendReady = $true
            break
        }
    } catch {}
}

if (-not $BackendReady) {
    Write-Host "[ERROR] Backend API failed to start within 8 seconds." -ForegroundColor Red
    Stop-Process -Id $BackendProc.Id -ErrorAction SilentlyContinue
    Exit 1
}
Write-Host "[OK] Backend API is healthy and operational." -ForegroundColor Green

# 7. Check if frontend pre-built dist exists or launch Vite
$DistIndex = Join-Path $ProjectRoot "frontend\dist\index.html"
$TargetUrl = "http://127.0.0.1:$BackendPort"

if (-not (Test-Path $DistIndex)) {
    Write-Host "Building frontend assets..." -ForegroundColor Cyan
    & $NpmCmd --prefix frontend run build
}

# Since FastAPI mounts frontend/dist at root, http://127.0.0.1:$BackendPort serves the full app!
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "   Trading Intelligence V2 is LIVE: $TargetUrl            " -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "Press Ctrl+C to terminate application.`n" -ForegroundColor Gray

if (-not $NoBrowser) {
    Start-Process $TargetUrl
}

try {
    # Keep launcher process running until user cancels
    Wait-Process -Id $BackendProc.Id
} finally {
    Write-Host "`nStopping Trading Intelligence V2..." -ForegroundColor Yellow
    Stop-Process -Id $BackendProc.Id -ErrorAction SilentlyContinue
}
