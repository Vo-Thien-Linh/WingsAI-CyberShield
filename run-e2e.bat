@echo off
setlocal enabledelayedexpansion
title WINGS CyberShield - Chay Bo Kiem Thu E2E Selenium (E2E-01..E2E-06)

set "ROOT_DIR=%~dp0"
set "E2E_DIR=%ROOT_DIR%tests\e2e"
set "VENV_DIR=%E2E_DIR%\.venv"
set "PYTHON_EXE=%VENV_DIR%\Scripts\python.exe"
set "PIP_EXE=%VENV_DIR%\Scripts\pip.exe"
set "PYTEST_EXE=%VENV_DIR%\Scripts\pytest.exe"

set "DO_RESET_DB=0"
set "PYTEST_ARGS="

:PARSE_ARGS
if "%~1"=="" goto AFTER_ARGS
if /I "%~1"=="--headless" (
    set "HEADLESS=true"
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--reset-db" (
    set "DO_RESET_DB=1"
    shift
    goto PARSE_ARGS
)
if /I "%~1"=="--browser" (
    set "BROWSER=%~2"
    shift
    shift
    goto PARSE_ARGS
)
set "PYTEST_ARGS=%PYTEST_ARGS% %1"
shift
goto PARSE_ARGS

:AFTER_ARGS
echo ===================================================================
echo   WINGS E2E SELENIUM TEST RUNNER (E2E-01 -^> E2E-06)
echo ===================================================================

where python >nul 2>&1
if errorlevel 1 (
    echo [LOI] Khong tim thay Python trong PATH. Vui long cai Python 3.10+ truoc!
    exit /b 1
)

if not exist "%PYTHON_EXE%" (
    echo [1/4] Tao moi truong ao Python tai tests\e2e\.venv ...
    python -m venv "%VENV_DIR%"
    if errorlevel 1 (
        echo [LOI] Khong tao duoc virtualenv tests\e2e\.venv.
        exit /b 1
    )
)

if not exist "%PYTEST_EXE%" (
    echo [2/4] Cai dat thu vien E2E tu tests\e2e\requirements.txt ...
    "%PIP_EXE%" install -r "%E2E_DIR%\requirements.txt"
    if errorlevel 1 (
        echo [LOI] Cai dat requirements.txt that bai.
        exit /b 1
    )
) else (
    echo [1-2/4] Moi truong ao tests\e2e\.venv da san sang.
)

if "%DO_RESET_DB%"=="1" (
    echo [2.5/4] Reset Staging Database ve trang thai sach ...
    pushd "%ROOT_DIR%backend"
    node scripts\initializeStagingDatabase.js --reset
    if errorlevel 1 (
        popd
        echo [LOI] Reset Staging DB that bai.
        exit /b 1
    )
    popd
)

echo [3/4] Don anh chup man hinh cu trong tests\e2e\reports\screenshots ...
if exist "%E2E_DIR%\reports\screenshots" (
    rmdir /s /q "%E2E_DIR%\reports\screenshots" >nul 2>&1
)
mkdir "%E2E_DIR%\reports\screenshots" >nul 2>&1

echo [4/4] Dang chay Selenium E2E Tests (can start-staging.bat dang bat)...
echo.
pushd "%ROOT_DIR%"
"%PYTEST_EXE%" tests\e2e %PYTEST_ARGS%
set "TEST_EXIT=%ERRORLEVEL%"
popd

echo.
echo ===================================================================
if "%TEST_EXIT%"=="0" (
    echo   KET QUA: PASS TOAN BO CAC LUONG E2E!
) else (
    echo   KET QUA: CO LUONG FAILED ^(exit code: %TEST_EXIT%^)
)
echo   - Bao cao HTML:  %E2E_DIR%\reports\e2e_report.html
echo   - Anh bang chung: %E2E_DIR%\reports\screenshots\
echo ===================================================================

exit /b %TEST_EXIT%
