
---

## 11. Compras a proveedores

### Para qué sirve

Lleva la lista de **proveedores** de la tienda y sus **órdenes de compra**: qué productos se le piden a cada proveedor, cuántos y a qué costo. Una orden se puede guardar a medias y terminarla después. Cuando está lista se **confirma** y queda fija.

### Cómo se conecta

- **Productos:** los renglones de una orden se eligen del mismo catálogo del punto de venta.
- **Inventario:** una orden confirmada es una orden «pedida». Cuando llega la mercancía, se suma en la ficha del producto, pestaña «Inventario» → «Ajustar».
- **Pedidos por reposición:** al subir las existencias, el sistema aparta solo las piezas para los clientes que esperaban ese producto.
- **Roles:** cada acción de compras tiene su propio permiso (ver, crear, editar, eliminar, confirmar, cancelar).

### Qué se puede hacer

- Dar de alta proveedores con sus condiciones (por ejemplo «Pago a 30 días. Pedido mínimo de $5,000.»).
- Archivar proveedores que ya no se usan y reactivarlos.
- Armar órdenes de compra en borrador y retomarlas después.
- Confirmar órdenes (quedan fijas) y cancelarlas.
- Ver el total de las órdenes con y sin impuestos.
- Ver quién confirmó o canceló cada orden y cuándo.

### Estados de una orden

- **Borrador:** se está armando. Se puede guardar incompleta. El sistema avisa lo que falta.
- **Confirmada:** proveedor, productos y costos quedan fijos.
- **Cancelada:** queda en la lista solo para consulta.

### Cómo hacerlo

**Dar de alta un proveedor**
1. En el menú, abra «Compras» → «Proveedores».
2. Pulse «Crear proveedor».
3. Escriba el «Nombre del proveedor» y, si quiere, las «Condiciones acordadas».
4. Pulse «Crear proveedor». Aparece «Proveedor guardado correctamente.».

**Buscar y editar un proveedor**
1. Escriba en «Buscar proveedor...».
2. Con el filtro «Estado», elija «Activos», «Archivados» o «Todos».
3. Toque el nombre del proveedor, cambie los datos y pulse «Guardar cambios».

**Archivar o reactivar un proveedor**
1. Tres puntos de la fila → «Archivar» → «Archivar». Ya no aparece en órdenes nuevas, pero se conservan sus datos y órdenes.
2. Para recuperarlo: filtro «Estado» → «Archivados», tres puntos → «Reactivar».
3. Un proveedor que nunca tuvo órdenes también se puede eliminar: tres puntos → «Eliminar» → «Sí, eliminar».

**Crear una orden de compra**
1. Abra «Compras» → «Órdenes de compra» y pulse «Nueva orden».
2. En «Proveedor», elija uno.
3. Si quiere, escriba «Detalle de ubicación» (por ejemplo «Bodega trasera») y una «Nota».
4. Pulse «Agregar renglón» y busque el producto por nombre.
5. Escriba «Cantidad» y «Costo unitario (MXN)». En «Impuestos», elija «Incluye impuestos» o «No incluye impuestos». Pulse «Listo».
6. Repita para cada producto.
7. Pulse «Guardar borrador». Verá los subtotales y el estado «Lista para confirmar», o la lista de lo que falta.

**Retomar un borrador**
1. En la lista, toque el nombre del proveedor de la orden, o tres puntos → «Continuar».
2. Para cambiar un renglón, use sus tres puntos: «Editar renglón», «Cambiar producto» o «Quitar renglón».
3. Pulse «Guardar borrador».
4. Para tirar un borrador que ya no sirve: tres puntos de arriba → «Descartar borrador» → «Sí, descartar».

**Confirmar una orden**
1. Abra la orden. Debe decir «Lista para confirmar».
2. Pulse «Confirmar orden», arriba a la derecha.
3. Revise el resumen y pulse «Sí, confirmar».
4. La orden queda «Confirmada». En «Registro» se ve quién la confirmó y cuándo.

**Cancelar una orden**
1. Abra la orden → tres puntos de arriba → «Cancelar orden…».
2. Revise el resumen y pulse «Sí, cancelar orden».
3. La orden queda «Cancelada» en la lista, para consulta. No se puede deshacer.

**Cuando llega la mercancía**
1. Abra «POS» → «Productos» y el producto que llegó.
2. Entre a la pestaña «Inventario» y pulse «Ajustar».
3. Elija «Sumar», escriba la cantidad recibida y el motivo, y pulse «Aplicar ajuste».

### Quién puede hacerlo

- Cada acción tiene su permiso: ver, crear, editar, eliminar, confirmar y cancelar.
- Alguien puede preparar el borrador sin poder confirmarlo. En ese caso no ve el botón «Confirmar orden».
- Quien solo puede ver, abre los proveedores y las órdenes sin botones de cambio.
- El gerente («Manager») tiene compras en su rol.
