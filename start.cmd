@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
where node >nul 2>&1
if errorlevel 1 (
  echo Сначала установи Node.js 24 с https://nodejs.org/ и снова открой start.cmd.
  pause
  exit /b 1
)
node scripts\play.mjs %*
if errorlevel 1 (
  pause
  exit /b 1
)
popd
