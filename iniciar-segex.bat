@echo off
REM Inicia o reinicia el sistema SEGEX con pm2 (API en 3003 y web en 3004).
REM Ejecutar desde cualquier lugar: el script se posiciona en la carpeta del proyecto.

setlocal
cd /d "%~dp0"

where pm2 >nul 2>&1
if errorlevel 1 (
  echo pm2 no esta instalado. Ejecuta: npm install -g pm2
  pause
  exit /b 1
)

echo === API segex-api ===
pm2 describe segex-api >nul 2>&1
if errorlevel 1 (
  cd seguimiento-documentos-backend
  pm2 start src/app.js --name segex-api --interpreter node
  cd ..
) else (
  pm2 restart segex-api
)

echo === Web segex-web ===
pm2 describe segex-web >nul 2>&1
if errorlevel 1 (
  cd seguimiento-documentos-frontend
  pm2 start node_modules/vite/bin/vite.js --name segex-web -- preview --host 0.0.0.0 --port 3004 --strictPort
  cd ..
) else (
  pm2 restart segex-web
)

pm2 save
echo.
pm2 list
echo.
echo Listo. Web: http://localhost:3004   API: http://localhost:3003/api
pause
endlocal
