# PowerShell script to create Desktop shortcut for Trading Intelligence V2
$ErrorActionPreference = "Stop"

$ProjectRoot = (Get-Item -Path $PSScriptRoot).FullName

# Resolve actual desktop directory with OneDrive / localization fallback
$DesktopPath = [Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)
if (-not (Test-Path $DesktopPath)) {
    $DesktopPath = [Environment]::GetFolderPath([Environment+SpecialFolder]::DesktopDirectory)
}
if (-not (Test-Path $DesktopPath)) {
    # Registry fallback
    try {
        $regDesktop = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -ErrorAction SilentlyContinue).Desktop
        if ($regDesktop) {
            $DesktopPath = [System.Environment]::ExpandEnvironmentVariables($regDesktop)
        }
    } catch {}
}

$ShortcutPath = Join-Path $DesktopPath "Trading Intelligence V2.lnk"

$ExePath = Join-Path $ProjectRoot "dist\Trading Intelligence\Trading Intelligence.exe"
$NewIconPath = Join-Path $ProjectRoot "assets\branding\trading-intelligence-v2-desktop.ico"
if (Test-Path $NewIconPath) {
    $IconPath = $NewIconPath
} else {
    $IconPath = Join-Path $ProjectRoot "app_icon.ico"
}

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)

if (Test-Path $ExePath) {
    Write-Host "Configuring shortcut to compiled executable: $ExePath"
    $Shortcut.TargetPath = $ExePath
    $Shortcut.Arguments = ""
    $Shortcut.WorkingDirectory = $ProjectRoot
    $Shortcut.IconLocation = "$IconPath,0"
} else {
    Write-Host "Configuring shortcut via pythonw.exe launcher..."
    $PythonwPath = if ($env:PYTHONW_PATH) { $env:PYTHONW_PATH } else { "" }
    if (-not $PythonwPath -or -not (Test-Path $PythonwPath)) {
        $PythonwPath = (Get-Command pythonw -ErrorAction SilentlyContinue).Source
    }
    if (-not $PythonwPath) {
        $PythonwPath = (Get-Command python -ErrorAction SilentlyContinue).Source
    }
    $Shortcut.TargetPath = $PythonwPath
    $Shortcut.Arguments = "`"$ProjectRoot\desktop_main.py`""
    $Shortcut.WorkingDirectory = $ProjectRoot
    $Shortcut.IconLocation = "$IconPath,0"
}

$Shortcut.Description = "Trading Intelligence V2 - Personal Trading Terminal"
$Shortcut.Save()

Write-Host "Desktop shortcut created successfully at: $ShortcutPath"
