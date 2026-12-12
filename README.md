# AAAUCAYALI_SEGEX
Sistema de seguimientos de expedientes

## Requisitos
- Node.js 22 o superior
- MySQL o MariaDB, con una base llamada `seguimiento_documentos`
- pm2 (opcional, para dejar el sistema corriendo en producción): `npm install -g pm2`

## Estructura
- `seguimiento-documentos-backend/`: API (Express + Sequelize), puerto 3003.
- `seguimiento-documentos-frontend/`: interfaz (React + Vite), puerto 3004 en producción.

## 1. Backend

```bash
cd seguimiento-documentos-backend
npm install
```

Crea el archivo `.env` en `seguimiento-documentos-backend/` con estas variables (los valores los defines tú, no se suben a git):

```
PORT=3003
NODE_ENV=development
DB_HOST=
DB_USER=
DB_PASSWORD=
DB_NAME=seguimiento_documentos
DB_DIALECT=mysql
JWT_SECRET=
POSTMAN_API_KEY=
DECOLECTA_API_KEY=
```

Comandos:

```bash
npm run dev      # desarrollo, se reinicia con cada cambio (nodemon)
npm start        # producción: node src/app.js
npm run init-db  # solo si necesitas crear datos iniciales
```

La carpeta `uploads/` se crea sola al arrancar. Ahí se guardan los archivos que suben los usuarios; no está en git.

## 2. Frontend

```bash
cd seguimiento-documentos-frontend
npm install
```

Crea el archivo `.env` en `seguimiento-documentos-frontend/` (desarrollo) con:

```
VITE_API_URL=http://localhost:3003/api
VITE_PORT=5173
```

Comandos:

```bash
npm run dev      # desarrollo: http://localhost:5173
npm run build    # genera la carpeta dist/ para producción
npm run preview  # sirve dist/ en el puerto 3004
```

Para producción, `.env.production` ya trae la URL de la API.

## 3. Producción con pm2

Con el backend y el frontend instalados y compilados (`npm run build` en el frontend).

Ejecuta estos comandos desde la carpeta raíz del proyecto (`AAAUCAYALI_SEGEX`), no desde una subcarpeta. Antes revisa `pm2 list`: si `segex-api` y `segex-web` ya aparecen, no los inicies otra vez, usa `pm2 restart`.

```bash
cd seguimiento-documentos-backend
pm2 start src/app.js --name segex-api --interpreter node
cd ..

cd seguimiento-documentos-frontend
pm2 start node_modules/vite/bin/vite.js --name segex-web -- preview --host 0.0.0.0 --port 3004 --strictPort
cd ..

pm2 save
```

Comandos útiles:

```bash
pm2 list                 # ver procesos
pm2 restart segex-api    # reiniciar la API después de cambios en el backend
pm2 restart segex-web    # reiniciar la web (después de un npm run build nuevo)
pm2 logs segex-api       # ver el registro de la API
```

Si pm2 pierde los procesos después de un reinicio, vuelve a ejecutar los comandos de arriba y luego `pm2 save`.

## 4. Verificar que todo responde

```bash
curl http://localhost:3004/        # web: 200
curl http://localhost:3003/api/usuarios/select   # API: 401 sin sesión (esperado)
```

## Notas
- La conexión a SISGED necesita un token vigente, que se carga desde la pantalla de tokens SISGED (solo admin).
- Los cambios de código no se ven en producción hasta correr `npm run build` y reiniciar `segex-web`.
