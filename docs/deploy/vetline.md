# VetLine · Cambio de dominio

El mismo proyecto de Cloudflare Pages sirve tres dominios. El frontend elige la vista según el dominio. La API sigue en Hetzner.

| Dominio | Uso |
| --- | --- |
| `vetline.app` | Portada, páginas públicas de clínicas y confirmaciones |
| `panel.vetline.app` | Ingreso, activación y sistema de la clínica |
| `admin.vetline.app` | Administración general de VetLine |
| `api.vetline.app` | Django en Hetzner |

**Antes de publicar las redirecciones en main**, comprobá HTTPS en la API y asociá los tres dominios de la web al mismo proyecto Pages. Esperá que los tres figuren activos y respondan por HTTPS. Mientras siga desplegada la versión anterior, los subdominios pueden mostrar la portada.

Las sesiones de administración y clínica quedan en orígenes distintos. La autorización sigue a cargo de Django. Esta separación de navegación por sí sola no restringe el acceso a la API de plataforma. En desarrollo, Vercel y los enlaces de prueba de Pages se conservan las rutas de un solo dominio.

## Servidor existente

1. En DNS apuntá el registro A de `api.vetline.app` a la IPv4 del VPS. Revisá que cualquier registro AAAA llegue al mismo servidor.
2. Guardá copias privadas de `.env.prod` y del `Caddyfile` local fuera del repositorio. En `.env.prod`, sumá `api.vetline.app` a `DJANGO_ALLOWED_HOSTS` y los tres orígenes `https://vetline.app`, `https://panel.vetline.app` y `https://admin.vetline.app` a **ambas** listas `CORS_ALLOWED_ORIGINS` y `CSRF_TRUSTED_ORIGINS`. Conservá las entradas anteriores, separadas por comas.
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

## Web en Cloudflare Pages

1. En **Workers & Pages** elegí crear una aplicación de tipo **Pages** e importar un repositorio Git. Autorizá la integración con GitHub para `RodrigoCapreDev/VetLine`.
2. Configurá la compilación según la tabla. Si el nombre sugerido está ocupado, elegí otro. Solo cambia el subdominio de prueba.
3. Desplegá y probá la dirección asignada en `*.pages.dev`. Recargá directamente `/login` y `/plataforma`. Para probar autenticación desde esa dirección agregá solo ese origen exacto a CORS y CSRF en Django y recreá el backend.
4. Cuando funcione la API por HTTPS, agregá `vetline.app`, `panel.vetline.app` y `admin.vetline.app` en **Custom domains** del proyecto Pages. Anotá cualquier registro previo antes de confirmar el cambio DNS propuesto. Conservá el registro de `api` hacia Hetzner.
5. Verificá la portada, el acceso, una recarga de la agenda y el panel de plataforma. En Red, los pedidos a `/api/` deben salir hacia `https://api.vetline.app`. Mantené Vercel disponible durante la transición.

| Campo | Valor |
|---|---|
| Proyecto sugerido | `vetline` |
| Rama de producción | `main` |
| Directorio raíz | `frontend` |
| Comando de compilación | `npm run build` |
| Directorio de salida | `dist` |
| Variable pública de producción | `VITE_API_URL=https://api.vetline.app` |

Pages define `CF_PAGES=1`. Vite usa la API de Hetzner por defecto en ese entorno. Para previews con un backend de pruebas, configurá su origen HTTPS en `VITE_API_URL` de Preview. No cargues secretos de Django o PostgreSQL en Pages. El enrutamiento SPA usa el fallback nativo a `index.html`. Evitá agregar un `404.html` en la raíz de `dist`.

### Comprobar HTTPS y CORS sin credenciales

~~~bash
for origin in https://vetline.app https://panel.vetline.app https://admin.vetline.app; do
  curl -sS -D - -o /dev/null -H "Origin: $origin" https://api.vetline.app/api/clinic/
done
~~~

Esperá HTTP 401 y un encabezado `Access-Control-Allow-Origin` igual a cada origen consultado. Si falla TLS, revisá el DNS de la API, el bloque de Caddy y `dc logs --tail 80 caddy`.

Después de publicar, verificá que `vetline.app/login` lleve al panel y `vetline.app/plataforma` a la administración. Las invitaciones nuevas usan `panel.vetline.app/activar`. Los enlaces anteriores mantienen el fragmento de activación durante el cambio de dominio.

El navegador separa el almacenamiento por origen. Al cambiar de dominio hay que iniciar sesión y ajustar las preferencias locales. En el mismo dominio, la app migra las claves al abrirse.

## Compatibilidad

El directorio del VPS, los nombres de proyecto Compose, los volúmenes, las cuentas de PostgreSQL y la carpeta de respaldos mantienen sus identificadores actuales. Cambiarlos junto con la marca puede hacer que el servidor arranque con volúmenes vacíos. Se conservan también los identificadores deterministas de la demo y los valores usados para validar sesiones y vistas previas de importación.
