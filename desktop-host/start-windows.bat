@echo off
setlocal
title PSP Wireless Pad - Desktop Host (Stage 5)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18+ was not found in PATH.
  echo Install Node.js LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing desktop host dependencies...
  call npm install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

echo.
echo Starting PSP Wireless Pad Desktop Host (Stage 5)...
echo   Keyboard fallback : native\WinSendInput.exe (if built) or native\win-sendinput.ps1
echo   Virtual Gamepad   : optional vigemclient + manually installed ViGEmBus v1.22.0
echo   Safety            : Both backends start DISABLED by default.
echo   Dashboard         : http://localhost:8765
echo.
echo Open the "Virtual Gamepad" tab in the dashboard to check driver status
echo and configure deadzone, sensitivity, response curve, and calibration.
echo.

node src/server.js
pause
