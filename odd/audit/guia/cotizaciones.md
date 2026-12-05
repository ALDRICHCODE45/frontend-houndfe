# Guía: Cotizaciones, Promociones y Pedidos por reposición

Estas tres partes del punto de venta trabajan con los mismos productos, clientes y precios que la caja. Las tres se encuentran en el menú **POS**.

- **Cotizaciones**: le das al cliente un presupuesto formal en PDF y, cuando acepta, lo conviertes en venta sin volver a capturar nada.
- **Promociones**: descuentos que el sistema aplica solo, o que el cajero aplica cuando corresponde.
- **Pedidos por reposición**: la fila de clientes que esperan un producto agotado. El chatbot los anota y el equipo los sigue desde aquí.

---

## 1. Cotizaciones (crear, enviar, convertir en venta)

### Para qué sirve
Preparar un presupuesto con productos, cantidades, precios y descuentos y mandárselo al cliente por correo o entregárselo impreso. Cada cotización tiene un número propio, por ejemplo **C-202612-000001**, que sirve para buscarla. Cuando el cliente acepta, la cotización se vuelve una venta en caja con los mismos precios.

### Cómo se conecta con lo demás
- Usa el **catálogo de productos** y las **listas de precios**. Muestra la existencia de cada producto, aunque cotizar no aparta mercancía.
- Usa los **clientes**. Puedes elegir uno existente o darlo de alta desde la misma pantalla.
- Aplica las **promociones** de producto vigentes y permite agregar promociones manuales.
- Se conecta con la **caja** en dos sentidos: una cotización se convierte en venta y una venta en curso se guarda como cotización.

### Qué puedes hacer
- Ver todas las cotizaciones por estado: Todas, Borradores, Enviadas, Expiradas, Canceladas y Convertidas.
- Buscar por folio (completo o solo el número final) o por nombre del cliente.
- Crear, editar y guardar borradores.
- Poner fecha de vencimiento (7, 15 o 30 días, una fecha exacta o sin vencimiento).
- Cambiar el precio de una línea, quitar productos y escribir notas.
- Previsualizar el PDF.
- Enviar por correo, o marcar como enviada si la entregaste en persona.
- Convertir en venta.
- Cancelar con un motivo y eliminar borradores o cotizaciones canceladas.

### Cómo hacerlo

**Crear una cotización**
1. Menú **POS → Cotizaciones** → botón **Nueva cotización**. Se abre un borrador con su folio.
2. En la tarjeta **Cliente**, pulsa **Cambiar cliente** y elige uno de la lista. Si no existe, pulsa **Nuevo cliente**, llena nombre, teléfono y correo, y pulsa **Crear cliente**.
3. En **Productos**, pulsa **Agregar producto**, busca por nombre, SKU o código y toca el producto. Repite para cada producto.
4. Ajusta las cantidades con **–** y **+**.
5. Para un precio especial, abre el menú **⋮** de la línea → **Cambiar precio…** → escribe el precio → **Aplicar**. La línea queda marcada como «Precio manual».
6. En **Expira**, elige **7 días**, **15 días**, **30 días** o una fecha en el calendario.
7. Escribe en **Notas** las condiciones para el cliente.
8. Revisa el **Resumen** (subtotal, descuentos, IVA incluido y total) y pulsa **Guardar borrador**. Los cambios se guardan solos; el botón solo lo confirma.

**Promociones dentro de la cotización**
- Las promociones automáticas de producto aparecen solas en **Promociones → Aplicadas**.
- Para usar una promoción manual: **Agregar promoción** → elegirla en la lista.
- Para no aplicar una automática: pulsa **Vetar**. Para devolverla: **Re-activar**.

**Ver o imprimir el PDF**
- Pulsa **Previsualizar PDF**. Se abre el documento con logo, folio, cliente, productos, totales y fecha de validez.

**Enviar la cotización**
1. Pulsa **Enviar cotización**.
2. Si el cliente tiene correo, aparece su nombre y su email. Pulsa **Enviar por email** y el cliente recibe el PDF.
3. Si la entregas en mano, o el cliente no tiene correo, pulsa **Marcar como enviado**.
4. La cotización pasa a **Enviada** y ya no se puede editar.

**Convertir en venta (cuando el cliente acepta)**
1. Abre la cotización:
   - Si está enviada, pulsa **Convertir en venta**.
   - Si es borrador, abre el menú **⋮** → **Convertir en venta…**.
