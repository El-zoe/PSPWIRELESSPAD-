@echo off
setlocal
title PSP Wireless Pad v1.0.0 - Automated Installer Builder
cd /d "%~dp0"

echo Starting the automated PSP Wireless Pad Windows installer builder...
echo No terminal commands are required. A build log will be saved to build-installer.log.
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-installer.ps1"
set EXIT_CODE=%ERRORLEVEL%

echo.
if %EXIT_CODE% equ 0 (
  echo All done! Double-click release\PSP-Wireless-Pad-Setup-1.0.0.exe to install.
) else (
  echo Build did not finish cleanly. Check build-installer.log for details.
)
pause
exit /b %EXIT_CODE%
