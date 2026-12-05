@echo off
setlocal enabledelayedexpansion
title Trading Intelligence V2 — Frontend Quick Update

echo ========================================================
echo   Trading Intelligence V2 — Quick Frontend Build & Sync
echo ========================================================
echo.

cd /d "%~dp0frontend"
echo [1/3] Building React production frontend with Vite...
call npx.cmd vite build
if %errorlevel% neq 0 (
    echo [ERROR] Vite build failed!
    pause
    exit /b %errorlevel%
)

cd /d "%~dp0"
echo [2/3] Syncing frontend/dist to distribution directories...

if exist "dist\Trading Intelligence\frontend\dist" (
    echo Syncing to dist\Trading Intelligence\frontend\dist ...
    robocopy frontend\dist "dist\Trading Intelligence\frontend\dist" /E /PURGE /NFL /NDL /NJH /NJS
)

if exist "dist\Trading Intelligence\_internal\frontend\dist" (
    echo Syncing to dist\Trading Intelligence\_internal\frontend\dist ...
    robocopy frontend\dist "dist\Trading Intelligence\_internal\frontend\dist" /E /PURGE /NFL /NDL /NJH /NJS
)

echo [3/3] Frontend updated successfully! No PyInstaller recompile needed.
echo.
pause
