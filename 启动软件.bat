@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (echo Install Node.js 22.13 or newer first.& pause& exit /b 1)
node -e "let [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<13))process.exit(1)"
if errorlevel 1 (echo Node.js 22.13 or newer is required.& pause& exit /b 1)
if not exist node_modules\better-auth (call npm ci --omit=dev --legacy-peer-deps --cache storage\npm-cache)
if errorlevel 1 (echo Dependency installation failed. Check network.& pause& exit /b 1)
start "" http://localhost:4390
node server\index.mjs
pause
