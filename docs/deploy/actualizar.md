# Actualizar VetLine en el VPS

Para una instalación de Ubuntu que ya tiene `.env.prod`, PostgreSQL, Redis y Caddy funcionando. Para instalar desde cero seguí [la guía de Ubuntu](ubuntu.md).

Para activar [vetline.app y la API de Hetzner](vetline.md), seguí la guía de cambio de dominio. Actualizar el código por sí solo conserva el dominio actual.

## Actualización con un comando

En el VPS, desde la rama `main`, ejecutá

~~~bash
cd ~/VekTop && ./deploy/update.sh
~~~

La primera vez, si todavía no existe el script en el servidor, descargalo una vez que esté integrado en `main`.

~~~bash
cd ~/VekTop && git switch main && git pull --ff-only origin main && ./deploy/update.sh
~~~

El script actualiza el código, construye la imagen, muestra el plan de migraciones y guarda un respaldo privado en `~/backups-vektop/`. Comprueba que PostgreSQL pueda leer el índice del respaldo antes de aplicar las migraciones automáticamente. Después actualiza Django, Celery y Celery Beat y verifica la base y la respuesta del worker. Usalo en una ventana de mantenimiento. Los respaldos se conservan en cada ejecución, así que revisá periódicamente el espacio disponible.

El script admite un `Caddyfile` local modificado y deja que Git detenga la actualización si hay conflicto. No carga la demo ni publica el frontend. Si falla, revisá la etapa indicada antes de reintentar. Las migraciones ya aplicadas no se revierten automáticamente. Para comprobar el dominio público, seguí el paso 2.

## 1. Alternativa manual para actualizar el backend

Entrá por SSH y abrí Bash en la raíz del repositorio. Ejecutá los bloques en la misma terminal para conservar la función `dc`. Si Git muestra cambios locales, revisalos antes de continuar.

~~~bash
git status -sb
dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml "$@"; }
~~~

El siguiente bloque se detiene si un paso falla. Actualiza la imagen que comparten Django y Celery. Mantiene en funcionamiento PostgreSQL, Redis y Caddy.

~~~bash
git switch main &&
git pull --ff-only origin main &&
git log -1 --oneline &&
dc config --quiet &&
dc build backend &&
dc run --rm --no-deps backend python manage.py help platform_operator &&
dc run --rm --no-deps backend python manage.py migrate --plan
~~~

### Revisar el plan antes de activar la imagen

Si aparece un error, detenete. Si el plan está vacío, pasá directamente a **Activar y verificar la imagen**. Si hay operaciones pendientes, seguí con el respaldo. El panel incorpora `clinics.0003` y la importación de datos requiere `clinics.0004` y `clinics.0005`.

El comando `migrate --check` de la guía anterior terminaba con código 1 cuando quedaban migraciones pendientes. Eso interrumpía la cadena de comandos antes de `dc up`. En ese caso `dc exec` seguía usando el contenedor anterior aunque la imagen nueva ya estuviera construida.

### Respaldar y aplicar migraciones pendientes

Revisá el plan y elegí una ventana de mantenimiento. Guardá una copia privada fuera del repositorio.

~~~bash
umask 077
mkdir -p "$HOME/backups-vektop" &&
backup="$HOME/backups-vektop/$(date +%Y%m%d-%H%M%S).dump" &&
dc exec -T db sh -c 'pg_dump -U postgres -Fc "$POSTGRES_DB"' > "$backup" &&
dc exec -T db pg_restore --list < "$backup" > /dev/null &&
echo "Respaldo generado en $backup"
~~~

Continuá solo si apareció «Respaldo generado» y el plan es el esperado.

~~~bash
dc run --rm --no-deps backend python manage.py migrate --noinput
~~~

### Activar y verificar la imagen

Con la base al día, ejecutá este bloque incluso si el plan estaba vacío.

~~~bash
dc run --rm --no-deps backend python manage.py migrate --check &&
dc up -d --no-deps --no-build --wait backend celery celery-beat &&
dc exec backend python manage.py help platform_operator &&
dc ps
~~~

