@echo off
cd /d "%~dp0"
node install-mcaddon-gui.js
if errorlevel 1 (
    echo.
    echo An error occurred. Press any key to close.
    pause >nul
)