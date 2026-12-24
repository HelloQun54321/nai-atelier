@echo off
setlocal EnableDelayedExpansion

rem If PROJECT_DIR is not specified, default to this script's directory
if "%PROJECT_DIR%"=="" set "PROJECT_DIR=%~dp0"
for %%I in ("%PROJECT_DIR%") do set "PROJECT_DIR=%%~fI"

rem Strip trailing backslash if present
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

chcp 65001 >nul 2>nul
title NAI Atelier

if not exist "%PROJECT_DIR%\package.json" (
  echo Project was not found:
  echo %PROJECT_DIR%
  echo.
  pause
  exit /b 1
)

cd /d "%PROJECT_DIR%"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Please install Node.js first.
  echo.
  pause
  exit /b 1
)

rem Upgrade standalone conhost launch into a dedicated acrylic Windows Terminal window when available
if not defined WT_SESSION if not defined NAI_WT_RELAUNCHED if not defined NAI_NO_WT if not defined TERM_PROGRAM if not defined VSCODE_PID if not defined CI (
  set "WT_EXE="
  if exist "%LOCALAPPDATA%\Microsoft\WindowsApps\wt.exe" (
    set "WT_EXE=%LOCALAPPDATA%\Microsoft\WindowsApps\wt.exe"
  ) else (
    for /f "delims=" %%W in ('where wt.exe 2^>nul') do if not defined WT_EXE set "WT_EXE=%%W"
  )
  if defined WT_EXE (
    if not exist "%LOCALAPPDATA%\Microsoft\Windows Terminal\Fragments\NAI-Atelier\launcher.json" (
      node "%PROJECT_DIR%\scripts\launcher-shell.mjs" --ensure-wt-fragment --project-dir "%PROJECT_DIR%" >nul 2>nul
    )
    set "NAI_WT_RELAUNCHED=1"
    start "" /wait "!WT_EXE!" -w new --size 78,23 new-tab -p "NAI Atelier" --title "NAI Atelier" -d "%PROJECT_DIR%" -- cmd.exe /d /c NaiPromptManager.bat %*
    if not errorlevel 1 exit /b 0
  )
)

if not defined WT_SESSION mode con: cols=78 lines=23 >nul 2>nul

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

set "NAI_LAUNCHER_LOOP=1"

:launch
cls
node "%PROJECT_DIR%\scripts\local-server.mjs" %*
set "NAI_EXIT_CODE=!ERRORLEVEL!"

if "!NAI_EXIT_CODE!"=="42" goto :launch

if not "!NAI_EXIT_CODE!"=="0" (
  echo.
  echo The launcher did not start a new server. Read the message above.
  pause
)
endlocal
exit /b !NAI_EXIT_CODE!
