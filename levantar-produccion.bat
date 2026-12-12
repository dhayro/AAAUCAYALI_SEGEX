@echo off
REM Levanta el sistema SEGEX en produccion con pm2
REM API en 3003 - Web en 3004 (el tunel de Cloudflare usa el 3004)
REM Con doble clic se abre una ventana que se queda abierta para ver el resultado.

if not "%~1"=="run" (
  cmd /k ""%~f0" run"
  exit /b
)

cd /d "%~dp0"

echo [1/3] API de SEGEX (3003)
call pm2 delete segex-api >nul 2>&1
call pm2 start "%~dp0seguimiento-documentos-backend\src\app.js" --name segex-api --interpreter node --cwd "%~dp0seguimiento-documentos-backend"

echo [2/3] Web de SEGEX (3004)
call pm2 delete segex-web >nul 2>&1
call pm2 start "%~dp0seguimiento-documentos-frontend\node_modules\vite\bin\vite.js" --name segex-web --cwd "%~dp0seguimiento-documentos-frontend" -- preview --host 0.0.0.0 --port 3004 --strictPort

echo [3/3] Guardando lista de procesos
call pm2 save
call pm2 list

echo.
echo Listo. Revisa arriba que segex-api y segex-web esten "online".
