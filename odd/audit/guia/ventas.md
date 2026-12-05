# Guía · Ventas en el punto de venta

## Para qué sirve

Es la caja registradora del negocio. Aquí el cajero arma la cuenta del cliente, aplica precios y descuentos, cobra con uno o varios métodos y entrega el cambio. Después, cualquiera con permiso consulta el historial, abre una venta, imprime el recibo, cobra una deuda o cancela una venta y devuelve el dinero.

## Cómo se conecta con lo demás

- **Productos e inventario:** el catálogo de la venta muestra los productos activos con su precio y sus existencias. Cada venta descuenta existencias y una cancelación las devuelve.
- **Clientes:** se puede asignar un cliente a la venta. Con cliente se puede dejar deuda, enviar a domicilio y ganar promociones para clientes registrados.
- **Promociones:** las promociones automáticas se aplican solas y el carrito explica cuál se aplicó.
- **Listas de precios:** cada venta usa una lista (PUBLICO, Mayoreo…). Si un producto no tiene precio en la lista elegida, se usa el de PUBLICO y se avisa en la línea.
- **Caja:** el efectivo cobrado entra a la caja abierta del cajero y forma parte de su corte.
- **Cotizaciones y pedidos:** una venta se puede convertir en cotización, o en pedido con envío a domicilio.
- **Reembolsos:** al cancelar una venta pagada, el dinero queda como «reembolso pendiente» hasta que alguien lo devuelve.

## Quién puede hacer qué

| Persona | Qué puede hacer |
|---|---|
| **Cajero** | Abrir su caja, vender, cobrar, dejar deuda a un cliente, cobrar deudas, liquidar reembolsos. No autoriza precios bajos, no quita promociones automáticas, no cancela ventas, no hace cotizaciones. |
| **Gerente** | Todo lo de ventas, más: autorizar con su PIN precios y descuentos que bajan más del límite, quitar promociones automáticas, cancelar ventas, pasar ventas a cotización y fijar el límite de autorización de la sucursal. No abre caja. |
| **Administrador** | Todo. |

---

## Hacer una venta

**Cómo hacerlo**
1. Abre **Nueva venta** en el menú lateral.
2. Busca el producto en «Nombre, SKU o código», o filtra con «Todas las categorías», las categorías frecuentes o **Con existencias**.
3. Pulsa **Agregar** en la tarjeta. Si el producto tiene presentaciones, pulsa **Ver variantes** y elige una.
4. Toca una línea del carrito para cambiar la cantidad (− / +), **Cambiar precio**, **Descuento**, **Ver detalles** o **Quitar**.
5. Para atender a otro cliente sin perder esta venta, pulsa **+** junto a las pestañas de arriba. Cada pestaña es una venta abierta y toma el nombre del cliente.
6. Para asignar un cliente, pulsa **Asignar cliente**, búscalo por nombre, correo o teléfono y elige su dirección de envío o «Sin dirección de envío».
7. En el menú **⋯** del carrito están **Pasar a cotización…** (solo gerente), **Descuento a toda la venta…** y **Vaciar venta…**.
8. **Pedido** convierte la venta en un pedido con envío. Primero hay que asignar un cliente.
9. Al cerrar una pestaña que tiene productos, el sistema pregunta «¿Cerrar Venta 1?» y ofrece **Seguir con la venta** o **Cerrar y descartar**.

**Qué ver en la reunión:** el carrito muestra siempre «Subtotal · N productos · N unidades», los descuentos y el **Total a cobrar**. La tecla **F8** abre el cobro.

## Cobrar (uno o varios métodos)

**Cómo hacerlo**
1. Pulsa **Cobrar** (o F8).
2. Elige un método: Efectivo, Tarjeta crédito, Tarjeta débito, Transferencia (y los métodos que haya dado de alta el negocio). El primero se llena con el total.
3. Para dividir el pago, elige otro método. Entra con lo que falta.
   - **Lo que falta**: completa ese método con el saldo pendiente.
   - **Repartir en partes iguales**: divide el total entre los métodos elegidos.
   - **Por porcentaje**: escribe, por ejemplo, 70 y 30 y pulsa **Aplicar porcentajes**.
