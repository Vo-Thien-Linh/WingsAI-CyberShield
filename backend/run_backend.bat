@echo off
title WINGS FastAPI Backend
echo =======================================================
echo KHOI DONG BACKEND FASTAPI - WINGS (PORT 8000)
echo Swagger Docs: http://localhost:8000/docs
echo =======================================================
:: Kiem tra cong 8000
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\check-wings-ports.ps1" -Ports "8000"
if errorlevel 1 (
    pause
    exit /b 1
)

if exist .venv\Scripts\python.exe (
    .venv\Scripts\python.exe main.py
) else (
    python main.py
)
pause

