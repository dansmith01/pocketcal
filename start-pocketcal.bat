@echo off
rem Builds (first time / after updates) and starts PocketCal, then opens it in your browser.
cd /d "%~dp0"
docker compose up -d --build
if errorlevel 1 (
  echo.
  echo Could not start PocketCal. Is Docker Desktop running?
  pause
  exit /b 1
)
timeout /t 2 /nobreak >nul
start "" http://localhost:8080
