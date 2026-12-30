# Administración general de VekTop

Propuesta para la primera versión. El alta sería asistida por el equipo de VekTop. La clínica recibiría una invitación para configurar su cuenta.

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
- Un operador de plataforma identificado por separado de los usuarios de clínica. Hoy cada usuario está asociado obligatoriamente a una clínica. El acceso global requerirá autenticación y autorización propias en el servidor, con segundo factor.
- Estados visibles de alta pendiente, activa y suspendida. La suspensión requerirá confirmación, motivo y registro. Deberá bloquear también sesiones existentes y permitir una reactivación sin pérdida de datos.
- Sin borrado de clínicas ni acceso como otro usuario. El historial general debe permitir auditar altas, reenvíos y cambios de estado sin guardar contraseñas ni enlaces de invitación.

## Pruebas para habilitar el alta

Verificar que una cuenta de clínica no pueda listar ni crear clínicas, que dos clínicas no compartan datos, que el doble envío no duplique altas y que una invitación vencida o utilizada sea rechazada. Probar también correo duplicado, fallo de envío y acceso con una sesión anterior a la suspensión.
