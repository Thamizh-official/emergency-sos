@echo off
title GuardianSOS Shortcut Creator
echo ===================================================
echo   Creating GuardianSOS Desktop Shortcut...
echo ===================================================
cd /d "%~dp0"

powershell -Command "$WshShell = New-Object -ComObject WScript.Shell; $Shortcut = $WshShell.CreateShortcut([System.IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'GuardianSOS.lnk')); $Shortcut.TargetPath = '%~dp0run.bat'; $Shortcut.WorkingDirectory = '%~dp0'; $Shortcut.IconLocation = 'shell32.dll,22'; $Shortcut.Description = 'Launch GuardianSOS Presentation'; $Shortcut.Save()"

echo ===================================================
echo   Success! Shortcut created on your Desktop.
echo ===================================================
echo.
pause
