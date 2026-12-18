# goDocumento

Plataforma SaaS mobile-first (navegación inferior en móviles + menú lateral en escritorio) para crear, firmar, organizar y convertir documentos PDF con arquitectura separada **Backend (Node.js + Prisma + MySQL + Redis)** y **Frontend (Next.js + Tailwind CSS)** en **Docker**.

## Arquitectura

- **`backend/`**: API REST en Node.js + TypeScript + Express, ORM **Prisma** sobre **MySQL 8**, sesiones/locks/rate-limit en **Redis**, generación real de PDF (`pdfkit`) y verificación criptográfica de Google (`google-auth-library`).
- **`frontend/`**: Aplicación **Next.js (App Router)** + Tailwind CSS con diseño adaptable móvil/escritorio y las 15 pantallas navegables del prototipo.
- **`docker-compose.yml`**: Despliega solo `backend` y `frontend` en producción. Reutiliza MySQL, Redis y Traefik existentes en la red externa `shared-infra`.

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

## Producción: cómo desplegar y cómo funciona

Este proyecto tiene un solo archivo Compose. No declara ni crea servicios `mysql` o `redis`: se conecta a `mysql_central` y `redis_central`, que deben estar activos en la red Docker externa `shared-infra`. Traefik también debe estar conectado a esa red, tener el entrypoint `websecure` y usar el resolver TLS `myresolver` (o el valor definido en `.env`).

1. En el servidor, copia `.env.example` a `.env` y completa los valores. `MYSQL_USER`, `MYSQL_PASSWORD` y `MYSQL_DATABASE` son los de la base existente; `REDIS_PASSWORD` debe coincidir con el Redis existente. No uses la contraseña root de MySQL. Si la contraseña MySQL contiene caracteres reservados en una URL, define `DATABASE_URL` con la contraseña codificada y los parámetros `sslcert=/run/secrets/mysql-ca.pem&sslaccept=strict`. Genera secretos exclusivos para JWT, cookie de dispositivo y `PASSWORD_PEPPER`.
2. Verifica que `godocumento.es` y `api.godocumento.es` apunten al servidor. En Google Cloud, registra `https://godocumento.es` y `https://api.godocumento.es/api/auth/google/callback`.
3. Revisa antes qué servicios va a iniciar Compose:

   ```bash
   docker compose config --services
   ```

   La salida debe ser únicamente `backend` y `frontend`. Despliega con:

   ```bash
   docker compose up -d --build
   ```

**Flujo:** Traefik recibe HTTPS y envía `godocumento.es` al frontend (puerto interno 3000) y `api.godocumento.es` al backend (puerto interno 4000). El backend llega a MySQL y Redis por los nombres `mysql_central` y `redis_central` dentro de `shared-infra`. El certificado CA público de MySQL debe estar en `mysql-ca.pem` en el servidor; Compose lo monta de solo lectura y Prisma verifica la cadena TLS (`sslaccept=strict`). El archivo se ignora en Git. No se publican puertos de MySQL ni Redis ni se crean volúmenes para ellos. Al iniciar, el backend ejecuta `prisma db push` y la carga inicial sobre la base existente.

## Inicio de sesión y verificación con Google

1. En [Google Cloud Console](https://console.cloud.google.com/), crea o selecciona un proyecto y configura **Google Auth Platform**: completa la información de la aplicación y, mientras esté en modo de pruebas, añade tu cuenta en **Test users**.
2. En **Clients**, crea un cliente OAuth de tipo **Web application**.
3. En **Authorized JavaScript origins**, añade `https://godocumento.es`.
4. En **Authorized redirect URIs**, añade `https://api.godocumento.es/api/auth/google/callback`.
5. Copia el ID de cliente y el secreto en el archivo `.env` de la raíz del proyecto:

   ```env
   GOOGLE_CLIENT_ID=tu-id-de-cliente.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=tu-secreto-de-cliente
   GOOGLE_REDIRECT_URI=https://api.godocumento.es/api/auth/google/callback
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=tu-id-de-cliente.apps.googleusercontent.com
   FRONTEND_DOMAIN=godocumento.es
   API_DOMAIN=api.godocumento.es
   NEXT_PUBLIC_API_URL=https://api.godocumento.es/api
   ```

   `GOOGLE_CLIENT_ID` y `NEXT_PUBLIC_GOOGLE_CLIENT_ID` deben ser el mismo ID. El secreto solo se configura en el backend; no lo publiques ni lo agregues a `NEXT_PUBLIC_*`.
6. Reconstruye y levanta los servicios para que Next.js incorpore el ID público en el botón de Google:

   ```bash
   docker compose up -d --build
   ```

Configura en Google Cloud los dominios HTTPS y el callback exacto que utiliza el despliegue.

## Planes, pagos y administración

- Los planes mensuales y anuales se cobran una sola vez por periodo a través de Checkout Pro de Mercado Pago; el plan anual aplica un **20% de descuento** sobre 12 mensualidades. No hay renovación automática.
- Los precios mensuales son **Personal S/4.90**, **Profesional S/9.90** y **Empresa S/19.90**. El monto que valida goDocumento es el cobro bruto de Mercado Pago; las comisiones que reducen el abono neto no cambian el precio ni impiden activar el plan.
- Configura `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET` y `MERCADO_PAGO_WEBHOOK_URL` en `.env`. La URL del webhook debe ser pública y apuntar a `https://tu-dominio/api/plans/webhook`; registra en Mercado Pago el evento de pagos y usa sus credenciales de prueba antes de producción.
- El acceso Premium solo se activa cuando el backend verifica con la API de Mercado Pago el pago aprobado, la moneda y el importe. La página de retorno por sí sola no concede acceso.
- Empresa incluye un equipo ilimitado que comparte empresa y contratos; solo el propietario gestiona invitaciones y la suscripción. Para enviar invitaciones configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM`. Los enlaces de invitación vencen en 7 días.
- Para dar acceso manualmente, configura `ADMIN_EMAILS` con una o más direcciones separadas por comas. La cuenta debe existir y tener el correo verificado con Google; vuelve a iniciar sesión para habilitar **Administración de usuarios**, donde puedes asignar planes mensuales o anuales. Las asignaciones quedan en el registro de auditoría.
- `NEXT_PUBLIC_WHATSAPP_NUMBER` acepta el número de soporte en formato internacional, solo dígitos. El centro de ayuda lo usa para abrir una conversación de WhatsApp; no envía mensajes automáticamente.
- El plan Gratis incluye **2 contratos y 3 conversiones al mes**, sin biblioteca, subidas ni almacenamiento de archivos. Los resultados convertidos se descargan durante las primeras 24 horas y luego se eliminan automáticamente; las fichas de contratos permanecen disponibles para consulta y firma.
