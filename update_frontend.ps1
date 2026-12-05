# PowerShell script to quickly build and sync frontend without PyInstaller rebuild
$ErrorActionPreference = "Stop"

$ProjectRoot = (Get-Item -Path $PSScriptRoot).FullName
Set-Location (Join-Path $ProjectRoot "frontend")

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  Trading Intelligence V2 - Quick Frontend Build & Sync" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

Write-Host "`n[1/3] Building React production frontend with Vite..." -ForegroundColor Yellow
cmd.exe /c "npx.cmd vite build"
if ($LASTEXITCODE -ne 0) {
    throw "Vite build failed with exit code $LASTEXITCODE"
}

Set-Location $ProjectRoot

Write-Host "`n[2/3] Syncing frontend/dist to distribution directory..." -ForegroundColor Yellow
$TargetDist1 = Join-Path $ProjectRoot "dist\Trading Intelligence\frontend\dist"
$TargetDist2 = Join-Path $ProjectRoot "dist\Trading Intelligence\_internal\frontend\dist"

if (-not (Test-Path $TargetDist1)) {
    New-Item -ItemType Directory -Path $TargetDist1 -Force | Out-Null
}
Write-Host "Syncing to $TargetDist1 ..."
Copy-Item -Recurse -Force "frontend\dist\*" $TargetDist1

if (-not (Test-Path $TargetDist2)) {
    New-Item -ItemType Directory -Path $TargetDist2 -Force | Out-Null
}
Write-Host "Syncing to $TargetDist2 ..."
Copy-Item -Recurse -Force "frontend\dist\*" $TargetDist2

# Clean WebView2 cache so fresh bundle is loaded immediately
$webviewProfile = Join-Path $ProjectRoot "data\webview_profile"
if (Test-Path $webviewProfile) {
    Write-Host "Cleaning WebView2 cache..."
    Get-Process -Name msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Milliseconds 500
    Remove-Item -Path $webviewProfile -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "`n[3/3] Frontend sync complete! Ready to launch." -ForegroundColor Green
