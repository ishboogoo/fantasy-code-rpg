@echo off
title Fantasy Code RPG: comparison test
cd /d "%~dp0"
if not exist run.mjs (
  echo This file has to stay in its folder. If you opened it inside the zip, unzip the whole thing first.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node is not installed on this computer. The game needs it too: https://nodejs.org
  pause
  exit /b 1
)
node run.mjs --try %*
echo.
pause
