@echo off
setlocal
cd /d "%~dp0"
title M. M. Ali Poultry - Software
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or is not available in PATH.
  echo Install Node.js LTS, then reopen this file.
  pause
  exit /b 1
)
node "%~dp0scripts\start-client.cjs"
set "launcher_exit=%errorlevel%"
if not "%launcher_exit%"=="0" (
  echo.
  echo Software could not start. Read the error above.
  pause
)
exit /b %launcher_exit%
