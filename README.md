# goDocumento

Plataforma SaaS mobile-first (navegación inferior en móviles + menú lateral en escritorio) para crear, firmar, organizar y convertir documentos PDF con arquitectura separada **Backend (Node.js + Prisma + MySQL + Redis)** y **Frontend (Next.js + Tailwind CSS)** en **Docker**.

## Arquitectura

- **`backend/`**: API REST en Node.js + TypeScript + Express, ORM **Prisma** sobre **MySQL 8**, sesiones/locks/rate-limit en **Redis**, generación real de PDF (`pdfkit`) y verificación criptográfica de Google (`google-auth-library`).
- **`frontend/`**: Aplicación **Next.js (App Router)** + Tailwind CSS con diseño adaptable móvil/escritorio y las 15 pantallas navegables del prototipo.
- **`docker-compose.yml`**: Orquesta `mysql`, `redis`, `backend` y `frontend`.

## Seguridad Implementada

1. **Bloqueo total de generación anónima**: Todos los endpoints de contratos, archivos, conversiones y empresa exigen `requireAuth` con JWT en cookie `HttpOnly` + sesión activa en Redis + validación de usuario en MySQL.
2. **Protección anti-recarga y contra duplicados**:
   - Solicitud de ticket único (`POST /api/contracts/generation-ticket`) consumido atómicamente en Redis (`GETDEL`).
   - Cabecera obligatoria `Idempotency-Key` persistida con restricción única `(userId, idempotencyKey)` en MySQL.
   - Bloqueo distribuido en Redis (`SET NX EX`) y control atómico de cuota mensual dentro de `prisma.$transaction`.
3. **Reconocimiento y vinculación de dispositivo**:
   - Cookie firmada HMAC-SHA256 `gd_device` (`HttpOnly`) + huella del navegador (`X-Device-Fingerprint`).
   - Los tokens JWT y sesiones están atados al `deviceId`; usar un token desde otro dispositivo o revocado se bloquea y audita.
   - Límite de cuentas gratuitas por dispositivo y panel en `/cuenta` para revocar dispositivos.
4. **Verificación real de cuentas Google**:
   - Validación criptográfica del ID Token contra Google JWKS (`OAuth2Client.verifyIdToken`), comprobando `aud`, `iss`, `sub` inmutable y **`email_verified === true`**.
5. **Rotación de Refresh Tokens con detección de reutilización**:
   - Si un refresh token ya rotado vuelve a presentarse, se revoca toda la familia de sesiones en MySQL y Redis.

## Arranque con Docker

```bash
cp .env.example .env
# Configura los correos de administrador y las credenciales de Mercado Pago en .env
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/health`

## Despliegue de producción con MySQL en la nube

La aplicación de producción se conecta al MySQL existente en `srv1622387.hstgr.cloud:3306`; no inicia un contenedor MySQL. No uses `root` desde la aplicación ni pongas su contraseña en archivos del proyecto. Como la contraseña administrativa se compartió durante la configuración, rótala en el panel del proveedor antes de publicar.

