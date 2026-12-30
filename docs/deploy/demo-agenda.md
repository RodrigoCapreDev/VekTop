# Prueba de recepción y turnos

Usá este modo solo en una clínica ficticia. Requiere una sede activa, un usuario de administración o recepción y las migraciones al día. Desde el repositorio del VPS con el código actualizado y la función dc configurada para producción, ejecutá en la misma terminal lo siguiente.

~~~sh
dc build backend
dc run --rm --no-deps backend python manage.py migrate --check
dc up -d --no-deps --wait backend
dc exec backend python manage.py seed_demo_patients --list
read -r -p 'UUID de la clínica ficticia: ' CLINIC_ID
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID" --agenda
~~~

La vista previa simula las altas en una transacción y revierte las escrituras. Verificá la clínica, los horarios y los profesionales antes de confirmar.

~~~sh
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID" --agenda --apply
~~~

- Completa hasta 10 clientes y 12 pacientes con códigos DEMO-01 a DEMO-12. Reconoce los seis del modo básico, sustituye los nombres y contactos originales de prueba y completa razas, colores y notas. No envíes mensajes a los contactos simulados.
- Busca hasta tres jornadas de consulta en los próximos 14 días desde hoy, en la zona horaria de la clínica. Intenta ubicar seis turnos el primer día y tres en cada jornada siguiente. Respeta las reservas y bloqueos. No verifica feriados que no estén bloqueados.
- Si la sede no tiene franjas, prepara Consultorio Norte con dos profesionales sin contraseña utilizable y franjas diarias de 8 a 13 y de 14 a 19. Si ya hay franjas, solo utiliza las de consulta vigentes. Los turnos se atribuyen a un usuario activo de administración o recepción.
- Repetir el mismo día conserva los turnos existentes. Al ejecutar otro día se pueden sumar turnos para las nuevas fechas o posiciones libres. Los estados son una simulación al momento de cargar. No se generan consultas clínicas, recordatorios, órdenes ni movimientos de caja.
- Para cargar solamente las fichas básicas, consultá [la guía de pacientes](demo-patients.md).