2. Confirma en **Convertir en venta**. Se abre la caja con una venta que tiene exactamente los mismos productos, precios y descuentos cotizados.
3. Si hoy hay alguna promoción nueva para esos productos, la caja la muestra como «No aplicada por venir de una cotización». El cajero puede pulsar **Volver a aplicar** o **Aplicar**.
4. La cotización queda como **Convertida en venta**, con la fecha y el enlace **Ver venta**. Si esa venta se descarta, la cotización lo indica y permite **Convertir de nuevo**.
5. Si se cotizó un precio manual muy por debajo de la lista, más del 10 %, al convertir se pide **Autorización de gerente** con su PIN y un motivo.

**Guardar una venta de la caja como cotización**
1. En **Nueva venta**, con productos en el carrito, abre **⋯ (Más opciones de la venta)** → **Pasar a cotización…**.
2. Escribe, si quieres, una **Nota para el cliente** (hasta 280 caracteres) y pulsa **Pasar a cotización**.
3. La venta en curso se cierra y se abre la cotización nueva con los mismos productos y precios. Si alguna promoción no se puede llevar a la cotización, el sistema avisa cuál y por cuánto.
4. También al cerrar una pestaña de venta la caja ofrece **Guardar como cotización**.

**Cancelar o eliminar**
- **Cancelar** (solo borradores): menú **⋮** → **Cancelar cotización…** → elige el motivo («El cliente pidió cancelar», «El cliente rechazó por precio», «La cotización expiró sin respuesta», «Otro motivo») → **Cancelar cotización**.
- **Eliminar** (borradores y canceladas): en la lista, menú de la fila → **Eliminar…** → **Eliminar**. Las enviadas, vencidas y convertidas no se pueden eliminar: quedan como registro.

### Quién puede hacerlo
- **Gerente**: ver, crear, editar, enviar, cancelar, eliminar y convertir en venta.
- **Cajero**: no ve el apartado Cotizaciones ni el botón «Pasar a cotización».
- Convertir en venta requiere permiso para vender y para modificar cotizaciones.

---

## 2. Promociones (cada tipo, cómo se aplican)

### Para qué sirve
Crear descuentos que el sistema calcula solo en la caja (y en las cotizaciones, para los descuentos de producto), con fechas, días, clientes, listas de precio y un límite de unidades opcional.

### Cómo se conecta con lo demás
- Se aplican en **Nueva venta** (caja) y en **Cotizaciones**.
- Se pueden limitar a **clientes** concretos, a **listas de precios** o a **días de la semana**.
- Las promociones con límite de unidades descuentan ese cupo cuando la venta se cobra.
- La opción **Disponible para el chatbot (WhatsApp)** hace que el bot pueda ofrecerla a los clientes.

### Los tipos que ofrece el sistema

| Tipo (como aparece en pantalla) | Qué hace | Ejemplo probado |
| --- | --- | --- |
| **Descuento en productos** | Porcentaje o monto fijo sobre productos, marcas, categorías o variantes elegidas. | 20 % en «Peine Antipulgas Metálico»: $69.00 → $55.20 |
| **Descuento en el total del pedido** | Porcentaje o monto fijo sobre toda la compra, opcionalmente desde un monto mínimo. | $50 menos en compras desde $300 |
| **2x1, 3x2 o similares** | Al comprar cierta cantidad, unidades extra gratis o con descuento. Hay atajos: **2x1**, **3x2**, **Segundo al 50%**. | 2x1 en «Hueso de Nailon»: 2 × $139.00 → pagas $139.00 |
| **Promoción avanzada** | Compras productos de un grupo y obtienes otro producto con descuento. | Compra «Plato de acero» y «Premios Mini Hígado» al 50 %: $79.00 → $39.50 |

Cada tipo se puede aplicar de dos formas:
- **Aplicar automáticamente**: el sistema la pone sola cuando se cumplen las condiciones.
- **Manualmente**: el cajero la elige. En cotizaciones, desde **Agregar promoción**.

### Qué puedes hacer
- Ver todas las promociones con su estado (**Activa**, **Programada**, **Finalizada**), método, cupo restante y fecha de inicio.
- Buscar y filtrar por tipo, estado y método.
- Crear, editar, **Finalizar** (terminarla hoy) y **Eliminar**.
- Poner un **Cupo de unidades**. La pantalla muestra cuántas se han consumido y cuántas quedan.

### Cómo hacerlo

**Crear una promoción**
1. Menú **POS → Promociones** → **Nueva promoción** → elige el tipo.
2. Escribe el **Nombre de la promoción**.
3. En **Cómo se aplica**, elige **Aplicar automáticamente** o **Manualmente**.
4. Si quieres un límite, activa **Limitar la cantidad de unidades** y pon el número con **–** y **+**.
5. Llena el valor del descuento según el tipo:
   - Descuento en productos o en el pedido: **Tipo** (Porcentaje o Monto fijo) y **Valor**.
   - 2x1, 3x2: elige un atajo, o llena **Compra**, **Lleva** y el descuento.
   - Avanzada: **Si el cliente compra** (cantidad y productos) y **El cliente obtiene** (cantidad, descuento y productos).
