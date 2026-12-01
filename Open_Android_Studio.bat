@echo off
title GuardianSOS Android Studio Launcher
cd /d "%~dp0"

echo =====================================================
echo   GuardianSOS - Syncing Web Assets to Android...
echo =====================================================
echo.

node sync-www.js
call npx cap sync android

echo.
echo =====================================================
echo   Launching Android Studio...
echo =====================================================
call npx cap open android

if %errorlevel% neq 0 (
    echo.
    echo [INFO] If Android Studio is not set in PATH:
    echo 1. Open Android Studio manually.
    echo 2. Click 'Open Existing Project'.
    echo 3. Select folder: %~dp0android
    echo 4. Click 'Build' ^> 'Build Bundle(s) / APK(s)' ^> 'Build APK(s)'!
)

echo.
pause
