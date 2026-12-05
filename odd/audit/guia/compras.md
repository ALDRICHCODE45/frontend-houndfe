# Guía · Compras

Compras es donde la tienda lleva la relación con sus **proveedores** y arma sus **órdenes de compra**: qué productos se le van a pedir a cada proveedor, cuántos y a qué costo. Una orden se puede guardar a medias y terminarla después, y cuando está lista se **confirma**: desde ese momento queda fija y nadie la puede cambiar.

Está en el menú **Compras → Proveedores** y **Compras → Órdenes de compra**.

**Cómo se conecta con el resto**
- **Productos**: los renglones de una orden se eligen del mismo catálogo de productos del punto de venta, buscándolos por nombre.
- **Usuarios y roles (Admin)**: cada acción de Compras tiene su propio permiso. El dueño decide en cada rol quién puede ver, crear, editar, eliminar, confirmar o cancelar.
- **Inventario y pedidos por reposición**: hoy **no hay conexión automática**. Ver «Cómo se conecta con el inventario» al final.

## Proveedores

Es la lista de empresas a las que la tienda les compra. De cada proveedor se guarda su **nombre** y las **condiciones acordadas** (por ejemplo, «Pago a 30 días. Entrega en 3 días hábiles. Pedido mínimo de $5,000.»). Cada proveedor está **Activo** o **Archivado**.

- **Activo**: aparece para elegirlo en las órdenes nuevas.
- **Archivado**: se conservan sus datos y sus órdenes, pero no se puede elegir en órdenes nuevas, y sus borradores no se pueden confirmar hasta que alguien lo reactive.
- **Eliminar**: solo se puede si el proveedor nunca tuvo órdenes. Si las tuvo, el sistema pide archivarlo.

### Cómo hacerlo

**Ver y buscar proveedores**
1. Ir a **Compras → Proveedores**.
2. Escribir en **«Buscar proveedor...»** (busca por nombre).
3. Con el filtro **«Estado»** se elige ver **Activos** (lo normal), **Archivados** o **Todos**.

**Dar de alta un proveedor**
1. Pulsar **«Crear proveedor»**.
2. Escribir el **«Nombre del proveedor»** (obligatorio, hasta 200 letras) y, si se quiere, las **«Condiciones acordadas»**.
3. Pulsar **«Crear proveedor»**. Arriba aparece «Proveedor guardado correctamente.».

**Cambiar sus datos**
1. Pulsar el nombre del proveedor en la lista, o los tres puntos de su fila → **«Editar»**.
2. Cambiar nombre o condiciones y pulsar **«Guardar cambios»**.
3. Las órdenes ya confirmadas conservan el nombre que tenía el proveedor al confirmarlas.

**Archivar o reactivar**
1. Tres puntos de la fila → **«Archivar»** → en el aviso, **«Archivar»**.
2. Para recuperarlo: filtro **«Estado» → «Archivados»**, tres puntos → **«Reactivar»** → **«Reactivar»**.

**Eliminar**
1. Tres puntos de la fila → **«Eliminar»** → **«Sí, eliminar»**.
2. Si el proveedor tiene órdenes, aparece «Este proveedor tiene órdenes de compra y no se puede eliminar. Puedes archivarlo.».

**Quién puede hacerlo**: ver la lista requiere el permiso de ver proveedores. Crear, editar (que incluye archivar y reactivar) y eliminar tienen cada uno su propio permiso. Quien solo puede verlos los abre en modo lectura, sin botones.

## Órdenes de compra

Una orden de compra dice **a qué proveedor** se le pide, **qué productos**, **cuántos** y **a qué costo**, más una nota y un detalle de dónde se entrega dentro de la sucursal. Cada orden tiene uno de estos estados:

- **Borrador**: se está armando. Se puede guardar incompleta (sin proveedor, sin costo o con un renglón sin producto) y retomarla después. El sistema avisa lo que falta («Selecciona un proveedor.», «Falta el costo», «Falta el producto o la variante»).
- **Confirmada**: proveedor, productos y costos quedan fijos. Ya no se edita.
- **Cancelada**: definitiva. Queda en la lista para consulta.

La lista muestra todas las órdenes juntas, cada una con su estado, la cantidad de renglones, el total y la fecha de la última actualización. Abajo hay una suma de lo que está en la página, separada en «sin imp.» y «con imp.».

### Borrador: crear y retomar una orden

