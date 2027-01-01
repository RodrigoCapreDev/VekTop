# Backend de VetLine en Ubuntu

Si el servidor ya está instalado, usá la [guía rápida de actualización y carga de la demo](actualizar.md).

La rama de infraestructura incluye el backend y sus dependencias de Git. El despliegue usa Docker Engine con Compose v2 o superior, desde la raíz del repositorio. El frontend se publica por separado. Este procedimiento no aplica migraciones.

## Antes de publicar

1. Apuntá el registro A de api.vetline.app a la IPv4 del VPS. Si hay AAAA, verificá que la IPv6 llegue a la misma máquina. Permití TCP 80 y 443, UDP 443 para HTTP/3 y SSH solo desde redes de administración. No publiques 8000, 5432 ni 6379.
2. Instalá Docker y el plugin Compose. Verificá que ningún otro proxy ocupe esos puertos. Caddy conserva certificados en caddy_data y gestiona la renovación.
3. Confirmá que el dominio del frontend sea el indicado en CORS_ALLOWED_ORIGINS y CSRF_TRUSTED_ORIGINS. Si usás el dominio de Vercel, reemplazá el origen propuesto o agregalo separado por coma. Usá HTTPS sin barra final. DJANGO_ALLOWED_HOSTS solo lleva nombres de host.
4. Usá una copia limpia del commit revisado. En el VPS creá una sola vez el archivo privado.

~~~sh
umask 077
cp -n .env.prod.example .env.prod
chmod 600 .env.prod
nano .env.prod
~~~

Generá cuatro secretos distintos con `openssl rand -hex 48` para Django, PostgreSQL (administrador y aplicación) y Redis. Configurá el login SMTP de Brevo, la clave SMTP y un remitente verificado. Usá comillas simples para valores literales con dólares. Nunca publiques la salida completa de compose config con secretos. Las variables exportadas de la terminal tienen precedencia sobre el archivo.

## Inicio y controles

~~~sh
docker compose --env-file .env.prod -f docker-compose.prod.yml config --quiet
docker compose --env-file .env.prod -f docker-compose.prod.yml build backend
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --wait db redis &&
docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm --no-deps backend python manage.py migrate --noinput &&
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --no-build --wait &&
docker compose --env-file .env.prod -f docker-compose.prod.yml exec backend python manage.py help platform_operator
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
docker compose --env-file .env.prod -f docker-compose.prod.yml logs --tail 60 backend celery celery-beat caddy
docker compose --env-file .env.prod -f docker-compose.prod.yml exec celery celery -A config.celery:app inspect ping
curl -I https://api.vetline.app/static/rest_framework/css/bootstrap.min.css
curl -i https://api.vetline.app/api/
~~~

El archivo estático debe responder 200. La ra?z de la API responde 404. La configuraci?n privada en /api/clinic/ requiere un token y una base migrada. La verificación del backend controla el socket TCP. Validá además el certificado y la conectividad real a PostgreSQL y Redis antes de poner datos en uso. La demo de Vercel continúa usando su propia ruta /api. Cuando se integre React, apuntar explícitamente a https://api.vetline.app o cambiar el proxy del frontend.

## Operación

- Compose carga .env.prod mediante --env-file. El servicio backend ejecuta check --deploy, collectstatic y Gunicorn. Las advertencias W005 y W021 son esperadas mientras se use HSTS de un día solo en el host de la API, sin precarga.
- Solo Caddy publica puertos. La base y Redis quedan en la red interna. El modo SSL desactivado de PostgreSQL es exclusivo para esta red del mismo host. Para bases externas usar TLS y validar los certificados. El administrador postgres solo recibe POSTGRES_ADMIN_PASSWORD en el contenedor de base. El script deploy/postgres/01-app-role.sql crea POSTGRES_USER sin permisos de administración al iniciar un volumen vacío. Si reutilizás una base, revisar previamente roles y permisos. Las extensiones que requieran privilegios adicionales se provisionan por separado.
- La contraseña inicial de PostgreSQL solo se configura al crear un volumen vacío. Cambiar el archivo no rota la contraseña de un clúster existente. Prepará copias externas cifradas y probá la restauración. Evitá down -v.
- Gunicorn arranca con dos procesos, Celery con un proceso y Beat con una sola instancia. Ajustar según memoria y carga. No hay tareas periódicas de negocio registradas todavía. Redis persiste por AOF, Beat usa su volumen y Celery ignora resultados.
- Antes de la primera migración definir el modelo de usuario y AUTH_USER_MODEL. Actualmente no existen apps propias con modelos. No incluir la migración en el arranque de los servicios. Una vez aprobado el esquema, versionar migraciones y aplicarlas como paso independiente controlado.
- Después de estos cambios, las imágenes locales anteriores requieren reconstrucción para incluir django-cors-headers. Usar docker compose --env-file .env.example up -d --build en desarrollo si se usan los valores de ejemplo.
