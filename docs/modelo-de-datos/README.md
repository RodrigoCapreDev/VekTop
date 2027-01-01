# VetLine · Diseño funcional y modelo de datos

**Versión 0.1 · Propuesta para validar con recepción, dirección veterinaria y administración.** Amplía el alcance del DER inicial. El frontend sigue usando datos de demostración. Este documento no implica que las funciones estén implementadas.

- [Ver el DER en PDF](VetLine-DER.pdf)
- [Diagramas por módulo y diccionario de datos](DER.md)
- [DER integral editable en DBML](vetline.dbml) para abrir en un visor compatible. Las restricciones temporales, de estado y de sumas se detallan aquí y deberán implementarse con migraciones y servicios transaccionales.

## Lectura del circuito principal

~~~mermaid
erDiagram
  Clinic ||--o{ Branch : agrupa
  Clinic ||--o{ Owner : registra
  Owner ||--o{ Pet : tutela
  Pet ||--o{ Appointment : reserva
  Veterinarian ||--o{ Appointment : atiende
  Branch ||--o{ Room : contiene
  Room ||--o{ Appointment : ocupa
  Appointment |o--o| Encounter : origina
  Pet ||--o{ Encounter : recibe
  Encounter ||--o{ ClinicalNote : documenta
  Appointment ||--o| Surgery : programa
  Surgery ||--o{ PreOp : evalua
  Surgery ||--o{ SurgeryReport : documenta
  Surgery ||--o{ Estimate : presupuesta
  Estimate |o--o{ Payment : anticipa
  Encounter ||--|| ServiceOrder : genera
  ServiceOrder ||--o{ OrderLine : detalla
  Item ||--o{ OrderLine : valoriza
  Payment ||--o{ Allocation : distribuye
  ServiceOrder ||--o{ Allocation : recibe
  ServiceOrder ||--o{ InternalDocument : respalda
  ServiceOrder ||--o{ SalesInvoice : factura
  Supplier ||--o{ SupplierInvoice : emite
  SupplierInvoice ||--|{ SupplierInvoiceLine : contiene
  Item |o--o{ SupplierInvoiceLine : identifica
~~~

El resumen muestra el circuito normal, con una comanda por atención y al menos un renglón por compra registrada. En el modelo relacional una FK única impone como máximo una comanda. La obligatoriedad se garantiza al abrir la atención en una transacción. Las facturas de compra en borrador pueden no tener renglones.

| Módulo | Responsabilidad y resultado verificable |
|---|---|
| Organización | Administración define sedes, cuentas, perfiles y permisos dentro de la clínica. |
| Pacientes | Recepción busca tutores, registra mascotas y corrige la ficha. El profesional consulta vacunas y antecedentes. |
| Agenda | Recepción ofrece horarios en los que coinciden disponibilidad del profesional, sala y paciente. |
| Historia clínica | El profesional registra una evolución por atención y preserva sus versiones firmadas. |
| Quirófano | El cirujano consulta la ficha, revisa el prequirúrgico y deja constancia del resultado. |
| Catálogo y presupuestos | Administración define ítems y emite presupuestos versionados para aceptación. |
| Comandas y ventas | El equipo registra consumos reales. Caja liquida, aplica anticipos y registra comprobantes. |
| Proveedores | Administración carga documentos recibidos y los concilia con su detalle. |

## 1. Organización, aislamiento y responsabilidad

**Clinic** identifica al cliente del SaaS. **Branch** identifica una sede que comparte pacientes con el resto de la misma clínica. Una clínica simple comienza con una sede. El profesional es un perfil de User, independiente de su calendario. La matrícula se distingue por jurisdicción. El cirujano es el profesional asignado al turno quirúrgico.

- Cada usuario tiene una clínica y un rol. Correo normalizado único global según el MVP. La contraseña usa el mecanismo de Django. Prever una tabla de membresías solo si una cuenta necesita operar en clínicas independientes.
- Todas las tablas dependientes llevan clinic_id obligatorio. Cada relación utiliza FK compuesta (clinic_id, referencia) hacia (clinic_id, id), con UNIQUE en destino. Aplicar también a renglones, autores, adjuntos y auditoría. Derivar el contexto del servidor para cada consulta, tarea y escritura.
- Reservar las bajas físicas para borradores sin referencias. Desactivar catálogos y perfiles, proteger referencias históricas y registrar cambios con actor, instante, entidad, identificador y motivo. Registrar las correcciones en versiones nuevas. AuditEvent solo admite inserciones y no debe copiar texto clínico ni credenciales.
- Las rutas públicas de confirmación requieren un token aleatorio con vencimiento, propósito y uso controlado. Resolverlo en servidor para una única reserva y clínica. Invalidar al reprogramar. La TV muestra únicamente nombre de mascota y sala. El enlace de demostración actual no sirve para producción.

| Rol | Alcance propuesto |
|---|---|
| receptionist | Tutores, ficha básica, reservas y recepción. Cobros solo con permiso explícito de caja. |
| veterinarian | Consulta de antecedentes, firma de evoluciones y partes propios, vacunas y consumos. |
| admin | Accesos, sedes, recursos, catálogo, compras, caja y auditoría. La firma clínica requiere perfil profesional habilitado. |

## 2. Pacientes e historia clínica

La ficha muestra número de historia único dentro de la clínica, nombre, tutor actual, especie, raza, sexo, nacimiento, edad calculada, castración, vacunas y cronología de atenciones. Se puede buscar por número, nombre de mascota, teléfono o nombre del tutor. El nombre del animal no es único.

- Alta rápida en una sola transacción con tutor, teléfono, paciente, especie y turno. Buscar coincidencias antes de crear. Si falla la reserva, revertir el alta. Permitir atención espontánea sin turno.
- Sexo con valores macho, hembra o desconocido. Castración admite sí, no o sin dato. Nacimiento desconocido se representa con NULL. Si es aproximado, marcarlo. Calcular edad a la fecha de la consulta o cirugía. Impedir fechas futuras y razas incompatibles con la especie mediante FK compuesta adicional.
- El tutor del turno se toma de la ficha al reservar. El de la atención identifica al responsable en ese momento. Un cambio posterior de tutor conserva los responsables históricos. Para el preoperatorio mostrar el teléfono de contacto vigente y verificarlo al confirmar.
- La historia es la cronología de Encounter, ClinicalNote, Vaccination y SurgeryReport por paciente. Cada versión registra peso en kg, temperatura en °C, motivo de consulta, anamnesis (history), examen general y particular, tratamiento y diagnóstico presuntivo. Las mediciones ausentes permanecen sin dato. Peso positivo cuando se informa.
- Una vacuna aplicada en la clínica se vincula con su atención. Una aplicación informada por el tutor puede registrarse sin ella indicando origen. No confundir una dosis aplicada con el próximo vencimiento. Exigir que el paciente coincida y que el vencimiento sea posterior a la aplicación.
- Al abrir una atención, crear exactamente una comanda, incluso si luego resulta gratuita. Si hay turno, validar paciente, profesional, sala y clínica, bloquear el turno y evitar doble apertura. Una atención puede carecer de turno. No abrir desde uno cancelado. Al cerrar exigir evolución firmada o parte quirúrgico según el tipo y pasar el turno a atendido. Corregir una evolución firmada mediante otra versión con autor, fecha y fundamento.

## 3. Agenda, consultorios y horarios

Distinguir la jornada semanal del profesional (Shift), la excepción puntual (Block) y la reserva del paciente (Appointment). La sede se obtiene por la sala. Cada turno pertenece a un profesional y a una sala. Propuesta inicial con asignación obligatoria de ambos al reservar.

1. Administración registra la sede, los consultorios y los quirófanos. Define para cada profesional día ISO 1–7, horario local, sala, duración de bloque y vigencia. Por ejemplo, lunes de 9 a 13 en consultorio 1 cada 30 minutos. Dividir los horarios que cruzan medianoche.
2. Generar horarios candidatos dentro de la vigencia. Excluir ausencias del profesional, mantenimiento de sala y recesos. Exigir al menos un recurso en cada bloqueo. Rechazar bloqueos superpuestos a reservas activas hasta resolverlas explícitamente.
3. Verificar que toda la intervención quepa en la franja. Persistir instantes en UTC y presentar en la zona de Clinic, inicialmente America/Argentina/Buenos_Aires. Aceptar intervalos contiguos [inicio, fin) con fin posterior al inicio.
4. En PostgreSQL usar btree_gist y tres restricciones de exclusión independientes sobre clínica, recurso y rango horario para profesional, sala y paciente. Excluir cancelados. Unificar consultas y cirugías en la misma tabla para detectar cruces. Para cambios de disponibilidad y reservas bloquear los mismos recursos en orden estable y revalidar dentro de la transacción.
5. Indexar por (clinic_id, veterinarian_id, starts_at), (clinic_id, room_id, starts_at) y (clinic_id, pet_id, opened_at) en la tabla correspondiente. Evitar el doble envío con la unicidad de Reminder por reserva, horario objetivo y canal. Revalidar estado antes del envío de 24 horas y anular recordatorios obsoletos al cancelar o reprogramar. Sustituye reminder_sent_at del boceto inicial.

| Estado | Transiciones admitidas |
|---|---|
| pending · Pendiente | confirmed, waiting por llegada directa, cancelled |
| confirmed · Confirmado | waiting, cancelled |
| waiting · En espera | attended al cerrar la atención, cancelled si se retiró sin abrirla |
| attended · Atendido | Terminal. Las correcciones se auditan. |
| cancelled · Cancelado | Terminal. Una nueva reserva genera otro identificador. |

#### Uso compartido de consultorios

Una fila de Shift corresponde a un día de semana, un profesional, una sala y una franja dentro de su vigencia. Un lunes el consultorio 1 puede tener a Gómez de 08:00 a 13:00 y a Alarcón de 13:00 a 18:00. Una consulta de 12:45 a 13:15 no entra en ninguna franja. Para representar un descanso se cargan dos franjas separadas.

Aplicar dos exclusiones independientes sobre Shift por clínica y día ISO cuando se superponen tanto las fechas de vigencia como las horas locales. Una compara profesional y la otra sala. Usar daterange con fin inclusivo y extremo abierto si valid_to es nulo, e int4range de minutos [inicio, fin). Validar fin posterior al inicio y slot_minutes positivo. Antes de modificar una franja, exigir cobertura de las reservas activas futuras por el mismo profesional en la misma sala. Conservar la sala de cada Appointment histórico.

## 4. Quirófano

**Antes.** Buscar al paciente. Si es nuevo, registrar tutor y ficha mínima antes de reservar. Elegir un tipo de cirugía activo de la lista, cirujano y sala de tipo quirófano. Abrir Appointment y Surgery juntos. La ficha reúne paciente, edad a la fecha programada, tutor, teléfono, cirujano y procedimiento desde sus relaciones. Corregir los datos de origen y registrar el cambio. No permitir cambios silenciosos de paciente tras recibir dinero o cerrar documentación.

**Preparación.** Mantener visibles cuatro indicadores independientes: último prequirúrgico, presupuesto aceptado, seña neta y confirmación. El prequirúrgico registra fecha, evaluador, hallazgos y resultado pendiente, apto o no apto. Un presupuesto pasa de borrador a emitido y luego a aceptado, rechazado o vencido. Solo una versión aceptada vigente por cirugía. Una modificación requiere una nueva versión y revisar anticipos anteriores.

**Confirmación.** El estado de reserva vive en Appointment. Surgery conserva quién hizo la validación operativa y cuándo. La aceptación del tutor por sí sola no autoriza el procedimiento. Como política inicial a validar, exigir presupuesto aceptado, seña requerida cubierta y evaluación apta antes de iniciar. Si se reprograma, revisar vigencia y dejar constancia de la nueva validación. Nunca inferir aptitud médica del pago.

**Después.** Surgery pasa de planificada a en curso y luego a finalizada, o a cancelada antes de iniciar. La atención debe referir al mismo turno. Registrar cirujano efectivo, inicio y fin reales, resultado, complicaciones e indicaciones posteriores. Guardar el parte firmado antes del cierre. No sobrescribir partes anteriores. Al cancelar revisar manualmente la devolución de la seña.

## 5. Catálogo, comanda y facturación

El catálogo contiene código, descripción, tipo, unidad, precio vigente y estado. Las líneas de presupuesto y comanda copian descripción y precio unitario del momento. Una modificación posterior del catálogo conserva los importes históricos. Usar decimales, cantidades positivas y precios no negativos. Para la primera versión se propone ARS y precio final por unidad. Redondear cada línea a centavos antes de sumar.

1. La atención abre una comanda. El profesional agrega las prestaciones e insumos efectivamente utilizados. Se puede partir del presupuesto aceptado con revisión explícita de cada línea. Registrar diferencias con lo presupuestado.
2. Caja revisa y cierra la comanda. Estados abierta, cerrada y anulada. Un cierre sin cargo exige motivo en auditoría. El cierre congela las líneas. Corregir mediante reversión trazable, preservando el original y conciliando pagos y comprobantes.
3. Desde la comanda cerrada se puede emitir un detalle interno X y registrar la referencia de una factura fiscal externa. Máximo un documento vigente de cada clase por comanda en esta versión, mediante índices únicos parciales. Conservar anulaciones. La integración de emisión fiscal y notas de crédito queda fuera del alcance de este diseño inicial.
4. Un pago registra movimiento real de dinero, método, responsable, moneda y referencia. Para una seña, exigir presupuesto y tutor correspondientes. Al cerrar la atención, aplicar esa misma seña mediante Allocation. Admitir pagos parciales o combinados. Una devolución referencia el pago original. Revertir antes cualquier imputación afectada y registrar el motivo.

**Criterio documental argentino.** En la interfaz conviene usar “Comprobante interno X”. ARCA indica para presupuestos, órdenes de trabajo y documentos análogos la identificación X y la leyenda “DOCUMENTO NO VALIDO COMO FACTURA”. También distingue recibos que respaldan operaciones ya facturadas. El documento interno no sustituye el comprobante fiscal que corresponda. Validar con el estudio contable el tratamiento de señas, comprobantes y anulaciones antes de operar con dinero real. [ARCA · Situaciones especiales](https://www.arca.gob.ar/facturacion/comprobantes/situaciones-especiales.asp).

### Ejemplo verificable de caja

| Operación de ejemplo | Efecto |
|---|---|
| Presupuesto aceptado por $120.000 | Importe estimado. Caja aún no recibió dinero. |
| Seña de $30.000 | Un Payment. Crédito disponible de $30.000 para esa cirugía. |
| Cirugía $100.000 e insumos $25.000 | Comanda de $125.000. Revisar la diferencia de $5.000. |
| Aplicar la seña | Allocation de $30.000. Saldo de $95.000. |
| Cobrar $95.000 y aplicarlos | Dos pagos en total por $125.000. Saldo cero. |

- Disponible por pago = importe recibido − devoluciones − aplicaciones sin reversión.
- Saldo de comanda = suma de líneas − aplicaciones sin reversión. Derivar pendiente, parcial o saldada. No guardar un indicador manual de “pagado”.
- Bloquear filas de pago y comanda al imputar y devolver. Prohibir saldos negativos, montos no positivos, cruces de moneda, tutor o clínica. Para una seña exigir que el turno quirúrgico sea el de la atención. El anticipo ya aplicado sigue contando como recibido. Evitar duplicaciones por reintento mediante referencia única por origen cuando exista.

## 6. Proveedores y facturas recibidas

Administración busca al proveedor por CUIT normalizado o razón social y registra sede, tipo de comprobante, punto de venta, número, fechas, moneda, detalle, impuestos, otros importes y archivo adjunto privado. Un renglón puede conservar la descripción original sin equivalencia en el catálogo. El costo de compra no cambia automáticamente el precio de venta.

Rechazar duplicados por clínica, proveedor, tipo, punto de venta y número normalizados. Al pasar de borrador a registrada exigir detalle y validar suma de líneas netas = neto y neto + impuestos + otros = total. Registrar anulaciones con motivo. No incluir compras en la caja de ventas. Quedan a definir cuentas por pagar y movimientos de inventario.

## 7. Pruebas de aceptación prioritarias

| ID | Caso | Resultado esperado |
|---|---|---|
| A01 | Usuario de otra clínica intenta vincular una mascota ajena | Rechazo en API y FK compuesta en base. |
| A02 | Dos recepcionistas reservan al mismo profesional en salas distintas a la misma hora | Se confirma una sola reserva. Repetir con misma sala y distinto profesional. |
| A03 | Turno de 9 a 9:30 y siguiente a las 9:30 | Ambos válidos. Un bloqueo de 9:15 a 10 exige resolver las reservas. |
| A04 | Nuevo paciente llega sin turno | Alta, atención y una comanda. Ninguna reserva ficticia. |
| A05 | Se firma una corrección del peso | La ficha muestra la última versión y preserva la anterior y su autor. |
| A06 | Se intenta confirmar dos veces la misma apertura de atención | Una atención y una comanda. |
| A07 | Cirugía con seña pero evaluación pendiente | La interfaz muestra ambos estados por separado. El inicio sigue bloqueado según la política propuesta. |
| A08 | Cancelación y devolución total del anticipo | La devolución deja disponible cero. Una segunda devolución falla. |
| A09 | Se modifica el catálogo después del cierre | Presupuesto, comanda y documentos conservan los valores originales. |
| A10 | Se carga dos veces la misma compra | Rechazo por clave única. Otro proveedor puede usar la misma numeración. |
| A11 | Se cancela una reserva antes de la consulta | Se libera el horario y se anula el recordatorio. No se crea comanda. |
| A12 | Se intenta aplicar la misma seña desde dos terminales | No se aplica más del monto recibido. |

## 8. Decisiones para la próxima reunión

| Pregunta | Propuesta inicial | Impacto si cambia |
|---|---|---|
| ¿Un paciente puede tener varios responsables simultáneos? | Un tutor principal vigente. | Agregar relación PetOwner con vigencia, responsabilidad de pago y autorización. |
| ¿Se reserva antes de conocer la sala? | Sala obligatoria. | Admitir reserva provisional y definir cuándo asignar capacidad. |
| ¿Un profesional puede trabajar en varias clínicas independientes? | Una cuenta por clínica. | Separar identidad y membresías, revisar el login y la matrícula. |
| ¿Se exige seña siempre? ¿Caduca el prequirúrgico? ¿Cómo se resuelven urgencias? | Importe configurable por presupuesto, revisión del profesional y sin excepciones automáticas. | Definir reglas por tipo de cirugía, autorizaciones y registro de excepciones. |
| ¿Qué llaman “factura X” en la clínica? | Detalle interno separado de la factura fiscal. | Solicitar un ejemplo anonimizado y validar el circuito con contabilidad. |
| ¿Puede una factura agrupar consultas o dividir una comanda? | Una comanda por atención y una factura vigente por comanda. | Agregar líneas de imputación fiscal entre facturas y comandas. |
| ¿Proveedores implica también pagos y stock? | Solo carga y validación de facturas de compra. | Incorporar cuentas por pagar y existencias como módulos separados. |

**Secuencia propuesta.** Primero aislamiento, usuarios, tutores, pacientes y agenda. Después atención, historia, catálogo y comanda. Luego quirófano con presupuestos, señas y caja. Finalmente comprobantes y compras. Validar cada etapa con ejemplos anonimizados de la clínica antes de crear migraciones.
