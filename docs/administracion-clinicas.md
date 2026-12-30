# Administración general de VekTop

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
3. Al definir su contraseña, el responsable activa la clínica y puede ingresar desde `/login`. La clínica empieza vacía.
4. Desde la ficha podés editar los datos de la sede y el plan, consultar el historial, suspender con motivo y reactivar.

El enlace de **Copiar enlace** corresponde al primer administrador. En una clínica pendiente, **Renovar invitación** invalida el enlace anterior. Generá el enlace desde la web publicada para que el destinatario pueda abrirlo fuera de tu equipo. Para sumar personal a una clínica activa, su administrador usa **Configuración → Usuarios** y asigna un rol y una contraseña. Ese flujo todavía no genera invitaciones.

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
