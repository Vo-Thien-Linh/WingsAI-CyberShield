@echo off
title NexusSocial Express Node.js Backend
echo =======================================================
echo KHOI DONG BACKEND EXPRESS NODE.JS - NEXUSSOCIAL (PORT 5000)
echo =======================================================
:: Kiem tra cong 5000
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\check-wings-ports.ps1" -Ports "5000"
if errorlevel 1 (
    pause
    exit /b 1
)

npm start
pause
