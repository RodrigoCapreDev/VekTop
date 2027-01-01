# Administración general de VetLine

## Acceso al panel

Abrí [Administración general en desarrollo](http://localhost:5174/plataforma) o la ruta `/plataforma` del frontend publicado. El acceso es independiente de las cuentas de las clínicas.

Para crear tu operador en el entorno local que ya está corriendo, reemplazá el correo y ejecutá en una terminal interactiva.

~~~powershell
docker exec -it vektop-dev-backend-1 python manage.py platform_operator tu@correo.com
~~~

En el VPS, seguí primero la [guía de actualización](deploy/actualizar.md), incluida la migración de clínicas. Con la función `dc` de esa guía, ejecutá en la terminal del servidor lo siguiente.

~~~bash
dc exec backend python manage.py platform_operator tu@correo.com
~~~

Elegí una contraseña de al menos 8 caracteres. En desarrollo y producción se ingresa con correo y contraseña. La sesión dura una hora como máximo. Un nuevo ingreso o el cierre de sesión en el servidor invalida el acceso anterior.

Para subir el mínimo a 14 caracteres, configurá `PLATFORM_MIN_PASSWORD_LENGTH=14` en el archivo de entorno de Compose y recreá el backend. Se aplica al crear o reemplazar credenciales de operadores y conserva las contraseñas existentes.

Para deshabilitar a un operador agregá `--disable` al comando. Para reemplazar sus credenciales, deshabilitalo y repetí el alta.

### Segundo factor opcional

`PLATFORM_REQUIRE_TOTP=0` es el valor predeterminado en ambos entornos. Para exigir un autenticador en el futuro, configurá `PLATFORM_REQUIRE_TOTP=1` en el archivo de entorno de Compose y recreá el backend. Los operadores sin clave TOTP perderán acceso hasta que los vuelvas a dar de alta con el comando anterior. Conservá acceso a la terminal durante el cambio.

Con la opción activa, el alta muestra una clave para cargar en la app de autenticación y pide confirmar un código. En el panel, el código se solicita después de validar la contraseña.

## Alta y gestión

1. Elegí **Nueva clínica**, cargá la sede y el responsable y revisá el resumen antes de confirmar. El correo debe ser único. El plan es un dato manual sin facturación automática.
2. Copiá el enlace y compartilo en privado con el responsable. Vence a las 48 horas y admite un solo uso. Si lo perdés, renovalo en la ficha. El enlace anterior deja de funcionar.
3. Al definir su contraseña, el responsable activa la clínica y puede ingresar desde `/login`. La clínica empieza vacía salvo que hayas importado datos.
4. Desde la ficha podés editar los datos de la sede y el plan, consultar el historial, suspender con motivo y reactivar.

El enlace de **Copiar enlace** corresponde al primer administrador. En una clínica pendiente, **Renovar invitación** invalida el enlace anterior. Generá el enlace desde la web publicada para que el destinatario pueda abrirlo fuera de tu equipo. Para sumar personal a una clínica activa, su administrador usa **Configuración → Usuarios** y asigna un rol y una contraseña. Ese flujo todavía no genera invitaciones.

## Migrar tutores y pacientes

Si la clínica viene de otro sistema, marcá **Migrar datos antes de generar la invitación** al revisar el alta. Así podés trabajar con la cuenta pendiente. Al terminar, en la ficha usá **Generar invitación**. Las 48 horas empiezan en ese momento. Para una clínica ya activa podés entrar directamente a **Migración de datos**.

1. Probá **Probar con ejemplo → Validar y ver vista previa**. La muestra ficticia incluye a Milo y Luna con Ana Demo y a Pipa con Juan Demo. Este modo no permite confirmar.
2. Conservá un respaldo de la base antes de una carga real y guardá el export original en un lugar privado. Descargá **Plantilla CSV** o seleccioná un CSV en UTF-8 o un XLSX de una hoja, con encabezados únicos y valores sin fórmulas. Máximo 5 MB, 50 columnas y 10.000 filas por lote.
3. Asigná las columnas. Son obligatorios ID de tutor, nombre y teléfono. Para pacientes agregá ficha, nombre y especie. Se admiten correo, documento, raza, sexo (macho o hembra) y nacimiento (DD/MM/AAAA o AAAA-MM-DD). Conservá como texto los códigos con ceros iniciales. Las columnas omitidas no se guardan.
4. Usá una fila por mascota. Repetí el mismo ID y los datos del tutor en cada fila y en futuros lotes de esa misma clínica. Para importar un tutor solo, dejá vacías todas las columnas del paciente. El importador crea registros nuevos y reutiliza tutores importados con el mismo ID y datos coincidentes. Ante posibles duplicados, revisá el archivo original. No sobrescribe fichas existentes.
5. Compará los totales con el export y revisá la muestra de hasta diez filas. Si hay errores, descargá el informe, corregí el archivo y repetí la validación. La confirmación vence a los 30 minutos. Un error cancela todo el lote.
6. Confirmá la clínica de destino. El servidor vuelve a validar, guarda y compara los registros nuevos con los valores preparados, incluidos los vínculos. **Verificar lote** repite la comparación contra el estado inicial. Un cambio posterior legítimo también puede dar una diferencia. Esta comprobación no detecta una elección equivocada de las columnas de origen.
7. Antes de empezar a operar, pedile al administrador de la clínica que entre en **Pacientes y clientes** y busque algunas fichas del archivo por número. Revisen nombre, tutor, documento, especie y nacimiento. Incluyan un tutor con varias mascotas.

**Revertir lote** elimina únicamente las altas de ese lote, incluidas las especies y razas creadas. Se cancela si se modificaron los registros o si existen vínculos que impiden borrarlos. Si varios lotes dependen entre sí, empezá por el último. El historial mantiene fechas, operador y cantidades. El archivo original no se archiva.

Las historias clínicas, vacunas, turnos, ventas y artículos no se importan en esta versión.

## Diseño y próximos pasos

La propuesta original se conserva abajo. Quedan pendientes el correo automático y la bienvenida guiada. Hoy el enlace se comparte manualmente.

## Panel de plataforma

La pantalla de Clínicas tendría buscador, filtro de estado y una acción «Nueva clínica». Cada fila mostraría nombre, localidad, responsable, estado y fecha de alta. Al abrirla se verían datos de contacto, estado de la invitación, cantidad de usuarios activos e historial de acciones administrativas.

El operador de plataforma tendría acceso únicamente a estas funciones. Las cuentas de administración de cada clínica conservarían su alcance actual. El panel general excluiría fichas de pacientes, notas médicas, comandas y movimientos de caja.

## Alta de una clínica

1. El operador ingresa nombre, zona horaria, dirección y teléfono de la primera sede. Carga el nombre y correo de la persona responsable.
2. El sistema muestra un resumen y avisa si el correo ya existe. Actualmente el correo es único en toda la aplicación. Si ya pertenece a otra clínica, se detiene el alta sin reasignar esa cuenta.
3. Al confirmar, una transacción crea la clínica, una sede principal activa, el primer administrador sin acceso habilitado y una invitación pendiente. Se registra quién realizó el alta. Un error revierte la operación completa.
4. Una vez confirmada la transacción, se envía la invitación. El enlace vence y se puede usar una sola vez. Si falla el envío, el operador puede reintentarlo desde la misma ficha. Reenviar invalida la invitación anterior.
5. El responsable configura su contraseña y activa la cuenta. La primera pantalla propone revisar los datos de la clínica, agregar profesionales, configurar consultorios y horarios, y cargar el catálogo. La clínica inicia sin pacientes, turnos, ventas ni ejemplos de la demo.

## Límites de la primera versión

- Una sede activa por clínica, como requieren hoy Agenda y Configuración.
- Un operador de plataforma identificado por separado de los usuarios de clínica. Hoy cada usuario está asociado obligatoriamente a una clínica. El acceso global tiene autenticación y autorización propias en el servidor, con segundo factor opcional.
- Estados visibles de alta pendiente, activa y suspendida. La suspensión requerirá confirmación, motivo y registro. Deberá bloquear también sesiones existentes y permitir una reactivación sin pérdida de datos.
- Sin borrado de clínicas ni acceso como otro usuario. El historial general debe permitir auditar altas, reenvíos y cambios de estado sin guardar contraseñas ni enlaces de invitación.

## Pruebas para habilitar el alta

Verificar que una cuenta de clínica no pueda listar ni crear clínicas, que dos clínicas no compartan datos, que el doble envío no duplique altas y que una invitación vencida o utilizada sea rechazada. Probar también correo duplicado, fallo de envío y acceso con una sesión anterior a la suspensión.
