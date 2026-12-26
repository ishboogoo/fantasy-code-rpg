@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node is not installed on this computer. The game needs it too: https://nodejs.org
  pause
  exit /b 1
)
node run.mjs %*
pause
