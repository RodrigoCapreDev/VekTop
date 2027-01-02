# VetLine · Contexto de producto y desarrollo

VetLine es una aplicación para clínicas veterinarias argentinas. Recepción, veterinarios y caja la usan durante la atención. Priorizá que puedan identificar al paciente, entender el estado de la atención y avanzar con pocos clics.

Estas preferencias orientan las decisiones que el usuario deja abiertas. Si pide algo distinto, seguí el pedido actual.

## Cómo trabajar con el usuario

- Trabajá siempre en una rama específica para cada cambio. Antes de editar, verificá la rama activa. No hagas commits directos en `main`. Integrar cambios en `main` local o remoto requiere aprobación explícita del usuario para esa rama.

- Hablá en español rioplatense, con voseo. Sé breve y concreto. Contá qué cambió, cómo lo probaste y qué quedó pendiente.
- Avanzá con decisiones reversibles y mostrale una versión funcional para iterar. Preguntá cuando la respuesta cambie el alcance o implique un riesgo real.
- Cuando algo ya le gusta y señala un detalle, conservá el resto. Si comparte una captura, revisá la composición completa y el espacio que ocupa cada elemento.
- Buscá primero el componente compartido. Si dos pantallas resuelven la misma tarea, aplicá la mejora en un solo lugar y comprobá ambas. Agenda y Quirófano son el ejemplo para el selector de fecha.
- Distinguí entre cambios locales, cambios subidos a main y cambios publicados. Una autorización puntual para publicar corresponde a ese pedido.

## Estilo visual

### Estructura estándar de página

- Las rutas internas van dentro de `AppLayout`. Su `Outlet` ya está en `frontend/src/components/layout/PageSurface.jsx`, que define el fondo blanco, borde fino, esquinas redondeadas, sombra y espacios adaptables. Para una nueva pantalla interna, empezá directamente por el encabezado y las acciones.
- Usá una sola superficie por página. Ordená el contenido con título, acciones, filtros cuando correspondan y área de trabajo. Evitá repetir el marco y el padding exterior en cada sección. Las tablas pueden tener su propio borde fino.
- El marco se ajusta al contenido. En Agenda y Quirófano, `data-calendar-scroll` identifica la grilla o lista que aprovecha la altura disponible y tiene scroll propio.
- Fuera de `AppLayout`, reutilizá `PageSurface` en el panel de plataforma y formularios independientes. La portada comercial y la pantalla de TV conservan su diseño específico.

### Criterios visuales

- Para editar un dato o una ficha, preferí un lápiz visible en el extremo derecho del encabezado de la ficha, separado del nombre y las alertas, sin texto, borde ni fondo propio. Usá un tono neutro, un área cómoda para tocar, nombre accesible, ayuda al pasar el cursor y foco visible. Conservá el texto cuando el significado del ícono sea ambiguo.
- Dejá las acciones frecuentes a la vista y agrupá las delicadas en «Más acciones» con confirmación. En filtros, preferí el embudo con menú flotante que mantiene la tabla en su lugar. Permití desmarcar con otro clic y combinar opciones compatibles.

La referencia es una web moderna con el orden de una ficha clínica. Tomá de la planilla la alineación, la densidad y el orden de lectura. Evitá la cuadrícula visible, los renglones y las franjas de color en cada campo.

- **Una superficie blanca por tarea.** Agrupá datos relacionados con títulos, alineación y separadores finos. Evitá encadenar tarjetas o dejar una columna vacía debajo de un resumen corto.
- **Densidad cómoda.** Aprovechá el ancho disponible, especialmente en Configuración y Consulta. Juntá campos breves en una fila, reservá amplitud para escribir y apilá los campos en pantallas chicas.
- **Contraste con intención.** Mantené la barra lateral clara, texto oscuro y acentos verde petróleo en acciones y selección. Usá bordes suaves y estados de foco visibles. Si todo se ve pálido, revisá primero la jerarquía y el contraste.
- **Listas fáciles de recorrer.** Destacá el dato principal, alineá información secundaria y acciones, y hacé reconocibles los estados. Las celdas que abren perfiles mantienen el fondo blanco en reposo, con respuesta al pasar el cursor y al navegar con teclado.
- **Bordes y radios sobrios.** En modales y paneles, reservá el borde fino para los bloques principales y las tablas; evitá encadenar cajas con borde dentro de cajas (como recuadrar cada renglón de un formulario). Mantené radios moderados y coherentes (`rounded-md` en campos y botones, `rounded-xl` en tarjetas internas y `rounded-2xl` solo en la superficie principal o marco del modal).
- **Controles parejos y sin saltos.** Al alternar modos en una misma fila (por ejemplo *Consumidor final* y *Asociar cliente*), conservá la misma altura, tipografía y alineación de los campos. Aprovechá el espacio vertical evitando pies de modal vacíos o subtítulos redundantes en operaciones frecuentes.
- **Transiciones tranquilas.** Conservá el tamaño del contenido durante la carga con esqueletos discretos. Mostrá las cifras reales con una aparición suave. Evitá mostrar un cero provisorio, mover controles o cambiar la altura del calendario al pasar de mes.

## Patrones de interacción

- En **Consulta**, usá una página propia. Paciente y tutor arriba, motivo y constantes en una fila, notas en columnas y tratamiento a todo el ancho. Los campos de texto crecen con el contenido, sin tiradores visibles. Conservá el borrador y la firma al ajustar el diseño.
- En **Agenda** y **Quirófano**, priorizá ver varios turnos con poco desplazamiento. Al tocar «Hoy» se abre el calendario. Usá selectores de fecha, hora y listas coherentes también dentro de los modales.
- En **Nuevo turno**, esperá a que el usuario busque antes de mostrar tutores o pacientes. Evitá cargar la pantalla con resultados que todavía no pidió.
- **Desplegables y buscadores flotantes.** Todos los selectores y buscadores (`SearchPicker`, `DateTimeField`, selector de caja) deben abrirse flotando sobre el contenido (capa superior / `popover`), sin estirar tarjetas ni desplazar controles vecinos. En ventas de mostrador y facturación, mostrá los ítems como una planilla tipo tabla con buscador rápido arriba.
- En las tablas, permití abrir la ficha directamente desde el paciente. Conservá el acceso por teclado y evitá que los botones de la fila disparen la navegación.
- Usá los nombres del negocio. «Agenda» reemplaza a «Turnos generales». Una comanda abierta pasa a Ventas al cerrarse. Mantené separadas ambas vistas.

## Verificación y demo

- Para cambios visuales, revisá escritorio y celular con datos representativos. Comprobá que se pueda leer, escribir y completar la tarea sin saltos ni desplazamiento horizontal innecesario.
- San Roque es la clínica ficticia de referencia. Mantené pocos ejemplos útiles en todas las secciones, incluidos Quirófano y Caja. Revisá las fechas y filtros que determinan qué se ve al entrar.
- Si el problema ocurre en la web publicada, distinguí los datos locales de los de Hetzner. Dejá los comandos de actualización a mano en [la guía del VPS](docs/deploy/actualizar.md).
