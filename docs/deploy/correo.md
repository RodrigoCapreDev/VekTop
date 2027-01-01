# VetLine · Guía de correo transaccional (Resend → Amazon SES)

Esta guía cubre únicamente los **correos que salen desde la aplicación** (invitaciones de clínicas y usuarios, recupero de contraseña y recordatorios de turnos). Mantiene separado el dominio principal `vetline.app` para correo humano (`hola@vetline.app`) y evita depender de un único proveedor.

---

## 1. Arquitectura elegida

```mermaid
flowchart LR
  API["Django API (backend)"] -->|"transaction.on_commit()"| Redis["Redis"]
  Beat["Celery Beat (recordatorios)"] --> Redis
  Redis --> Worker["Celery Worker (red outbound)"]
  Worker -->|"django-anymail (HTTPS 443)"| ESP["Resend hoy / Amazon SES mañana"]
  ESP -->|"SPF + DKIM + DMARC (mail.vetline.app)"| Inbox["Bandeja del usuario o tutor"]
```

### Por qué esta arquitectura encaja con VetLine

- **API HTTPS en vez de SMTP:** Hetzner bloquea los puertos SMTP salientes (25 y 465) en servidores nuevos por defecto. Usando `django-anymail` todo sale por HTTPS (puerto 443).
- **Desacoplado del proveedor:** cambiar de **Resend** (USD 0/mes hasta 3.000 mails/mes y 100/día) a **Amazon SES** (USD 0,10 cada 1.000 mails sin piso mensual) es un cambio de variables en `.env.prod`, sin reescribir lógica de envío.
- **Envío asincrónico desde Celery:** en [docker-compose.prod.yml](../../docker-compose.prod.yml) el servicio `celery` ya tiene la red `outbound` y reintentos sin frenar las peticiones de Gunicorn.
- **Subdominio dedicado (`mail.vetline.app`):** protege la reputación de `vetline.app` si algún tutor carga mal su correo y genera rebotes.

> [!IMPORTANT]
> Nunca envíes correos reales desde la demo de San Roque ni desde pruebas automatizadas. En desarrollo y tests el proveedor por defecto debe seguir siendo `dummy` o `console`, y los correos reales solo se habilitan cuando se configura explícitamente `EMAIL_PROVIDER` en `.env.prod`.

---

## 2. Paso 1 · Configurar Resend y Cloudflare DNS

### 2.1. Crear la cuenta y registrar el subdominio en Resend

