@echo off
title Dung toan bo WINGS Microservices
echo ===================================================================
echo   DUNG TOAN BO DICH VU WINGS (PORTS 5000-5004, 5173, 8000-8001)
echo ===================================================================
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ports = @(5000,5001,5002,5003,5004,5173,8000,8001); $pids = Get-NetTCPConnection -LocalPort $ports -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if (-not $pids) { Write-Host '[OK] Khong co dich vu WINGS nao dang chay.'; exit 0 }; foreach ($p in $pids) { $proc = Get-Process -Id $p -ErrorAction SilentlyContinue; if ($proc) { Write-Host ('[-] Dung ' + $proc.ProcessName + ' (PID ' + $p + ')...'); Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }; Write-Host '[OK] Da dung sach toan bo dich vu WINGS.'"
pause