4. Con efectivo, escribe lo que entrega el cliente. Abajo se ve el **Cambio**.
5. En **Sesión de caja** elige tu caja abierta. Revísalo siempre: hoy viene en «Sin caja» y hay que elegirla a mano.
6. Si quieres registrar el número de autorización de la tarjeta, escríbelo en la referencia.
7. Pulsa **Confirmar cobro**. Aparece «Cobro confirmado» con el folio, el total, lo pagado y el cambio.

**Reglas que cuida el sistema**
- Lo pagado con tarjeta o transferencia no puede pasar del total.
- El cambio nunca puede ser mayor que el efectivo entregado.
- **Venta con deuda:** con un cliente asignado, se puede cobrar solo una parte. El botón dice «Confirmar cobro · Deuda $…». Con **Agregar fecha de vencimiento** eliges cuándo vence la deuda. Hoy solo funciona si la parte pagada incluye efectivo.
- **Entrega a domicilio:** con un cliente que tenga dirección, activa el interruptor. La venta queda «No entregada» hasta que se entrega.

**Cobrar una deuda después:** abre la venta en **Ventas**, pulsa **Registrar pago**, elige el método y el monto y confirma. El efectivo entra solo a tu caja.

## Descuentos, precios y promociones

**Descuento a una línea**
1. Toca la línea → **Descuento**.
2. Elige **Monto** o **Porcentaje**, escribe el valor y, si quieres, un título y un motivo. Antes de aplicar ves «Precio actual → Precio final».
3. Pulsa **Aplicar descuento**. La línea muestra el precio tachado y «Descuento manual».

**Descuento a toda la venta:** ⋯ → **Descuento a toda la venta…**, elige porcentaje o monto fijo y pulsa **Aplicar a todos**.

**Cambiar la lista de precios de la venta:** en el selector del carrito (por ejemplo «PUBLICO») elige otra lista y confirma «Cambiar lista». Los productos sin precio en esa lista avisan «Sin precio en Mayoreo: se usa PUBLICO».

**Cambiar el precio de un producto**
1. Toca la línea → **Cambiar precio**.
2. En **Lista de precios** eliges entre las listas que tienen precio. Cada una muestra la diferencia, por ejemplo «−$110.00 · −8.8 %». Elegir una lista nunca pide autorización.
3. En **Precio manual** escribes el nuevo precio y eliges el motivo: «Igualar precio de otra tienda», «Producto dañado o de exhibición», «Cliente frecuente» u «Otro». Luego pulsa **Aplicar**.

**Autorización del gerente**
- El gerente fija el límite en **Sistema → Punto de venta**, por ejemplo «Pedir gerente si el precio baja más de 10 %». Si lo deja vacío, nunca se pide.
- Cada gerente crea su PIN de 4 a 6 dígitos en **Mi perfil → PIN de autorización → Crear PIN**. Para eso escribe su contraseña.
- Si un precio manual o un descuento baja más del límite, aparece **Autorización de gerente**: cuánto baja, el límite y el precio de referencia. El gerente elige su nombre, escribe su PIN, revisa el motivo y pulsa **Autorizar y aplicar**.
- Con un PIN incorrecto, el sistema avisa cuántos intentos quedan. Después de 5 errores, el PIN se bloquea 15 minutos.

**Promociones**
- Las automáticas se aplican solas. Por ejemplo, «$100 de descuento en compras mayores a $1,000».
- Pulsa la línea **Descuentos** del carrito para ver qué promoción se aplicó y cuánto descontó.
- **Quitar una promoción automática (solo gerente):** en el desglose pulsa la ✕, elige el motivo («Cliente no aplica», «Error de captura», «Autorizado por gerente» o uno propio) y pulsa **Quitar promoción**. Queda escrito quién la quitó y por qué, y sigue quitada aunque cambies el cliente o la lista. **Volver a aplicar** la regresa si todavía aplica.
- El cajero ve la promoción pero no puede quitarla.

