# Vektop · Vet Knowledge Top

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

El primer inicio descarga dependencias y genera frontend/package-lock.json. Salí de los logs con Ctrl+C. Abrí [Vektop](http://localhost:5173) para ver la portada con tema del sistema. [Django](http://localhost:8000) tiene el enrutador vacío. Es normal ver la bienvenida de Django y avisos de migraciones pendientes.

**Esperá para ejecutar migrate.** Primero hay que definir accounts.User, configurar AUTH_USER_MODEL y crear la migración inicial de accounts. Por ahora no hay modelos de negocio, endpoints, tareas periódicas ni envíos. El backend de correo escribe en consola.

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

## DER propuesto

Cada entidad tiene id UUID como PK y created_at, updated_at con zona horaria. Cada tabla de negocio dependiente lleva clinic_id UUID obligatorio como FK a Clinic.id. Clinic es la raíz. El signo ? indica un campo opcional.

| Entidad | Campos adicionales | Relaciones |
| --- | --- | --- |
| Clinic | name varchar, timezone varchar (America/Argentina/Buenos_Aires), is_active bool | 1 a N con User, Owner, Pet y Appointment |
| User | clinic_id, email varchar, password (hash Django), full_name varchar, role enum, is_active bool | 1 a N con Appointment como veterinario |
| Owner | clinic_id, full_name varchar, phone varchar, email varchar?, is_active bool | 1 a N con Pet |
| Pet | clinic_id, owner_id UUID, name varchar, species varchar, breed varchar?, birth_date date?, is_active bool | N a 1 con Owner y 1 a N con Appointment |
| Appointment | clinic_id, pet_id UUID, veterinarian_id UUID, starts_at y ends_at timestamptz, status enum, reason text?, reminder_sent_at timestamptz? | N a 1 con Pet y User. El tutor se obtiene por Pet |

### Reglas a implementar

- Una cuenta pertenece a una clínica. Login por correo único global normalizado. Roles admin, veterinarian y receptionist. Solo un veterinarian activo puede recibir turnos.
- Obtener clinic_id del usuario autenticado en el servidor. Aplicarlo a lecturas, escrituras, búsquedas por ID y tareas. Ignorar cualquier selección de clínica del cliente en operaciones de negocio. Para Clinic filtrar por id. Probar accesos cruzados entre dos clínicas.
- En PostgreSQL agregar UNIQUE (clinic_id, id) en Owner, Pet y User. Usar claves foráneas compuestas desde Pet(clinic_id, owner_id) y Appointment(clinic_id, pet_id) y (clinic_id, veterinarian_id) a los pares correspondientes. Implementarlas mediante migraciones. Proteger referencias y usar baja lógica para conservar turnos.
- Alta express en una transacción con nombre y teléfono del tutor, nombre y especie de mascota, profesional y horario. Revertir el alta completa si falla la reserva.
- Estados pending (inicial), confirmed, waiting, attended y cancelled. Guardar en UTC y mostrar en la zona de la clínica. Exigir ends_at > starts_at. Índice por (clinic_id, veterinarian_id, starts_at). Propuesta para evitar solapamientos por profesional en PostgreSQL mediante EXCLUDE con btree_gist e intervalos [inicio, fin), excluyendo cancelados.
- Beat recorrerá clínicas activas y encolará búsquedas por clínica de turnos pending o confirmed que empiecen dentro de las próximas 24 h y sigan sin aviso. El worker revalidará clínica, horario y estado, con clave de idempotencia por clínica, turno y horario. Registrar reminder_sent_at al aceptar el envío y reiniciarlo al reprogramar. Empezar por consola y permitir cambiar el proveedor a Brevo o WhatsApp.
