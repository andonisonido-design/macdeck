@echo off
title MacDeck - Configurar Firewall de Windows
echo Abriendo puerto TCP 8877 en el Firewall de Windows para MacDeck...
netsh advfirewall firewall delete rule name="MacDeck Server (TCP 8877)" >nul 2>&1
netsh advfirewall firewall add rule name="MacDeck Server (TCP 8877)" dir=in action=allow protocol=TCP localport=8877 profile=private,domain
if %errorlevel%==0 (
  echo.
  echo [OK] Puerto 8877 abierto correctamente. Ya puedes conectar tu movil Android por Wi-Fi.
) else (
  echo.
  echo [!] Ejecuta este archivo como Administrador (clic derecho -^> Ejecutar como administrador).
)
echo.
pause