6. En **Aplica a**, elige Categorías, Marcas, Productos o Variantes → **Agregar productos** → marca los que quieras → **Agregar seleccionados**.
7. Opcional:
   - **Vigencia** → **Limitar su uso a ciertas fechas**, con fecha de inicio y de fin.
   - **Condiciones adicionales** → limitar a clientes («Registrados» o «Específicos»), a listas de precio o a días de la semana.
8. Revisa el **Resumen** de la derecha y pulsa **Crear promoción**.

**Ver cómo se aplica en caja**
1. **Nueva venta** → asigna el cliente si la promoción es para ciertos clientes → agrega los productos.
2. Cada línea con promoción muestra el precio original tachado, una etiqueta con el nombre de la promoción y el ahorro.
3. Abajo, **Descuentos · N promociones** muestra el total descontado.
4. Si dejas de cumplir la condición (quitas el cliente, la compra baja del mínimo o la promoción terminó), el descuento desaparece en cuanto cambias el carrito.

**Editar, finalizar o eliminar**
- En la lista, menú **⋮** de la fila:
  - **Editar**: cambia lo necesario → **Guardar cambios**.
  - **Finalizar…**: deja de aplicar desde ese momento. No se puede deshacer.
  - **Eliminar…**: la borra de la lista.

### Quién puede hacerlo
- **Gerente**: ver, crear, editar, finalizar y eliminar.
- **Cajero**: solo ver la lista y el detalle. No tiene «Nueva promoción» ni el menú de acciones. Las promociones se le aplican solas en caja.

---

## 3. Pedidos por reposición

### Para qué sirve
Cuando un cliente quiere un producto agotado, el chatbot lo anota en una fila de espera. Al llegar mercancía, el sistema **aparta** las unidades por orden de llegada y el cliente tiene 24 horas para confirmar. Esta pantalla es la fila de espera de mostrador: quién espera, qué producto, en qué lugar va y qué pasó con cada pedido.

### Cómo se conecta con lo demás
- Los pedidos **los crea el chatbot** cuando el cliente lo pide por WhatsApp. El personal no los da de alta. En caja, un producto agotado solo muestra «Stock insuficiente».
- Con el **inventario**: al subir la existencia, el sistema aparta unidades para el primero de la fila. Esas unidades no se pueden vender en mostrador, y el producto muestra «Disponible N · Apartado M».
- Con las **ventas**: cuando el cliente confirma, el pedido queda **Confirmado** con enlace **Ver venta**.
- Con las **notificaciones**: el equipo recibe avisos de «Pedido apartado», «Pedido vencido» y «Avisar al cliente» (cuando el bot no pudo avisarle y hay que llamarle).

### Qué puedes hacer
- Ver los pedidos por pestaña, cada una con su conteo:
  - **En espera**: lugar en la fila; aviso «Se lo saltaron N veces» si otros pasaron antes porque la cantidad no alcanzaba.
  - **Apartados**: hasta cuándo dura el apartado.
  - **Confirmados**: con su venta.
  - **Vencidos**: cuándo venció.
  - **Cancelados**: quién canceló y el motivo.
- Buscar por cliente, teléfono o producto y filtrar por fecha de agendado.
- Abrir el detalle: producto, cantidad, precio (el menor entre el de cuando se agendó y el de cuando llegó), seguimiento con fechas, y datos del cliente con su teléfono completo para llamarle.
- **Cancelar pedido** si está en espera o apartado.

### Cómo hacerlo

**Revisar la fila**
1. Menú **POS → Pedidos por reposición**.
2. Elige la pestaña. Por ejemplo, **En espera**: «BO-000001 · Rosa Mendoza Ibarra · Alimento Gato Senior 7 kg · #1 en la fila · Se lo saltaron 1 vez · 10 × $489.00».
3. Toca el folio para ver el detalle.

**Cancelar un pedido**
1. En el detalle de un pedido en espera o apartado, pulsa **Cancelar pedido**.
2. Escribe un motivo, opcional. **El cliente puede ver este motivo**: el chatbot se lo comunica por WhatsApp, así que conviene un texto amable, por ejemplo «El proveedor descontinuó el producto».
3. Pulsa **Cancelar pedido**. Si estaba apartado, esas unidades pasan al siguiente de la fila.

### Quién puede hacerlo
- **Gerente**: ver y cancelar.
- **Cajero**: ver la lista y el detalle, sin el botón «Cancelar pedido».
