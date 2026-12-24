@echo off
setlocal
title PSP Wireless Pad - Compile Optional Native SendInput Helper

set "CSC="
if exist "%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" (
  set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
) else if exist "%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe" (
  set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)

if "%CSC%"=="" (
  echo .NET Framework csc.exe was not found.
  echo The desktop host will still work automatically using native\win-sendinput.ps1.
  pause
  exit /b 1
)

echo Compiling native\WinSendInput.cs using %CSC% ...
"%CSC%" /nologo /optimize+ /target:exe /out:"%~dp0native\WinSendInput.exe" "%~dp0native\WinSendInput.cs"
if errorlevel 1 (
  echo Compilation failed. The host can still run using native\win-sendinput.ps1.
  pause
  exit /b 1
)

echo Done! Built native\WinSendInput.exe
echo Restart the desktop host to use the compiled executable.
pause
