@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 goto :node
if exist "node_modules\.bin\vite.cmd" goto :preview
call npm ci --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto :failed
:preview
echo Preview: http://127.0.0.1:5177/tools/mobile-preview.html
echo Keep this window open. Press Ctrl+C to stop.
call npm run preview:win
if errorlevel 1 goto :failed
exit /b 0
:node
echo Please install Node.js 24 LTS and reopen this file.
:failed
pause
exit /b 1
