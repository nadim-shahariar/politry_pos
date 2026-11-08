@echo off
setlocal
cd /d "%~dp0"
title M. M. Ali Poultry - LAN HTTPS
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js LTS, then reopen this file.
  pause
  exit /b 1
)
node "%~dp0scripts\start-client.cjs" --lan
set "launcher_exit=%errorlevel%"
if not "%launcher_exit%"=="0" pause
exit /b %launcher_exit%
