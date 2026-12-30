# Prueba de recepción y turnos

## San Roque en un comando

Con el backend actualizado y las migraciones aplicadas, ejecutá en el entorno local de desarrollo lo siguiente.

~~~powershell
docker exec -it vektop-dev-backend-1 python manage.py demo_san_roque
~~~

En el VPS, desde la raíz del repositorio, usá este comando.

~~~bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec backend python manage.py demo_san_roque
~~~

Agregá `--preview` para simular la carga. Sin esa opción se guardan los cambios. El comando reconoce una única clínica activa llamada «Veterinaria San Roque» o «San Roque». Usalo solo donde ese nombre identifica a la clínica ficticia. Si hay coincidencias ambiguas, se detiene.

En desarrollo con DEBUG y sin clínicas, crea la demo inicial y muestra las credenciales nuevas. En producción requiere que San Roque ya exista con una sede activa y un administrador o recepcionista habilitado. Para una clínica existente usa la carga compacta que se describe abajo. No borra registros ni reinicia la caja. Revisá el resumen de cirugías, comandas y cobros. No lo programes a diario.

## Demo completa y compacta

Usá `--complete` únicamente en una clínica ficticia con una sede activa y una cuenta de administración o recepción. Este modo incluye datos clínicos y financieros simulados. No lo combines con `--agenda`. La primera ejecución muestra una vista previa y revierte las escrituras.

~~~sh
dc exec backend python manage.py seed_demo_patients --list
read -r -p 'UUID de la clínica ficticia: ' CLINIC_ID
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID" --complete
~~~

Después de verificar la clínica y los ejemplos, confirmá con el siguiente comando.

~~~sh
dc exec backend python manage.py seed_demo_patients --clinic-id "$CLINIC_ID" --complete --apply
~~~

En una clínica vacía prepara cuatro clientes, seis pacientes, dos consultas de agenda y una cirugía. Busca horarios libres en los próximos siete días. Si no existen franjas, agrega salas y profesionales de prueba sin contraseña utilizable. La sala de espera muestra el turno en espera de hoy, cuando hay disponibilidad.

La ficha de Mora incluye una consulta anterior y una vacuna informada. También se crean tres artículos y dos comandas. La segunda corresponde a un seguimiento de peso con nota firmada y saldo pendiente. Solo abre una caja cuando no existen sesiones ni cobros previos. Si falta el cobro parcial en la caja de demostración abierta hoy y no hay otros cobros, puede completarlo. El resumen muestra las cirugías y los cobros de hoy, el total de comandas y las cajas abiertas. En San Roque local se agrega el control de Luna una sola vez, sin registrar cobros nuevos. El carnet de ejemplo está en la ficha de Milo.

Repetir la carga el mismo día conserva los ejemplos. Otro día puede agregar turnos nuevos. No elimina datos anteriores ni cambia contraseñas.

## Solo agenda y pacientes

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
