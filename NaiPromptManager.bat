@echo off
setlocal EnableDelayedExpansion

rem If PROJECT_DIR is not specified, default to this script's directory
if "%PROJECT_DIR%"=="" set "PROJECT_DIR=%~dp0"
for %%I in ("%PROJECT_DIR%") do set "PROJECT_DIR=%%~fI"

rem Strip trailing backslash if present
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

title NAI Atelier Launcher
if not defined WT_SESSION mode con: cols=64 lines=28 >nul 2>nul

cls
echo ========================================
echo   Start NAI Atelier
echo ========================================
echo.

if not exist "%PROJECT_DIR%\package.json" (
  echo Project was not found:
  echo %PROJECT_DIR%
  echo.
  pause
  exit /b 1
)

cd /d "%PROJECT_DIR%"

if exist "%PROJECT_DIR%\.git\HEAD" (
  set /p GIT_HEAD=<"%PROJECT_DIR%\.git\HEAD"
  if "!GIT_HEAD:~0,16!"=="ref: refs/heads/" (
    set "CURRENT_BRANCH=!GIT_HEAD:~16!"
    if not "!CURRENT_BRANCH!"=="main" (
      echo Warning: current Git branch is "!CURRENT_BRANCH!", expected "main".
      echo.
      pause
      exit /b 1
    )
  )
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Please install Node.js first.
  echo.
  pause
  exit /b 1
)

echo Starting local server...
echo.
echo The browser will open automatically:
echo http://localhost:3000
echo.
echo Press Ctrl+C to stop the server.
echo.

node "%PROJECT_DIR%\scripts\local-server.mjs" %*

echo.
if errorlevel 1 (
  echo The launcher did not start a new server. Read the message above.
  pause
) else (
  echo Launcher finished.
)
endlocal
