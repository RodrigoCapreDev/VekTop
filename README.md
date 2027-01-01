# VetLine — Toda tu veterinaria conectada.

[Configuración de vetline.app y la API](docs/deploy/vetline.md)

[Administración general y alta del primer operador](docs/administracion-clinicas.md)

[Cargar la demo de San Roque en local o en el VPS](docs/deploy/demo-agenda.md)

**[Comandos para actualizar el VPS y completar la demo](docs/deploy/actualizar.md)**

[Guía de correo transaccional (Resend → Amazon SES)](docs/deploy/correo.md)

Entorno local de recepción y agenda para clínicas veterinarias argentinas. Requiere Docker Desktop con contenedores Linux y Compose. Ejecutá desde la raíz.

## Inicio

Una sola vez en PowerShell, si todavía no existe .env

```powershell
Copy-Item .env.example .env
```

En macOS o Linux usá `cp .env.example .env`. Los valores de ejemplo y DEBUG son exclusivos para desarrollo.

```sh
docker compose up --build -d
docker compose ps
docker compose logs -f
```



## Primera prueba con PostgreSQL

El esquema incluye 35 modelos y el usuario personalizado accounts.User. No hay migración automática en el arranque. Usá una base nueva y aislada de desarrollo para la prueba. Si ya migraste auth.User en una base anterior, revisá la transición antes de aplicar estas migraciones. El PostgreSQL necesita btree_gist. En instalaciones nuevas de producción se crea en el script de inicio. Para un clúster existente debe habilitarlo su administrador.

Al autorizar la inicialización, desde la raíz, con los valores de ejemplo solo en desarrollo:

~~~sh
docker compose --env-file .env.example up -d --build
docker compose --env-file .env.example exec backend python manage.py migrate --plan
docker compose --env-file .env.example exec backend python manage.py migrate
docker compose --env-file .env.example exec backend python manage.py demo_san_roque
~~~

En una base de desarrollo vacía con DEBUG, el comando crea San Roque y muestra claves aleatorias para los usuarios nuevos. Guardá las credenciales en un lugar privado. En una demo existente completa ejemplos sin restablecer contraseñas. No uses datos reales en la demo.

En http://localhost:5173/login seleccioná Cuenta de clínica. La API ofrece POST /api/auth/login/ con email y password, POST /api/auth/refresh/ y GET /api/clinic/ con Authorization Bearer. Solo el administrador de la clínica puede hacer PUT /api/clinic/ con name, address y phone. El servidor toma la clínica del usuario y requiere una única sede activa. La agenda y los pacientes de la demo siguen en el navegador. El correo está desactivado.

## Verificación y cierre

```sh
docker compose exec backend python manage.py check --database default
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT 1"'
docker compose exec redis redis-cli ping
docker compose exec celery_worker celery -A config.celery:app inspect ping
docker compose logs --tail 20 celery_beat
docker compose exec frontend npm run build
docker compose down
```

PostgreSQL conserva los datos en pgdata. PostgreSQL y Redis solo se exponen en la red interna.

## Estructura propuesta

```text
backend/
  config/              settings, URLs y Celery
  manage.py
  Dockerfile
  requirements.txt
  clinics/             futuro · clínicas y contexto de acceso
  accounts/            futuro · usuarios, roles y JWT
  patients/            futuro · tutores y mascotas
  appointments/        futuro · turnos y alta express
  reminders/           futuro · tareas y proveedores
frontend/
  index.html
  package.json
  vite.config.js
  src/
    main.jsx
    style.css
    features/          futuro · agenda, tutores y pacientes
    shared/            futuro · cliente HTTP y componentes
docker-compose.yml
.env.example
README.md
```

## Modelo de datos

El [diseño funcional ampliado](docs/modelo-de-datos/README.md) reúne el circuito de pacientes, agenda, historia clínica, quirófano, comandas, caja y proveedores. Incluye el [DER por módulos](docs/modelo-de-datos/DER.md) y el [modelo DBML editable](docs/modelo-de-datos/vetline.dbml). Es una propuesta en revisión.

## Cloudflare Pages y Hetzner

[Guía de despliegue](docs/deploy/vetline.md). Pages compila `frontend` con `npm run build` y publica `dist`. Django, Celery y PostgreSQL siguen en el VPS.

## Vercel Services (respaldo durante la transición)

Importá el repositorio como un solo proyecto con raíz en el directorio que contiene vercel.json. Django recibe /api y /api/* con el prefijo intacto. Vite sirve el resto. Desde React usá rutas relativas al dominio como /api/turnos/. Mientras no haya endpoints, Django devuelve 404.

Para publicar solo la landing de demostración, dejá POSTGRES_HOST sin definir. Django arranca sin persistencia y, si falta DJANGO_SECRET_KEY, genera una clave temporal por proceso. Este modo no sirve para sesiones ni JWT entre instancias.

Para habilitar PostgreSQL, configurá en Preview y Production una DJANGO_SECRET_KEY aleatoria por entorno y las credenciales de PostgreSQL externo POSTGRES_HOST, POSTGRES_DB, POSTGRES_USER y POSTGRES_PASSWORD. POSTGRES_PORT vale 5432 y POSTGRES_SSLMODE vale require por defecto. Para dominios propios agregá DJANGO_ALLOWED_HOSTS con nombres separados por comas, sin esquema ni puerto. Se incluyen automáticamente los hosts de VERCEL_URL, VERCEL_BRANCH_URL y VERCEL_PROJECT_PRODUCTION_URL cuando están disponibles. Dejá DJANGO_DEBUG sin definir.

Vercel inyecta BACKEND_URL en frontend. El proxy de desarrollo puede usarla si está disponible. No la configures manualmente ni la expongas con VITE_. La compilación estática usa las rutas públicas. Compose usa DOCKER_API_URL únicamente en desarrollo.

Para probar en Linux, macOS o WSL con Node.js, Python y uv instalados, desde la raíz exportá las variables de Django y PostgreSQL en la terminal y ejecutá `npx vercel dev --local`. Usá una base de prueba accesible desde esa terminal. El host db solo existe dentro de Compose. El devCommand usa uv para ejecutar Gunicorn sobre WSGI. En Windows usá WSL para esta prueba o Docker Compose para el desarrollo habitual.