Si aparece la ayuda, el backend activo reconoce el comando. Si todavía no hay operador, [creá el primero](../administracion-clinicas.md).

## 2. Verificar

~~~bash
dc exec backend python manage.py check --database default
dc exec celery celery -A config.celery:app inspect ping
read -r -p 'Origen de la API del frontend (https://... sin /api): ' API_ORIGIN
curl -sS -o /dev/null -w '%{http_code}\n' "${API_ORIGIN%/}/api/clinic/"
~~~

Esperá una respuesta de Celery y un `401` de la API sin sesión. Si algo falla, revisá los registros con `dc logs --tail 80 backend celery celery-beat caddy`.

El frontend se publica por separado. Verificá que Vercel haya desplegado el mismo commit y que el frontend use el dominio HTTPS de tu VPS como `VITE_API_URL` si debe consultar este VPS. Con la configuración raíz de Vercel, las solicitudes relativas a `/api` se dirigen al backend de Vercel.

## 3. Opcional · Completar una clínica ficticia

Para la demo de San Roque, con la función `dc` del paso 1, alcanza con este comando.

~~~bash
dc exec backend python manage.py demo_san_roque
~~~

Agregá `--preview` para simular. Si usaste este comando, omití la carga manual por UUID.

### Alternativa manual por UUID

Omití esta sección si solo querés actualizar el código. La carga puede crear turnos, historias clínicas y movimientos de caja simulados. Usala únicamente en una clínica de demostración. El UUID del servidor puede ser distinto del local.

~~~bash
dc exec backend python manage.py seed_demo_patients --list
read -r -p 'UUID de la clínica ficticia: ' CLINIC_ID
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID" --complete
~~~

La vista previa revierte las escrituras. Verificá el nombre, el UUID y las altas previstas. Si coinciden con la demo que querés completar, ejecutá este bloque aparte.

~~~bash
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID" --complete --apply
~~~

El modo compacto conserva los registros anteriores. Evitá combinarlo con `--agenda` o programarlo a diario porque puede sumar turnos en nuevas fechas. Consultá [qué datos genera](demo-agenda.md).

## Si Quirófano o Caja siguen vacíos

En el navegador, abrí las herramientas de desarrollo y revisá la pestaña Red al entrar a cada sección. Confirmá que las solicitudes a `/api/surgeries/` y `/api/orders/` usen el host del servidor que estás actualizando. Compará la fecha de Quirófano y el nombre de la clínica con los de la carga.

Con `dc` y `CLINIC_ID` definidos como arriba, este bloque consulta la base sin modificar registros. Funciona también con la versión anterior de la carga.

~~~bash
dc exec -T backend python manage.py shell -c '
import sys
from datetime import timedelta
from zoneinfo import ZoneInfo
from django.utils import timezone
from clinics.models import Clinic
from surgery.models import Surgery
from billing.models import ServiceOrder, Payment, CashSession
c = Clinic.objects.get(pk=sys.stdin.readline().strip())
start = timezone.now().astimezone(ZoneInfo(c.timezone)).replace(hour=0, minute=0, second=0, microsecond=0)
end = start + timedelta(days=1)
print(c.name, start.date())
print("Cirugías hoy", Surgery.objects.filter(clinic=c, appointment__starts_at__gte=start, appointment__starts_at__lt=end).count())
print("Comandas", ServiceOrder.objects.filter(clinic=c).count())
print("Cobros hoy", Payment.objects.filter(clinic=c, paid_at__gte=start, paid_at__lt=end).count())
print("Cajas abiertas", CashSession.objects.filter(clinic=c, status="open").count())
' <<< "$CLINIC_ID"
~~~

Si hay registros en el servidor y la web sigue vacía, verificá el host, la cuenta, la fecha y los filtros antes de sumar más ejemplos. Si faltan los registros, usá la vista previa del paso 3. El modo `--agenda` no incluye cirugía ni caja.