**Crear una orden**
1. Ir a **Compras → Órdenes de compra** y pulsar **«Nueva orden»**.
2. En **«Proveedor»** elegir uno (solo aparecen los activos).
3. Opcional: **«Detalle de ubicación»** (por ejemplo, «Bodega trasera») y **«Nota»** (por ejemplo, «Reposición mensual de croquetas»).
4. Pulsar **«Agregar renglón»** y buscar el producto por nombre. También existe **«Agregar sin producto»** para apartar el renglón y elegir el producto después.
5. En el renglón, escribir **«Cantidad»**, **«Costo unitario (MXN)»** (con punto para los decimales, sin comas) y elegir en **«Impuestos»** si el costo **«Incluye impuestos»** o **«No incluye impuestos»**. Pulsar **«Listo»**.
6. Repetir para cada producto y pulsar **«Guardar borrador»**. Aparecen los subtotales de cada renglón y el estado «Lista para confirmar», o la lista de lo que falta.

**Retomar un borrador**
1. En la lista, pulsar el nombre del proveedor de la orden, o los tres puntos → **«Continuar»**.
2. Para cambiar un renglón: pulsar el nombre del producto, o los tres puntos del renglón → **«Editar renglón»**, **«Cambiar producto»** o **«Quitar renglón»**.
3. Pulsar **«Guardar borrador»**. Si se intenta cerrar con cambios sin guardar, el sistema pregunta «¿Salir sin guardar?».
4. Si otra persona guardó la misma orden mientras tanto, aparece «La orden cambió en otra sesión…». Lo escrito no se pierde, y se puede cargar la versión más reciente con **«Descartar cambios locales y cargar versión actual»**.

**Tirar un borrador que ya no sirve**
1. Abrir el borrador → tres puntos de arriba → **«Descartar borrador»** → **«Sí, descartar»**. Se elimina del todo.

**Quién puede hacerlo**: ver órdenes, crear, editar y descartar son permisos separados. Para crear o editar también hay que poder ver productos y proveedores.

### Confirmar una orden

Confirmar significa «esta orden ya es definitiva». Antes de confirmar hay que guardar todos los cambios y el proveedor tiene que estar activo.

1. Abrir la orden (debe decir **«Lista para confirmar»**).
2. Pulsar **«Confirmar orden»**, arriba a la derecha. También se puede desde la lista: tres puntos → **«Confirmar…»**.
3. Revisar el resumen (proveedor, ubicación y productos con sus cantidades) y pulsar **«Sí, confirmar»**.
4. La orden queda **Confirmada** y en «Registro» se ve quién la confirmó y cuándo.

**Quién puede hacerlo**: solo quien tiene el permiso de confirmar órdenes. Una persona sin ese permiso puede preparar el borrador, pero no ve el botón.

### Cancelar una orden

Se puede cancelar un borrador o una orden ya confirmada. No se pide motivo. Queda registrado quién la canceló y cuándo, y **no se puede deshacer**.

1. Abrir la orden → tres puntos de arriba → **«Cancelar orden…»**. También desde la lista: tres puntos → **«Cancelar…»**.
2. Revisar el resumen y pulsar **«Sí, cancelar orden»**.

**Diferencia con «Descartar borrador»**: cancelar deja la orden en la lista como «Cancelada», para consulta. Descartar la borra para siempre.

**Quién puede hacerlo**: solo quien tiene el permiso de cancelar órdenes.

## Cómo se conecta con el inventario

- **Hoy, confirmar una orden no cambia las existencias ni el costo de los productos.** El aviso de confirmación lo dice: «No se modifican existencias, pagos ni deuda». Confirmada quiere decir «pedida», no «recibida».
- **Todavía no existe el paso de «recibir mercancía»** contra una orden (por ejemplo, «pedí 10, llegaron 6»). Mientras tanto, cuando llega el pedido se suman las existencias a mano en la ficha de cada producto: **POS → Productos → (producto) → pestaña «Inventario» → «Ajustar»**.
- **Pedidos por reposición** (los clientes que esperan un producto agotado, en **POS → Pedidos por reposición**): tampoco hay conexión con las órdenes de compra. Confirmar una orden de un producto que tiene clientes esperando no cambia su lugar en la fila. Los pedidos por reposición reaccionan a las existencias del producto, no a las órdenes de compra.
- **Pagos y deudas con proveedores**: Compras no registra pagos ni deudas.