## Apartados / pagar en tienda

- Algunos pedidos del chatbot llegan como **«Apartado · pagar en tienda»**: el cliente paga al recoger antes de una fecha límite.
- En **Ventas** se reconocen por la leyenda debajo del cliente. Cuando el plazo vence y hay un pago a medias, dicen **«Apartado vencido · revisar»**.
- En el detalle de la venta, la tarjeta **Apartado** muestra el estado. **Registrar pago** sirve para cobrar lo que falta cuando el cliente llega.
- Una venta cancelada por plazo vencido dice **«Venta cancelada»** y **«Plazo vencido»**.
- Cambiar la fecha límite y **Vencer apartado ahora** avisan al cliente por WhatsApp. El dueño hace esas pruebas en persona.
- Desde la caja no se crean apartados; solo llegan del chatbot.

## Historial de ventas

**Cómo hacerlo**
1. Entra a **POS → Ventas**.
2. Las pestañas de arriba son **Todas** (ventas confirmadas), **Cobranza** (con deuda, de mayor a menor) y **Entregas** (pendientes de entregar).
3. **Buscar ventas…** busca por folio o cliente.
4. **Filtros** permite filtrar por folio (escribe «#15» y pulsa Enter), estado (Confirmada, Cancelada), estado de pago (Pagada, Parcial, A crédito), método de pago, entrega, cliente, cajero, montos y fechas. **Limpiar todo** quita todos los filtros.
5. **Ordenar:** Más recientes, Más antiguas, Total mayor a menor, Total menor a mayor o Mayor deuda primero.
6. **Columnas** permite mostrar u ocultar columnas (Método, Vence, Cajero, Vendedor, Canal, Factura…), fijarlas a un lado y elegir la densidad.
7. Abajo están el **Total del filtro** (suma de ventas y de deuda) y la paginación. El número de filas por página (5 a 50) se recuerda aunque recargues.
8. Pulsa una venta para abrir su detalle: productos, pagos, historial, totales, **Recibo A4** o **Recibo ticket**, **Asignar vendedor**, **Agregar comentario** y **Registrar pago** si tiene deuda.
9. **Guardar vista** guarda la combinación de filtros que más uses.

En el celular las ventas se ven como tarjetas con el total, lo pagado y el saldo.

## Cancelar y reembolsar

**Cancelar una venta (gerente)**
1. Abre la venta → **⋮ Más acciones de la venta** → **Cancelar venta…** → **Cancelar venta**.
2. La venta queda «Cancelada», con la fecha y quién la canceló. Las existencias vuelven al inventario.
3. Si la venta estaba pagada, se crea un **reembolso pendiente** por el monto pagado.
4. Hoy solo se pueden cancelar ventas que todavía no se entregaron (por ejemplo, con entrega a domicilio pendiente). Una venta de mostrador ya entregada no se puede cancelar.

**Devolver el dinero (cajero o gerente)**
1. Entra a **POS → Reembolsos pendientes**. Arriba se ve cuánto hay por devolver y la lista empieza por los más antiguos.
2. En la fila pulsa **⋮ → Liquidar…**. El panel muestra total, devuelto y pendiente.
3. Escribe el monto o pulsa **Devolver todo**. Se puede devolver solo una parte.
4. Elige el **Método de devolución** (puede ser distinto al original), una referencia si es transferencia y la fecha y hora.
5. Si devuelves efectivo de tu caja, activa **Registrar como salida de mi caja**.
6. Pulsa **Liquidar $…**.
   - Si fue una parte, el aviso dice «Devolución parcial registrada. Quedan $… por devolver» y la fila queda marcada «Parcial».
   - Si se devolvió todo, dice «Devolución completada» y la fila desaparece de la lista.
7. En el detalle de la venta cancelada, la sección **Reembolsos** muestra lo devuelto y lo pendiente.