1. En MySQL Workbench, conéctate como administrador y ejecuta [`database/provision.production.sql`](./database/provision.production.sql). Sustituye `APP_DB_PASSWORD` en ese script por una contraseña larga y exclusiva para `godoc_app`. Si el proveedor lo permite, limita el usuario a la IP saliente fija del servidor de la aplicación. En el panel del hosting, permite la conexión remota desde esa misma IP. Si Hostinger muestra nombres de base de datos o usuarios con prefijo de cuenta, usa esos nombres en el script y la URL de conexión.
2. Copia `.env.production.example` como `.env.production` (en PowerShell: `Copy-Item .env.production.example .env.production`). Configura allí `DATABASE_URL` con el usuario `godoc_app`, su contraseña y la base `godocumento`; configura también los dominios HTTPS reales del frontend y API. Si la contraseña contiene caracteres reservados de URL, codifícala antes de colocarla en `DATABASE_URL`.
3. Genera secretos nuevos para Redis, JWT y `PASSWORD_PEPPER`. No reutilices los valores del entorno local.
4. Configura los orígenes HTTPS y la URL de callback de Google en Google Cloud, y coloca el mismo Client ID en `GOOGLE_CLIENT_ID` y `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
5. Despliega detrás de un proxy HTTPS y ejecuta:

   ```bash
   docker compose --env-file .env.production -f docker-compose.production.yml up -d --build
   ```

El backend aplica el esquema Prisma y carga los planes/plantillas al arrancar. La base y el usuario de la aplicación reciben permisos únicamente sobre `godocumento`; la contraseña administrativa de MySQL solo se usa desde Workbench para aprovisionar esa base y ese usuario. Los puertos de la aplicación están publicados en `127.0.0.1` para que un proxy HTTPS del mismo servidor los exponga.

## Inicio de sesión y verificación con Google

1. En [Google Cloud Console](https://console.cloud.google.com/), crea o selecciona un proyecto y configura **Google Auth Platform**: completa la información de la aplicación y, mientras esté en modo de pruebas, añade tu cuenta en **Test users**.
2. En **Clients**, crea un cliente OAuth de tipo **Web application**.
3. En **Authorized JavaScript origins**, añade `http://localhost:3000`.
4. En **Authorized redirect URIs**, añade `http://localhost:4000/api/auth/google/callback`.
5. Copia el ID de cliente y el secreto en el archivo `.env` de la raíz del proyecto:

   ```env
   GOOGLE_CLIENT_ID=tu-id-de-cliente.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=tu-secreto-de-cliente
   GOOGLE_REDIRECT_URI=http://localhost:4000/api/auth/google/callback
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=tu-id-de-cliente.apps.googleusercontent.com
   FRONTEND_URL=http://localhost:3000
   NEXT_PUBLIC_API_URL=http://localhost:4000/api
   ```

   `GOOGLE_CLIENT_ID` y `NEXT_PUBLIC_GOOGLE_CLIENT_ID` deben ser el mismo ID. El secreto solo se configura en el backend; no lo publiques ni lo agregues a `NEXT_PUBLIC_*`.
6. Reconstruye y levanta los servicios para que Next.js incorpore el ID público en el botón de Google:

   ```bash
   docker compose up -d --build
   ```

En producción, registra también el origen HTTPS del frontend y la URL HTTPS exacta de callback del backend en Google Cloud, y actualiza `FRONTEND_URL`, `GOOGLE_REDIRECT_URI` y `NEXT_PUBLIC_API_URL` en el entorno de despliegue. Usa siempre el mismo host en el navegador (por ejemplo, no alternes `localhost` y `127.0.0.1`).

## Planes, pagos y administración

- Los planes mensuales y anuales se cobran una sola vez por periodo a través de Checkout Pro de Mercado Pago; el plan anual aplica un **20% de descuento** sobre 12 mensualidades. No hay renovación automática.
- Configura `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET` y `MERCADO_PAGO_WEBHOOK_URL` en `.env`. La URL del webhook debe ser pública y apuntar a `https://tu-dominio/api/plans/webhook`; registra en Mercado Pago el evento de pagos y usa sus credenciales de prueba antes de producción.
- El acceso Premium solo se activa cuando el backend verifica con la API de Mercado Pago el pago aprobado, la moneda y el importe. La página de retorno por sí sola no concede acceso.
- Para dar acceso manualmente, configura `ADMIN_EMAILS` con una o más direcciones separadas por comas. La cuenta debe existir y tener el correo verificado con Google; vuelve a iniciar sesión para habilitar **Administración de usuarios**, donde puedes asignar planes mensuales o anuales. Las asignaciones quedan en el registro de auditoría.
- `NEXT_PUBLIC_WHATSAPP_NUMBER` acepta el número de soporte en formato internacional, solo dígitos. El centro de ayuda lo usa para abrir una conversación de WhatsApp; no envía mensajes automáticamente.
- El plan Gratis incluye **2 contratos y 3 conversiones al mes**, sin biblioteca, subidas ni almacenamiento de archivos. Los resultados convertidos se descargan durante las primeras 24 horas y luego se eliminan automáticamente; las fichas de contratos permanecen disponibles para consulta y firma.
