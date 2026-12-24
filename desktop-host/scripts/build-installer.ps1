<#
.SYNOPSIS
  Automated zero-terminal Windows installer builder for PSP Wireless Pad v1.0.0.
.DESCRIPTION
  Checks Node.js, installs desktop-host dependencies (keeping vigemclient optional),
  regenerates brand icons, verifies package & security settings, runs all automated
  tests, builds PSP-Wireless-Pad-Setup-1.0.0.exe + portable .exe via electron-builder,
  writes SHA256SUMS.txt, and opens the release folder in Windows File Explorer.
#>

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$ReleaseDir = Join-Path $ProjectDir 'release'
$LogFile = Join-Path $ProjectDir 'build-installer.log'

Set-Location $ProjectDir
Start-Transcript -Path $LogFile -Force | Out-Null

try {
  Write-Host '========================================================' -ForegroundColor Cyan
  Write-Host '  PSP Wireless Pad v1.0.0 - Automated Installer Builder' -ForegroundColor Cyan
  Write-Host '========================================================' -ForegroundColor Cyan
  Write-Host ''

  # 1. Verify Node.js 18+ on the BUILD machine (end users installing the .exe do not need Node.js)
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $nodeCmd) {
    Write-Host '[Notice] Node.js 18+ is required only to BUILD the installer.' -ForegroundColor Yellow
    $hasWinget = Get-Command winget -ErrorAction SilentlyContinue
    if ($hasWinget) {
      $answer = Read-Host 'Install Node.js LTS automatically with winget? (Y/N)'
      if ($answer -match '^[Yy]') {
        winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
        Write-Host 'Node.js installed. Please close this window and double-click build-windows.bat again.' -ForegroundColor Green
        exit 0
      }
    }
    Write-Host 'Opening the official Node.js download page (choose LTS)...' -ForegroundColor Yellow
    Start-Process 'https://nodejs.org/'
    throw 'Install Node.js LTS (18+), then double-click build-windows.bat again.'
  }

  $nodeVerRaw = (& node -v).Trim().TrimStart('v')
  $nodeMajor = [int]($nodeVerRaw.Split('.')[0])
  Write-Host "[1/5] Found Node.js v$nodeVerRaw" -ForegroundColor Green
  if ($nodeMajor -lt 18) {
    throw "Node.js 18 or newer is required (found v$nodeVerRaw). Download LTS from https://nodejs.org/."
  }

  # 2. Install dependencies (vigemclient is optional and will never block packaging)
  Write-Host '[2/5] Installing desktop application dependencies...' -ForegroundColor Cyan
  & npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) {
    throw 'npm install failed. Check your internet connection and inspect build-installer.log.'
  }

  # 3. Generate brand icons (.ico/.png) and verify packaging/security invariants
  Write-Host '[3/5] Generating icons and verifying security & packaging config...' -ForegroundColor Cyan
  & npm run build:prod
  if ($LASTEXITCODE -ne 0) {
    throw 'Icon generation or package verification failed.'
  }

  # 4. Run automated test suite (Stages 5, 6, 7)
  Write-Host '[4/5] Running automated tests...' -ForegroundColor Cyan
  & npm test
  if ($LASTEXITCODE -ne 0) {
    throw 'Automated tests failed. Installer build stopped to protect quality.'
  }

  # 5. Build Windows x64 NSIS installer & portable executable
  Write-Host '[5/5] Packaging PSP-Wireless-Pad-Setup-1.0.0.exe & portable build...' -ForegroundColor Cyan
  if (-not $env:CSC_LINK) {
    # Skip signing certificate auto-discovery for local unsigned builds
    $env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
    Write-Host '      (Unsigned local build - SmartScreen may warn until signed with an OV/EV cert.)' -ForegroundColor DarkGray
  }

  & npm run build:win
  if ($LASTEXITCODE -ne 0) {
    throw 'electron-builder failed to package the Windows installer. Inspect build-installer.log.'
  }

  # Generate SHA-256 checksums for every produced executable
  if (Test-Path $ReleaseDir) {
    $exes = Get-ChildItem -Path $ReleaseDir -Filter '*.exe' | Sort-Object Name
    if ($exes.Count -gt 0) {
      $lines = foreach ($file in $exes) {
        $hash = (Get-FileHash -Path $file.FullName -Algorithm SHA256).Hash.ToLower()
        "$hash  $($file.Name)"
      }
      $sumPath = Join-Path $ReleaseDir 'SHA256SUMS.txt'
      Set-Content -Path $sumPath -Value $lines -Encoding ASCII

      Write-Host ''
      Write-Host '========================================================' -ForegroundColor Green
      Write-Host '  BUILD COMPLETE!' -ForegroundColor Green
      Write-Host '========================================================' -ForegroundColor Green
      foreach ($file in $exes) {
        $sizeMb = [math]::Round($file.Length / 1MB, 1)
        Write-Host "  - $($file.Name) ($sizeMb MB)" -ForegroundColor White
      }
      Write-Host "  - SHA256SUMS.txt" -ForegroundColor White
      Write-Host ''
      Write-Host "Opening folder: $ReleaseDir" -ForegroundColor Cyan
      Start-Process explorer.exe -ArgumentList "`"$ReleaseDir`""
    }
  }
} catch {
  Write-Host ''
  Write-Host "[FAILED] $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Detailed log saved to: $LogFile" -ForegroundColor Yellow
  exit 1
} finally {
  Stop-Transcript | Out-Null
}
