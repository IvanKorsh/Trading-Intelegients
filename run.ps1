# Trading Intelligence V2 — Local Launch Script
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

# Ensure PATH includes Node.js
if (Test-Path "C:\Program Files\nodejs") {
    $env:PATH = "C:\Program Files\nodejs;$env:PATH"
}

# Run DB migrations
Write-Host "Checking and applying SQLite migrations..." -ForegroundColor Cyan
python -m alembic upgrade head

# Start Backend API (FastAPI on 127.0.0.1:8000)
Write-Host "Starting Backend API on http://127.0.0.1:8000..." -ForegroundColor Green
$api = Start-Process python -ArgumentList "-m","uvicorn","backend.main:app","--host","127.0.0.1","--port","8000","--reload" -PassThru -NoNewWindow

try {
    # Start Frontend Dev Server (Vite on http://127.0.0.1:5173)
    Set-Location frontend
    Write-Host "Starting Frontend on http://127.0.0.1:5173..." -ForegroundColor Green
    & "C:\Program Files\nodejs\npm.cmd" run dev
} finally {
    Stop-Process -Id $api.Id -ErrorAction SilentlyContinue
}
