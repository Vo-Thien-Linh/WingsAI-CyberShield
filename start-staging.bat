@echo off
title Khoi dong WINGS Staging (API ^& Selenium Test)
echo ===================================================================
echo   KHOI DONG WINGS STAGING (PORT 5434 - wings_staging)
echo ===================================================================

set "NODE_PATH=%~dp0backend\node_modules;%~dp0node_modules"
if "%STAGING_DATABASE_URL%"=="" (
    echo [LOI] Hay dat STAGING_DATABASE_URL trong moi truong cua phien staging.
    exit /b 1
)
if "%POSTGRES_STAGING_PASSWORD%"=="" (
    echo [LOI] Hay dat POSTGRES_STAGING_PASSWORD trong moi truong cua phien staging.
    exit /b 1
)
set "DATABASE_URL=%STAGING_DATABASE_URL%"

echo [1/9] Khoi dong Docker Staging DB (wings-pg-staging :5434)...
docker compose -f "%~dp0docker-compose.dev-db.yml" up -d --wait postgres-staging
if errorlevel 1 (
    echo [LOI] Khong bat duoc postgres-staging. Hay mo Docker Desktop truoc!
    pause
    exit /b 1
)

echo [2/9] Khoi tao schema + seed cho wings_staging (neu chua co)...
pushd "%~dp0backend"
node scripts\initializeStagingDatabase.js
if errorlevel 1 (
    popd
    echo [LOI] Khoi tao Staging DB that bai.
    pause
    exit /b 1
)
popd

echo [3/9] Giai phong cac cong 5000-5004, 8000-8001, 5173 (neu dang chay)...
for %%P in (5000 5001 5002 5003 5004 5173 8000 8001) do (
    for /f "tokens=5" %%a in ('netstat -aon ^| findstr :%%P ^| findstr LISTENING') do (
        taskkill /F /PID %%a >nul 2>&1
    )
)
timeout /t 1 >nul

echo [4/9] Khoi dong Platform API (Port 8000)...
start "Staging Platform API (:8000)" /D "%~dp0backend" "%ComSpec%" /k run_backend.bat
call :WAIT_FOR_URL "Platform API" "http://127.0.0.1:8000/api/health" 90 || goto STARTUP_FAILED

echo [5/9] Khoi dong AI Inference Service (Port 8001)...
start "Staging AI Service (:8001)" /D "%~dp0" "%ComSpec%" /k call services\ai-service\run.bat
call :WAIT_FOR_URL "AI Service" "http://127.0.0.1:8001/health" 180 || goto STARTUP_FAILED

echo [6/9] Khoi dong User Service (:5001) ^& Post Service (:5002)...
start "Staging User Service (:5001)" /D "%~dp0" "%ComSpec%" /k node --watch services\user-service\server.js
call :WAIT_FOR_URL "User Service" "http://127.0.0.1:5001/health" 60 || goto STARTUP_FAILED

start "Staging Post Service (:5002)" /D "%~dp0" "%ComSpec%" /k "set AI_SERVICE_URL=http://127.0.0.1:8001&& set FASTAPI_URL=http://127.0.0.1:8000&& node --watch services\post-service\server.js"
call :WAIT_FOR_URL "Post Service" "http://127.0.0.1:5002/health" 60 || goto STARTUP_FAILED

echo [7/9] Khoi dong Moderation (:5003) ^& Notification (:5004)...
start "Staging Moderation Service (:5003)" /D "%~dp0" "%ComSpec%" /k node --watch services\moderation-service\server.js
call :WAIT_FOR_URL "Moderation Service" "http://127.0.0.1:5003/health" 60 || goto STARTUP_FAILED

start "Staging Notification Service (:5004)" /D "%~dp0" "%ComSpec%" /k node --watch services\notification-service\server.js
call :WAIT_FOR_URL "Notification Service" "http://127.0.0.1:5004/health" 60 || goto STARTUP_FAILED

echo [8/9] Khoi dong API Gateway (:5000)...
start "Staging API Gateway (:5000)" /D "%~dp0" "%ComSpec%" /k node --watch gateway\server.js
call :WAIT_FOR_URL "API Gateway" "http://127.0.0.1:5000/api/gateway/routes" 30 || goto STARTUP_FAILED

echo [9/9] Khoi dong Frontend React Vite (:5173)...
start "Staging Frontend (:5173)" /D "%~dp0frontend" "%ComSpec%" /k npm run dev

echo.
echo ===================================================================
echo   WINGS STAGING SAN SANG!
echo   - Staging DB:  postgresql://wings_staging:***@127.0.0.1:5434/wings_staging
echo   - API Gateway: http://127.0.0.1:5000 (dung voi tests\api\WINGS_Local.postman_environment.json)
echo   - Frontend:    http://localhost:5173
echo   - Reset DB:    cd backend ^&^& node scripts\initializeStagingDatabase.js --reset
echo ===================================================================
pause
goto :EOF

:WAIT_FOR_URL
setlocal
set "WAIT_NAME=%~1"
set "WAIT_URL=%~2"
set /a WAIT_REMAINING=%~3
:WAIT_FOR_URL_RETRY
curl.exe -fsS --max-time 2 "%WAIT_URL%" >nul 2>&1
if not errorlevel 1 goto WAIT_FOR_URL_READY
if %WAIT_REMAINING% LEQ 0 goto WAIT_FOR_URL_FAILED
timeout /t 1 /nobreak >nul
set /a WAIT_REMAINING-=1
goto WAIT_FOR_URL_RETRY

:WAIT_FOR_URL_READY
echo       [OK] %WAIT_NAME% da san sang.
endlocal & exit /b 0

:WAIT_FOR_URL_FAILED
echo       [LOI] %WAIT_NAME% khong san sang sau %~3 giay: %~2
endlocal & exit /b 1

:STARTUP_FAILED
echo [LOI] Mot service Staging khong khoi dong kip.
pause
exit /b 1
