# Guía · Clientes

## Para qué sirve

Es la agenda del negocio. Cada cliente tiene su ficha: datos de contacto, direcciones de entrega, datos para factura, su lista de precios, sus mascotas, todo lo que ha comprado y lo que debe. Desde la ficha se cobra la deuda, se descarga su estado de cuenta y se le escribe por WhatsApp.

## Cómo se conecta con lo demás

- **Ventas:** al asignar un cliente a una venta, el carrito usa sola su lista de precios (por ejemplo «Mayoreo») y ofrece sus direcciones. Con cliente se puede dejar parte de la venta como deuda.
- **Caja:** lo que se cobra de una deuda en efectivo entra a la caja abierta de quien cobra.
- **Entregas:** la dirección de envío queda guardada en la venta tal como estaba ese día. Si después el cliente cambia o borra esa dirección, la venta lo avisa.
- **Mascotas:** cada línea de una venta puede llevar «Para: Firulais», y el historial del cliente se puede ver por mascota.
- **Cotizaciones:** las cotizaciones hechas al cliente aparecen en su ficha.
- **Chatbot:** el cliente que escribe por WhatsApp puede quedar registrado aquí con sus mascotas.

## Quién puede hacer qué

| Persona | Qué puede hacer |
|---|---|
| **Quien solo ve clientes** | Ver la lista y las fichas, sin montos de dinero si no tiene permiso de ventas. |
| **Quien edita clientes** | Dar de alta, editar datos, direcciones y mascotas, archivar mascotas. |
| **Quien borra clientes** | Lo anterior, más «Eliminar…» un cliente y «Eliminar datos de la mascota». |
| **Quien ve ventas** | Ve deudas, totales, la pestaña «Ventas», «Cobros y recibos» y descarga estados de cuenta. |
| **Quien cobra** (con caja abierta) | Usa «Cobrar todo» para cobrar la deuda del cliente. |
| **Quien exporta clientes** | Usa «Exportar CSV». Es un permiso aparte («Exportar clientes»), y ni siquiera el permiso de editar todos los clientes lo incluye. |

---

## Lista de clientes

**Qué ves:** nombre y teléfono, deuda (con «Vencida» en rojo), «Vencido desde», última compra, total comprado, mascotas y lista de precios. Abajo, el número de clientes y la suma de deuda de lo que estás viendo («Total del filtro»).

**Cómo hacerlo**
1. Abre **Clientes** en el menú (dentro de POS).
2. Usa las pestañas de arriba para vistas rápidas: **Todos**, **Con deuda vencida**, **Inactivos +90 días**, **Mejores clientes**, **Nuevos este mes**.
3. Escribe en **Buscar clientes o mascotas…** un nombre, correo, teléfono (por ejemplo «5512349901») o el nombre de una mascota. Si encuentra por mascota, la fila dice «Bruno (mascota de Ana…)».
4. Pulsa **Filtros** para filtrar por deuda (con deuda, monto, vencida hace más de 30/60/90 días), compras (total, número, ticket promedio, última compra), mascotas (especie, tamaño), ubicación (colonia, municipio, ciudad, CP, zona de reparto) y datos comerciales (lista de precios, cliente de confianza, con RFC, con correo, con teléfono). Cada filtro activo aparece arriba como etiqueta; con la ✕ se quita y con **Limpiar todo** se quitan todos.
5. Cambia el orden con **Ordenar:** (vencido más antiguo, mayor deuda, compra más reciente, mayor total, nombre, alta más reciente).
6. En **Columnas** eliges qué columnas ver (correo, colonia, RFC, alta, compras, ticket promedio, de confianza) y la densidad.
7. Si armaste una combinación útil, pulsa **Guardar vista**. **Restablecer** vuelve a la vista original.
8. Pulsa el nombre de un cliente para abrir su ficha. El menú **⋮** de la fila tiene **Editar**, **Mascotas**, **Ver historial de ventas** y **Eliminar…**.

