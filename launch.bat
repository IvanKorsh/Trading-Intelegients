@echo off
setlocal
cd /d "%~dp0"
echo Starting Trading Intelligence V2 via Windows PowerShell Launcher...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
pause
