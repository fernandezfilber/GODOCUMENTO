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
# Opcional: configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en .env
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/health`
