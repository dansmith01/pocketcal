@echo off
rem Stops the PocketCal container. Your projects stay in the data folder.
cd /d "%~dp0"
docker compose down
