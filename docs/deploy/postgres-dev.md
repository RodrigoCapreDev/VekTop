# PostgreSQL de desarrollo en paralelo

Este entorno tiene su propio proyecto Compose y volumen `vektop-dev_pgdata`. Requiere Docker Compose 2.24.4 o posterior. La demo habitual de 5173 y su base son independientes.

- [Inicio de sesión](http://localhost:5174/login) usa Django, JWT y PostgreSQL. Administración y recepción ingresan a Agenda general. Cada profesional entra a Mis turnos. Solo administración edita la clínica y las especialidades profesionales en Configuración.
- [Pacientes](http://localhost:5174/pacientes) guarda fichas y tutores en PostgreSQL mediante /api/patients/ y /api/owners/. El archivado conserva los registros y cada ficha muestra sus turnos e historial real.
- [Horarios y consultorios](http://localhost:5174/horarios) guarda consultorios y horarios semanales en PostgreSQL mediante /api/veterinarians/, /api/rooms/ y /api/shifts/. Solo administración edita consultorios y horarios; recepción los consulta en solo lectura.
- [Agenda](http://localhost:5174/agenda) y [Quirófano](http://localhost:5174/quirofano) persisten turnos, cirugías, tipos de procedimiento y evaluaciones prequirúrgicas en PostgreSQL mediante /api/appointments/, /api/surgeries/ y /api/surgery-types/.
- El backend escucha en http://localhost:8001. La base no publica un puerto del host.

## Arrancar un entorno ya inicializado

Desde la raíz, en PowerShell, con el archivo privado .env.dev.local de esta máquina:

~~~powershell
$dev = @('--env-file', '.env.dev.local', '-p', 'vektop-dev', '-f', 'docker-compose.yml', '-f', 'docker-compose.dev.yml')
docker compose @dev up -d --build
docker compose @dev exec backend python manage.py migrate --check
docker compose @dev ps
~~~

Para apagar solo este entorno, usá `docker compose @dev stop`. No borres el volumen. Los datos sobreviven al reinicio.

## Instalación nueva

Creá .env.dev.local desde .env.example solo si no existe. Definí POSTGRES_DB y POSTGRES_USER como vektop_dev, y generá secretos distintos para POSTGRES_PASSWORD y DJANGO_SECRET_KEY. Verificá que la terminal no tenga variables exportadas que los reemplacen.

Ejecutá el primer comando de arranque con los argumentos anteriores y después, solo sobre una base nueva de desarrollo:

~~~powershell
docker compose @dev exec backend python manage.py migrate --noinput
docker compose @dev exec backend python manage.py seed_demo
~~~

Guardá las claves en privado. El comando muestra las credenciales solo al crear cada usuario. Volver a ejecutarlo conserva las claves. En esta instalación las credenciales iniciales quedaron en .env.accounts.local, excluido de Git. Si necesitás renovar una contraseña usá `docker compose @dev exec backend python manage.py changepassword admin@sanroque.example` y actualizá tu copia privada.