**En el celular:** cada cliente es una tarjeta con su última compra o su deuda vencida. **Vista:** cambia la pestaña y **Seleccionar** activa la selección para las acciones masivas.

**Tip para la reunión:** busca escribiendo el teléfono sin espacios ni «+52». Escrito tal como sale en la lista («+52 55 …») no lo encuentra. Para nombres, escríbelos con acentos («Domínguez»).

## Dar de alta un cliente

**Cómo hacerlo**
1. En la lista pulsa **Crear cliente**.
2. En **Datos básicos** escribe **Nombre** (obligatorio), **Apellido**, **Teléfono** (elige la lada; México +52) y **Correo electrónico**.
3. Si el cliente tiene precios especiales, activa **Asignar una lista de precios al cliente** y elige la lista (PUBLICO, Mayoreo, Veterinarias, Empleados).
4. En **Direcciones** pulsa **Añadir dirección** (ver la sección siguiente).
5. En **Notas** escribe lo que conviene recordar del cliente.
6. Para facturar, abre **Datos de facturación**: Razón social, Código postal fiscal, R.F.C., Régimen fiscal y, si hace falta, **Mostrar dirección de facturación**.
7. **Importante:** vuelve a **Datos básicos** antes de pulsar **Crear cliente** (o **Guardar cambios** al editar). Desde «Datos de facturación» el botón no responde todavía.

**Editar:** desde la ficha, **⋮ → Editar** o el botón **Editar** de «Datos y direcciones». Al editar aparece además **Cliente de confianza** (lo marca con la etiqueta «De confianza» en su ficha) y la pestaña **Mascotas**.

**Qué revisar:** el sistema todavía no revisa el largo del teléfono, del código postal ni del RFC. Conviene verificarlos al capturarlos.

## Direcciones

**Cómo hacerlo**
1. En el editor del cliente pulsa **Añadir dirección**.
2. Llena **Calle** (obligatoria), **Número exterior**, **Número interior**, **Código postal**, **Colonia**, **Municipio / Delegación**, **Ciudad** y **Estado**.
3. En **Ubicación en el mapa (opcional)** toca el mapa para poner el pin y arrástralo hasta la casa. **Quitar pin** lo borra.
4. Pulsa **Añadir dirección**. La dirección queda guardada de inmediato y muestra **Con ubicación** o **Sin ubicación**.
5. Para cambiarla o borrarla, usa el **⋮** de la dirección: **Editar** o **Quitar dirección**. Ojo: «Quitar dirección» la borra al momento, sin preguntar.

**Cómo se usa después:** al asignar el cliente en una venta, el sistema ofrece sus direcciones (con «Con ubicación» si tienen pin) o «Sin dirección de envío». Si luego el cliente cambia o borra esa dirección, el detalle de la venta dice «El cliente cambió esta dirección después de la venta.» o «El cliente eliminó esta dirección después de la venta.». La venta conserva la dirección original.

## Mascotas

**Cómo hacerlo**
1. En la ficha abre la pestaña **Mascotas** (o en la lista, **⋮ → Mascotas**).
2. Pulsa **Añadir mascota**: **Nombre**, **Especie** (Perro, Gato u Otra; con «Otra» se escribe cuál, por ejemplo «Conejo»), **Raza**, **Tamaño**, **Edad** (**Sin edad**, **Edad aproximada** en años y meses, o **Fecha de nacimiento**), **Alergias** y **Notas**.
3. Pulsa **Añadir mascota**. Las alergias se ven resaltadas en la lista.
4. Si ya hay otra mascota con el mismo nombre, avisa «Ya hay otra mascota llamada…» y la guarda igual.
5. En el **⋮** de cada mascota:
   - **Editar**: cambia cualquier dato.
   - **Archivar…**: para cuando la mascota ya no está. Pide un motivo opcional, conserva su historial y se puede **Restaurar** desde **Ver archivadas**.
   - **Eliminar datos de la mascota…**: borra todo y no se puede deshacer. Solo para quien pide que se borren sus datos. La ventana ofrece **Archivar en su lugar**.

