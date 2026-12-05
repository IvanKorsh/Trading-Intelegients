# PowerShell script to completely build and update Trading Intelligence V2 Desktop App
$ErrorActionPreference = "Stop"

$ProjectRoot = (Get-Item -Path $PSScriptRoot).FullName
Set-Location $ProjectRoot

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Trading Intelligence V2 - Full Desktop Rebuild and Update" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# Step 1: Terminate any running instances
Write-Host "`n[1/5] Checking for running instances..." -ForegroundColor Yellow
$running = Get-Process -Name "Trading Intelligence" -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "Closing existing Trading Intelligence process ($($running.Id))..."
    Stop-Process -Name "Trading Intelligence" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
}
Get-Process -Name "msedgewebview2" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 500

$webviewProfile = Join-Path $ProjectRoot "data\webview_profile"
if (Test-Path $webviewProfile) {
    Write-Host "Cleaning WebView2 cache..."
    Remove-Item -Path $webviewProfile -Recurse -Force -ErrorAction SilentlyContinue
}

# Step 2: Build React frontend
Write-Host "`n[2/5] Building React production frontend with Vite..." -ForegroundColor Yellow
Set-Location (Join-Path $ProjectRoot "frontend")
cmd.exe /c "npx.cmd vite build"
if ($LASTEXITCODE -ne 0) {
    throw "Frontend Vite build failed with code $LASTEXITCODE"
}
Set-Location $ProjectRoot

# Step 3: Run PyInstaller build
Write-Host "`n[3/5] Compiling Python backend with PyInstaller..." -ForegroundColor Yellow
cmd.exe /c "py -3.14 -m PyInstaller trading_intelligence.spec --clean --noconfirm"
if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller build failed with code $LASTEXITCODE"
}

# Step 4: Sync frontend assets
Write-Host "`n[4/5] Syncing frontend assets..." -ForegroundColor Yellow
& (Join-Path $ProjectRoot "update_frontend.ps1")

# Step 5: Update Desktop Shortcut
Write-Host "`n[5/5] Updating Windows Desktop shortcut..." -ForegroundColor Yellow
& (Join-Path $ProjectRoot "create_desktop_shortcut.ps1")

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "  Desktop update completed successfully!" -ForegroundColor Green
Write-Host "  Executable: $ProjectRoot\dist\Trading Intelligence\Trading Intelligence.exe" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
