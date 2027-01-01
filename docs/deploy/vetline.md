# VetLine · Cambio de dominio

La web se publica en `vetline.app` y la API propuesta en `api.vetline.app`. Prepará primero la API para que la web nueva siga trabajando con la base de Hetzner.

## Servidor existente

1. En DNS apuntá el registro A de `api.vetline.app` a la IPv4 del VPS. Revisá que cualquier registro AAAA llegue al mismo servidor.
2. Guardá copias privadas de `.env.prod` y del `Caddyfile` local fuera del repositorio. En `.env.prod`, sumá `api.vetline.app` a `DJANGO_ALLOWED_HOSTS` y `https://vetline.app` a `CORS_ALLOWED_ORIGINS` y `CSRF_TRUSTED_ORIGINS`. Conservá las entradas anteriores, separadas por comas.
3. Seguí la [actualización del VPS](actualizar.md). El script actualiza Django y Celery. Caddy se configura aparte.
4. Para conservar la dirección anterior, agregá `, api.vetline.app` a la lista de dominios del bloque de la API en el Caddyfile local. Mantené los ajustes de tu instalación. Dejá `CADDY_CONFIG` sin definir si usás el archivo raíz. Para instalaciones nuevas con un único dominio, la plantilla usa `CADDY_CONFIG=./deploy/Caddyfile.vetline`.
5. Validá el archivo antes de recrear solo el proxy desde la raíz del proyecto.

~~~bash
dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml "$@"; }
dc run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile &&
dc up -d --no-deps --force-recreate caddy
curl -sS -o /dev/null -w '%{http_code}\n' https://api.vetline.app/api/clinic/
~~~

Esperá un 401 sin sesión. Comprobá también que siga respondiendo el dominio anterior.

## Web

En el proyecto de Vercel agregá `vetline.app` y configurá los registros DNS indicados para ese proyecto. Establecé `VITE_API_URL=https://api.vetline.app` en producción y volvé a desplegar el frontend. Verificá el acceso a la clínica, el panel de plataforma y la URL de las solicitudes en la pestaña Red. Conservá el dominio anterior hasta validar las invitaciones ya enviadas.

El navegador separa el almacenamiento por origen. Al cambiar de dominio hay que iniciar sesión y ajustar las preferencias locales. En el mismo dominio, la app migra las claves al abrirse.

## Compatibilidad

El directorio del VPS, los nombres de proyecto Compose, los volúmenes, las cuentas de PostgreSQL y la carpeta de respaldos mantienen sus identificadores actuales. Cambiarlos junto con la marca puede hacer que el servidor arranque con volúmenes vacíos. Se conservan también los identificadores deterministas de la demo y los valores usados para validar sesiones y vistas previas de importación.