**Cómo se conecta:** en la venta, cada producto puede llevar «Para: Firulais». En la pestaña **Ventas** del cliente se filtra por mascota. Un cliente puede tener hasta 20 mascotas activas.

## Ventas y deuda del cliente (cobranza, estado de cuenta)

**Qué ves en la ficha:** arriba, **Deuda**, **Vencido**, **Total comprado**, **Ticket promedio** y **Última compra**. Si debe, un aviso «Debe $… · N ventas por cobrar» con **Ver ventas**.

**Pestañas**
- **Resumen:** gráfica de ventas por mes, últimas ventas, mascotas, dirección principal y notas.
- **Ventas:** todas sus ventas con filtros **Todas**, **Con saldo**, **Sin entregar**, **Vencidas** y por **Mascota**. Toca una venta para ver sus productos.
- **Cobros y recibos:** cada pago y cada «Cobrar todo», con método, cajero y botones **Ticket** y **A4** para reimprimir el comprobante.
- **Cotizaciones:** las cotizaciones del cliente con su estado y vigencia.
- **Datos y direcciones:** contacto, datos fiscales, direcciones y notas.

**Hacer una venta con deuda**
1. En la ficha pulsa **Nueva venta**: se abre una venta con el cliente ya asignado.
2. Agrega productos, pulsa **Cobrar**, elige **Efectivo** y escribe solo lo que paga hoy.
3. En **Sesión de caja** elige tu caja.
4. Con **Agregar fecha de vencimiento** eliges cuándo vence. Si no eliges, vence en 15 días.
5. Pulsa **Confirmar cobro · Deuda $…**.

**Cobrar la deuda («Cobrar todo»)**
1. Abre tu caja en **Caja**.
2. En la ficha del cliente pulsa **Cobrar todo $…**.
3. Verás las ventas con deuda en orden de vencimiento, la más vieja primero.
4. Elige uno o varios métodos (efectivo, tarjeta, transferencia) y escribe los montos. La tabla muestra cuánto se abona a cada venta y cuánto queda. Si pagan de más en efectivo, se calcula el cambio. Con tarjeta no se puede pagar de más.
5. Pulsa **Cobrar $…**. Aparece «Cobro registrado» con **Imprimir comprobante** y **Descargar A4**.
6. Los indicadores, las ventas y los cobros del cliente se actualizan solos.

**Estado de cuenta**
1. En la ficha pulsa **Estado de cuenta**.
2. Elige **Este mes**, **Mes anterior**, **Últimos 3 meses** o **Elegir fechas** (hasta un año).
3. Pulsa **Descargar PDF**. Trae los datos del cliente, su deuda de hoy, las ventas del periodo y los pagos recibidos.

**WhatsApp:** **⋮ → Escribir por WhatsApp** abre el chat con el número del cliente, sin mensaje escrito.

**Cuidado al eliminar:** hoy **⋮ → Eliminar…** borra al cliente aunque deba dinero, y sus ventas quedan como «Público en general». Antes de borrar a alguien, revisa que su deuda esté en $0.00.

## Acciones masivas

**Cómo hacerlo**
1. En la lista marca la casilla de cada cliente, o la casilla del encabezado para marcar toda la página.
2. Para llevar todos los del filtro (no solo la página), pulsa **Seleccionar los N clientes del filtro**.
3. En la barra que aparece abajo:
   - **Estados de cuenta PDF**: eliges el periodo y **Descargar ZIP**. Baja un PDF por cliente, con su nombre, en un solo archivo. Máximo 50 clientes por descarga; si pasas de 50, el botón se apaga y lo explica.
   - **Exportar CSV**: baja una hoja de cálculo con los datos de los clientes elegidos (contacto, lista de precios, RFC, dirección principal, mascotas y, si tienes permiso de ventas, deuda y compras). Hasta 10,000 clientes. Solo aparece para quien tiene el permiso «Exportar clientes».
4. La ✕ de la barra quita la selección.

**No existe** borrar varios clientes a la vez. Se borran uno por uno desde su menú ⋮.
