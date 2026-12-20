@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if %errorlevel% neq 0 (
  echo.
  echo [!] Node.js no esta instalado en este PC.
  echo Descargalo gratis en: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Instalando dependencias de MacDeck por primera vez...
  call npm install
  if %errorlevel% neq 0 (
    echo Error instalando dependencias.
    pause
    exit /b 1
  )
)

echo Iniciando MacDeck en la bandeja del sistema...
wscript.exe "%~dp0windows\launch-hidden.vbs"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8877/studio/"
exit /b 0