1. Creá tu cuenta en [Resend](https://resend.com).
2. En **Domains → Add Domain**, cargá **`mail.vetline.app`** (no la raíz `vetline.app`).
3. Elegí la región **São Paulo (`sa-east-1`)** si está disponible (o **North Virginia `us-east-1`**).

### 2.2. Cargar registros DNS en Cloudflare

Resend te va a mostrar los registros exactos (DKIM y SPF sobre un subdominio técnico como `send.mail.vetline.app`). Cargalos en **Cloudflare → DNS → Records** con el proxy desactivado (**Solo DNS / nube gris**):

| Tipo    | Nombre (ejemplo)           | Contenido                                                                  | Proxy     |
| ------- | -------------------------- | -------------------------------------------------------------------------- | --------- |
| `TXT` | `resend._domainkey.mail` | Clave pública DKIM que entrega Resend                                     | Nube gris |
| `MX`  | `send.mail`              | Servidor de retorno de rebotes que entrega Resend                          | Nube gris |
| `TXT` | `send.mail`              | `v=spf1 include:amazonses.com ~all` *(usar el valor exacto de Resend)* | Nube gris |
| `TXT` | `_dmarc.mail`            | `v=DMARC1; p=none; rua=mailto:dmarc@vetline.app; adkim=s; aspf=s`        | Nube gris |

> [!TIP]
> Arrancá con `p=none` en DMARC durante las primeras 2 semanas para verificar que todos los correos pasen SPF y DKIM sin falsos positivos. Cuando confirmes que está todo alineado, subilo a `p=quarantine`.

4. Volvé a Resend y tocá **Verify DNS Records**. Suele validarse en pocos minutos en Cloudflare.

### 2.3. Crear la API Key con permisos mínimos

1. En Resend, andá a **API Keys → Create API Key**.
2. Nombre sugerido: `vetline-prod-hetzner`.
3. Permiso: **Sending access** (no Full access).
4. Dominio: restringido solo a **`mail.vetline.app`**.
5. Guardá la clave `re_...` en tu gestor de contraseñas (se muestra una sola vez).

---

## 3. Paso 2 · Integración técnica en VetLine

### 3.1. Dependencia en backend

En [requirements.txt](../../backend/requirements.txt):

```text
django-anymail>=12,<14
```

*(Cuando decidas migrar a Amazon SES, cambiás esa línea a `django-anymail[amazon-ses]>=12,<14`, que agrega `boto3`.)*

### 3.2. Variables de entorno (`.env.prod` y `docker-compose.prod.yml`)

Agregá las variables en [.env.prod.example](../../.env.prod.example) y en tu `.env.prod` del VPS:

```dotenv
# Proveedor de correo: dummy (desactivado), console (logs), resend, ses
EMAIL_PROVIDER=resend
DEFAULT_FROM_EMAIL=VetLine <avisos@mail.vetline.app>
# Opcional: dejar vacío si todavía no tenés casilla soporte@vetline.app
EMAIL_REPLY_TO=
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxx

# Orígenes públicos para armar enlaces en los correos
FRONTEND_PUBLIC_URL=https://vetline.app
FRONTEND_PANEL_URL=https://panel.vetline.app
```

> [!TIP]
> Para crear `soporte@vetline.app` gratis y sin servidor de correo propio, en **Cloudflare → Email → Email Routing** activá el servicio, creá la dirección `soporte@vetline.app` y apuntala a tu Gmail. Mientras tanto, dejá `EMAIL_REPLY_TO=` vacío (el servidor omite el encabezado `Reply-To`).

> [!WARNING]
> En [docker-compose.prod.yml](../../docker-compose.prod.yml), el bloque `x-app.environment` lista de forma explícita qué variables entran a los contenedores `backend`, `celery` y `celery-beat`. Acordate de reenviar allí todas las variables nuevas (`EMAIL_PROVIDER`, `DEFAULT_FROM_EMAIL`, `RESEND_API_KEY`, `FRONTEND_PUBLIC_URL`, `FRONTEND_PANEL_URL` y las futuras de `AWS_*`).

### 3.3. Configuración desacoplada en Django

En [settings.py](../../backend/config/settings.py):

1. Sumar `"anymail"` a `INSTALLED_APPS`.
2. Reemplazar el `EMAIL_BACKEND` fijo por una selección por entorno:

```python
EMAIL_PROVIDER = os.getenv("EMAIL_PROVIDER", "dummy").strip().lower()
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "VetLine <avisos@mail.vetline.app>")
SERVER_EMAIL = DEFAULT_FROM_EMAIL
FRONTEND_PUBLIC_URL = os.getenv("FRONTEND_PUBLIC_URL", "https://vetline.app").rstrip("/")
FRONTEND_PANEL_URL = os.getenv("FRONTEND_PANEL_URL", "https://panel.vetline.app").rstrip("/")

if EMAIL_PROVIDER == "resend":
    EMAIL_BACKEND = "anymail.backends.resend.EmailBackend"
    ANYMAIL = {"RESEND_API_KEY": required("RESEND_API_KEY")}
elif EMAIL_PROVIDER == "ses":
    EMAIL_BACKEND = "anymail.backends.amazon_ses.EmailBackend"
    ANYMAIL = {
        "AMAZON_SES_CLIENT_PARAMS": {
            "region_name": os.getenv("AWS_SES_REGION", "sa-east-1"),
            "aws_access_key_id": required("AWS_ACCESS_KEY_ID"),
            "aws_secret_access_key": required("AWS_SECRET_ACCESS_KEY"),
        }
    }
elif EMAIL_PROVIDER == "console":
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
else:
    EMAIL_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
```

### 3.4. Buenas prácticas al enviar desde Django + Celery

- **Despachar siempre después del commit:** usá `transaction.on_commit(lambda: tarea.delay(...))` para no mandar un correo si la transacción de base de datos se revierte.
- **No guardar secretos ni tokens en logs ni en `AuditEvent`/`PlatformEvent`:** al pasar argumentos a Celery para una invitación, asegurate de que el enlace venza y sea de un solo uso (como ya hace [platform_api.py](../../backend/clinics/platform_api.py)) y no imprimas el token en logs.
- **Control por clínica:** cada administrador puede activar o desactivar los recordatorios automáticos de turnos en **Configuración → Clínica → Notificaciones por correo** (`email_notifications_enabled`). Al desactivarlo se cancelan los recordatorios pendientes de esa clínica.
- **Formato de remitente y respuestas:**
  - Correos de plataforma (invitación de clínica, recupero de clave): `From: VetLine <avisos@mail.vetline.app>` y `Reply-To` opcional (solo si configurás `EMAIL_REPLY_TO`).
  - Recordatorios a tutores: `From: Clínica San Roque · VetLine <avisos@mail.vetline.app>` y `Reply-To` opcional al correo de la clínica (para que si el cliente responde «¿puedo pasar a las 17?», le llegue a la clínica y no a una casilla sin atender).
- **Texto plano + HTML simple:** mandá siempre `EmailMultiAlternatives` (texto plano limpio + HTML sobrio sin imágenes externas pesadas). Mejora la llegada a bandeja principal en Gmail y Outlook.
- **Guardar `provider_ref`:** con `django-anymail`, tras `msg.send()`, el ID queda en `msg.anymail_status.message_id`, listo para guardarse en `Reminder.provider_ref`.

---

## 4. Paso 3 · Plan de implementación en 3 etapas

Conviene construirlo en 3 ramas chicas y reversibles, probando cada una en producción antes de pasar a la siguiente:

### Etapa 1 · Base de correo + Invitaciones de alta de clínica

- Agregar `django-anymail`, variables de entorno y módulo compartido de envío (p. ej. `backend/clinics/mail.py` o `backend/notifications/`).
- Al crear una clínica sin `defer_invitation` o al ejecutar `invite` en [platform_api.py](../../backend/clinics/platform_api.py), disparar el correo de activación (`https://panel.vetline.app/activar#<token>`).
- **Respaldo operativo:** conservar el botón **Copiar enlace** y mostrar en la ficha si el correo salió o falló, con opción de reenviar (invalidando el enlace anterior).
- Pruebas unitarias usando `django.core.mail.outbox` (`locmem`) verificando contenido, vencimiento, no-envío ante rollback y manejo de fallo del proveedor.

### Etapa 2 · Recupero de contraseña e invitaciones de personal

- Flujo «¿Olvidaste tu contraseña?» con token de un solo uso con vencimiento corto (p. ej. 1 hora), rate limit en el endpoint y respuesta neutra (sin filtrar si el correo existe).
- Invitación opcional al crear usuarios en **Configuración → Usuarios** para que cada veterinario o recepcionista elija su propia clave en vez de compartirla manualmente.

### Etapa 3 · Recordatorios automáticos de turnos (Celery Beat)

- Aprovechar el modelo `Reminder` ya existente en [appointments/models.py](../../backend/appointments/models.py) y el contenedor `celery-beat` activo en Hetzner.
- Al agendar o reprogramar un turno de un tutor con correo cargado, programar un `Reminder(channel="email", scheduled_at=...)` (por ejemplo, 24 h antes) y cancelar los pendientes si el turno se cancela o cambia de horario.
- Tarea periódica en Celery Beat cada 5–10 minutos que toma lotes de `Reminder` vencidos (`status="pending"`, `scheduled_at <= now`), bloquea con `select_for_update(skip_locked=True)`, envía el correo con enlace público de confirmación y actualiza `status`, `sent_at`, `attempts` y `provider_ref`.
- Dejar el canal desacoplado (`channel="email"` / `"whatsapp"`) para enchufar WhatsApp después sobre la misma tabla.

---

## 5. Paso 4 · Verificación antes y después de publicar

### En local (desarrollo)

1. Usá `EMAIL_PROVIDER=console` en `.env.dev.local` para inspeccionar el asunto, destinatario y enlace directamente en `docker logs vektop-dev-celery_worker-1` sin enviar nada afuera.
2. En tests automatizados, Django usa automáticamente `locmem.EmailBackend` (no depende de red ni gasta cuota).

### En el VPS de Hetzner (prueba real con Resend)

1. Actualizá `.env.prod` con `EMAIL_PROVIDER=resend` y `RESEND_API_KEY=...`, y desplegá siguiendo [actualizar.md](actualizar.md).
2. Probá un envío controlado hacia una casilla tuya de Gmail y otra de Outlook/Hotmail desde el contenedor `celery` (el que tiene red `outbound`):

```bash
dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml "$@"; }
dc exec celery python manage.py test_email tu-casilla@gmail.com
```

3. En Gmail, abrí el mensaje → menú de tres puntos → **Mostrar original** y comprobá:
   - `SPF: PASS`
   - `DKIM: PASS` (con dominio `mail.vetline.app`)
   - `DMARC: PASS`
4. En el panel de Resend → **Emails**, verificá que aparezca como **Delivered**.

### Higiene para no caer en spam

- Filtrá dominios ficticios o locales antes de enviar (por ejemplo `@sanroque.local`, `@vetline.test`, `@example.com`) para no disparar rebotes en clínicas de demostración.
- Revisá una vez por semana la pestaña de **Bounces** en Resend: mantener la tasa de rebotes por debajo del 2% protege todo el dominio.

---

## 6. Paso 5 · Cuándo y cómo migrar a Amazon SES

### Cuándo conviene dar el salto

- Cuando el volumen diario se acerque a **70–80 correos/día** (aprox. 3–4 clínicas activas enviando recordatorios diarios) y no quieras pagar USD 20/mes fijos de Resend Pro.

### Pasos de migración (sin tocar el código de negocio)

1. En AWS Console → **Amazon SES** (región `sa-east-1` São Paulo o `us-east-1`):
   - Creá la identidad de dominio `mail.vetline.app` y cargá los 3 registros `CNAME` de DKIM + el `MX`/`TXT` de *Custom MAIL FROM* (`send-ses.mail.vetline.app`) en Cloudflare.
   - Solicitá **Request production access** (salir del sandbox), explicando que enviás solo correos transaccionales opt-in de VetLine (invitaciones, claves y recordatorios de turnos veterinarios) con manejo de rebotes. Suele aprobarse en 24–48 h.
   - Configurá una política de manejo de rebotes/quejas (SNS o webhooks de Anymail) para no reintentar casillas inexistentes.
2. Creá un usuario IAM exclusivo para VetLine con permiso mínimo (`ses:SendEmail` y `ses:SendRawEmail` restringido a `mail.vetline.app`).
3. En [requirements.txt](../../backend/requirements.txt), pasá `django-anymail` a `django-anymail[amazon-ses]` y reconstruí la imagen.
4. En `.env.prod`, cambiá solo:

```dotenv
EMAIL_PROVIDER=ses
AWS_SES_REGION=sa-east-1
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...
```

5. Recargá `backend`, `celery` y `celery-beat` con [actualizar.md](actualizar.md) y repetí la prueba del Paso 4.
