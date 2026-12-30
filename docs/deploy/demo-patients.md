# Clientes y pacientes de prueba en el VPS

El comando seed_demo_patients trabaja con una clínica activa existente. Usá una cuenta de esa clínica para ver los datos. No hace falta cambiar DEBUG ni ejecutar seed_demo. No hay migraciones nuevas para esta carga.

## Preparar la API

En Ubuntu, desde la raíz del checkout que incluye el comando, usá el mismo proyecto Compose del despliegue. Si actualizaste el código y la imagen aún no tiene el comando, reconstruí el backend durante una ventana de mantenimiento.

~~~sh
dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml "$@"; }
dc build backend
dc up -d --no-deps --wait backend
dc exec backend python manage.py migrate --check
~~~

Si hay migraciones pendientes, resolvé el despliegue del esquema antes de seguir. Usá una copia de respaldo reciente. No ejecutes estos comandos de carga durante el build de Vercel ni en el arranque.

## Previsualizar y confirmar

En la misma terminal listá las clínicas y copiá el UUID de la que corresponde.

~~~sh
dc exec backend python manage.py seed_demo_patients --list
read -r -p 'UUID de la clínica: ' CLINIC_ID
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID"
~~~

Verificá el nombre y las cantidades en la vista previa. Para confirmar, ejecutá por separado.

~~~sh
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID" --apply
~~~

La primera ejecución agrega cuatro clientes y seis mascotas, dos de los clientes con dos mascotas cada uno. Crea las especies Perro y Gato si faltan. Los nombres llevan (Demo) y las fichas van de DEMO-01 a DEMO-06. Se incluyen en los listados y conteos de esa clínica. No uses los datos de contacto. El comando no genera usuarios, turnos, consumos, comprobantes ni movimientos de caja.

Una segunda vista previa debe mostrar cero altas. Las ediciones y los registros archivados se conservan. Si una ficha está ocupada por otro paciente, se cancela la transacción completa. Para retirarlos de los listados, archivá primero las mascotas y luego los clientes.

## Verificar desde Vercel

- En el entorno del frontend que publica la URL elegida, configurá VITE_API_URL=https://api.vektop.ar sin barra final ni /api y volvé a desplegar el frontend. Si queda vacío, el navegador usa /api del dominio de Vercel, que el vercel.json raíz envía al servicio Django de Vercel.
- En .env.prod del VPS incluí el origen HTTPS exacto del frontend en CORS_ALLOWED_ORIGINS y CSRF_TRUSTED_ORIGINS, conservando los otros orígenes válidos separados por coma. Por ejemplo, https://vektop-roan.vercel.app si sigue siendo la URL publicada. DJANGO_ALLOWED_HOSTS debe incluir api.vektop.ar. Si cambiaste .env.prod, recreá el backend con la configuración actualizada.
- Iniciá sesión en la clínica elegida y buscá DEMO- en Pacientes. En Red del navegador verificá que GET https://api.vektop.ar/api/patients/ responda 200 y que aparezcan las fichas. No pongas secretos ni credenciales de PostgreSQL en variables VITE_.
