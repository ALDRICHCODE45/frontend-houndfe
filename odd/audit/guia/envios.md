# Guía de reunión · Envíos y pedidos

## Para qué sirve esta parte

Cuando el cliente no se lleva la mercancía en ese momento, la venta se convierte en un **pedido**. El sistema ayuda a decidir cómo se entrega, calcula cuánto se cobra de envío, compra la guía de la paquetería, organiza las rutas de los repartidores y deja todo registrado para darle seguimiento.

**Cómo se conecta con lo demás**
- Nace en el **Punto de venta** (la pantalla de venta): el pedido es una venta con forma de entrega.
- Usa los **Clientes**: la dirección de envío y el correo salen de su ficha.
- Usa los **Productos**: el peso y las medidas de cada producto deciden qué caja se usa y cuánto cobra la paquetería.
- El **cobro** pasa por la misma hoja de pagos de cualquier venta y, si queda saldo, aparece en «Cobranza».
- El **chatbot** usa las mismas zonas y la misma política de apoyo de envío. Cuando un cliente escribe desde un código postal desconocido, el chatbot pide confirmarlo en «Validaciones de zona».
- Las paqueterías conectadas son **Skydropx** y **Envíos Perros**. Hoy están en modo de pruebas: las guías no son reales.

---

## 1. Pasar una venta a pedido

**Qué se puede hacer**: convertir la venta que se está armando en un pedido, elegir la forma de entrega, ver el total con envío y cobrar todo o solo un anticipo.

**Cómo hacerlo**
1. En «Nueva venta», agrega los productos y asigna el cliente («Asignar cliente»). Si tiene varias direcciones, elige la de envío.
2. Pulsa el botón **«Pedido»**, arriba a la derecha junto a la lista de precios. En el celular está en el menú «⋯» → «Pasar a pedido…».
3. Se abre la pantalla «Pedido de *cliente*»: a la izquierda la entrega y a la derecha el «Resumen del pedido».
4. Elige la forma de entrega (ver la sección 2).
5. Revisa el resumen: productos, descuentos, envío, apoyo de envío, seguro y **Total del pedido**.
6. Pulsa **«Cobrar pedido · $…»**, elige el método de pago y confirma.
   - En **reparto propio** y **recoger en tienda** puede quedar saldo: el cliente lo paga al recibir.
   - En **paquetería** se puede dejar saldo, pero la guía solo se compra con el pedido **pagado completo**.
7. Al terminar aparece «Pedido creado» con el folio y el saldo pendiente, y el enlace «Ver pedido».

Para volver a la venta normal, usa «Volver a la venta». Los cambios se guardan solos («se guarda solo»).

**Quién puede hacerlo**: quien puede crear y editar ventas (cajero o vendedor). Las opciones de gerente («Ajustar cobro», «Cambiar paquete») solo aparecen a quien tiene el permiso de ajustar el cobro de envío.

---

## 2. Formas de entrega (reparto propio, paquetería, recoger en tienda)

### Paquetería (Skydropx y Envíos Perros)
1. En el pedido elige **«Paquetería»**.
2. El sistema arma el paquete solo (la caja más chica en la que cabe todo, con el peso total) y pide precios a las dos paqueterías al mismo tiempo. Puede tardar unos segundos.
3. Aparece la tabla **«Tarifa»** con todas las opciones: servicio, días de entrega y precio. La más barata viene marcada como **«Recomendada»** y ya elegida.
4. Para elegir otra, toca su renglón.
5. Si una paquetería no reconoce la colonia, el sistema propone las colonias correctas: elige una y se vuelve a cotizar (también se corrige en la ficha del cliente).
6. **«Cambiar paquete»** (solo gerente): escribe medidas y peso reales y un motivo, por ejemplo «medido en mostrador».
7. **«Volver a cotizar»** pide precios nuevos.

### Reparto propio (repartidores de la tienda)
1. Elige **«Reparto propio»**.
2. Solo se puede usar si el código postal del cliente está en una zona de **Envío gratis** o **Con cargo**. En las zonas «Solo paquetería», «Sin entrega» o sin zona, el sistema lo rechaza y pide paquetería o recoger en tienda.
3. El cargo es el de la zona (por ejemplo $45.00) o $0.00 en las zonas gratis.
4. Después se agrega el pedido a una **ruta de entrega** (sección 5).

> Hoy el reparto propio también pide que los productos tengan peso y medidas capturados. Si faltan, aparece «Faltan medidas o peso en productos».

### Recoger en tienda
1. Elige **«Recoger en tienda»**: muestra la dirección y el horario de la sucursal. No se pide dirección del cliente.
2. Opcional: **«Recoger antes de»** con una fecha. Si pasa, el pedido aparece en «Recoger vencidos», pero no se cancela solo.
3. Al cobrar se puede dejar anticipo. El inventario se descuenta en ese momento y el pedido queda apartado.
4. Cuando el cliente llega: en **Pedidos** → menú «⋮» del pedido → **«Entregar…»** → elige cómo paga el saldo → **«Cobrar $… y entregar»**.

---

## 3. Zonas y política de apoyo de envío

### Zonas de entrega
Cada código postal puede tener un tipo de zona:
- **Envío gratis**: reparto propio sin costo, con días de entrega (por ejemplo «Mismo día» o «1 día»).
- **Con cargo**: reparto propio con un cobro fijo (por ejemplo $45.00).
- **Solo paquetería**: no llegan los repartidores de la tienda.
- **Sin entrega**: no se entrega con reparto propio.

**Cómo hacerlo**: Sistema → **Envíos** → pestaña **«Zonas»** → **«Nueva zona»** → código postal, tipo, cargo y días → «Crear zona». Para cambiar una zona existente usa el menú «⋮» → **«Editar»**. Para dejar de usarla, **«Desactivar…»**.

> Para cambiar una zona existente usa siempre «Editar». Si se da de alta otra vez con «Nueva zona», la reemplaza.

### Validaciones de zona (vienen del chatbot)
Cuando un cliente del chatbot da un código postal sin zona, aparece en Sistema → **«Validaciones de zona»**, con el plazo y cuántos clientes esperan. Al abrirla se elige «Envío gratis», «Con cargo», «Solo paquetería» o «No entregar» y se pulsa «Guardar decisión». Esa decisión le contesta al cliente por WhatsApp.

### Política de apoyo de envío («lo que la tienda paga del envío»)
**Qué es**: reglas que deciden cuánto del envío paga la tienda. El cliente paga el resto. Hoy hay dos reglas:
- **$120 por cada pieza** con precio final mayor a $500.
- **Envío gratis** si el pedido llega a **$1,500**.

Si aplican varias reglas, se da la más alta; nunca se suman. El apoyo nunca pasa del costo del envío. Se puede limitar con un **tope por pedido** y elegir si aplica a paquetería, al recargo del reparto propio o a los dos.

**Dónde se ve en el pedido**: en el resumen aparecen «Apoyo de envío» y «Cobro de envío al cliente». Si existe la regla de envío gratis, también el aviso «Te faltan $X para envío gratis». **«Por qué este cobro»** explica qué regla se aplicó.

**Cómo configurarla**: Sistema → Envíos → **«Apoyo de envío»** → «Configuración».
1. «Agregar regla» (por pieza, envío gratis desde un monto, porcentaje del costo o monto fijo por pedido).
2. A la derecha, **«Prueba con un pedido»**: escribe precios y piezas y verás cuánto apoyo daría.
3. Pulsa «Publicar versión N…» y confirma. Los pedidos ya cotizados no cambian; solo los nuevos usan la versión nueva.
4. «Historial de versiones» muestra quién publicó y qué cambió.
5. La sub-pestaña **«Reporte»** muestra el apoyo dado por día, canal o regla.

### Ajustar el cobro de un pedido (gerente)
1. En el resumen del pedido, toca **«Cobro de envío al cliente»** (el lápiz).
2. Elige **«Envío gratis»**, **«Apoyo en porcentaje»**, **«Apoyo en monto»**, **«Cobrar un monto fijo»** o **«Volver al predeterminado»**.
3. Revisa la vista previa (antes → después) y elige el motivo («Cliente frecuente», «Compensación por retraso», «Error en la cotización» u «Otro»).
4. «Guardar ajuste». Queda el nombre de quien lo ajustó y la hora.

**Quién puede hacerlo**: configurar la política requiere el permiso de «apoyo de envío». Ajustar el cobro de un pedido requiere el permiso de «ajustar cobro de envío» (normalmente un gerente).

---

## 4. Guías, recolecciones y seguro

### Seguro (opcional, Envíos Perros)
En el resumen del pedido → **«Seguro del envío»** → activa «Asegurar el envío». Se usa el valor de la mercancía y se puede cambiar. Con «Cobrar seguro al cliente» se decide quién lo paga; si se apaga, lo absorbe la tienda.
> Para comprar una guía con seguro hace falta el RFC de la tienda (Envíos → Origen) o el del cliente (su ficha).

### Comprar la guía
1. El pedido debe estar **pagado completo**.
2. Abre el pedido (en **Pedidos**, toca el renglón) → **«Generar guía»**.
3. Elige el formato: **Térmica 4 × 6** (impresora de etiquetas) o **Carta**.
4. **Carta Porte (SAT)**: busca la clave de producto (por ejemplo escribe «perro» → «10121800 · Alimento para perros y gatos»), la clave de unidad («H87 · Pieza») y, en Skydropx, el tipo de empaque («4G · Caja de cartón»).
5. Si hay seguro: en «Tipo de mercancía» escribe «animales» → «Forrajes y/o alimento para animales» y elige quién es el beneficiario.
6. **«Comprar guía»**. Si la tarifa subió, el sistema avisa antes de comprar. Al terminar: «Guía generada» con el número de rastreo y «Descargar guía».

### Después de comprar
- **«Descargar guía»** y **«Reimprimir»** (en otro formato).
- **«Póliza del seguro»** (si se aseguró).
- **«Actualizar rastreo»**: consulta a la paquetería (una vez por minuto); el rastreo también se consulta solo cada 2 horas. Debajo se ve la línea de tiempo («Guía generada», «En tránsito», «Entregado»).
- **«Pedir recolección»**: elige el día y la ventana de horario; la paquetería confirma.
- **«Cancelar guía»**: escribe un motivo. El dinero regresa al **saldo de la paquetería**, no al cliente, y el pedido vuelve a «Sin guía».
- **«Cambiar tarifa»**: si el pedido aún no tiene guía, permite elegir otra paquetería sin cambiar lo que pagó el cliente (la diferencia la absorbe la tienda).

### Pantalla «Pedidos»
POS → **Pedidos**: lista de todas las ventas que se entregan después. Tiene pestañas **Todos, Sin guía, En camino, Por conciliar, Recoger vencidos, Por cobrar**, búsqueda por cliente o folio, filtros, orden y vista guardada. El menú «⋮» de cada renglón ofrece las acciones que tocan («Reimprimir guía», «Actualizar rastreo», «Entregar…», «Cobrar saldo»). «Por conciliar» es para las guías cuyo resultado no se pudo confirmar.

**Quién puede hacerlo**: comprar, cancelar guías y pedir recolección requiere el permiso de «guías de envío». Un cajero sin ese permiso ve los pedidos, pero no los botones de guía.

---

## 5. Rutas de entrega y repartidores

**Para qué sirve**: agrupar los pedidos de reparto propio en una ruta, asignarla a un repartidor y seguir su avance.

### Crear una ruta (encargado)
1. POS → **Rutas de entrega** → **«Nueva ruta»**.
2. Busca y marca las ventas (por cliente, folio o dirección). Las que ya están en otra ruta aparecen como «Ya pertenece a otra ruta activa» o «Reservada en un borrador de ruta».
3. Elige el **Repartidor** y escribe notas opcionales («Llevar cambio»).
4. **«Crear ruta»**: queda en **Borrador**.
5. Desde el detalle de la ruta se puede **«Agregar parada»**, **reordenar** con las flechas («Guardar orden») o mover una parada a otro borrador.
6. **«Iniciar ruta»** → «Sí, iniciar»: pasa a **Activa** y ya no se puede cambiar la lista de paradas.
7. El detalle muestra entregadas, pendientes, tiempo en ruta, la barra de avance y la actividad. Una ruta se puede cancelar desde «⋮» → «Cancelar ruta…».

La lista de rutas tiene filtro por estado (Borrador, Activa, Completada, Cancelada), búsqueda y vista de tarjetas.

### Vista del repartidor (en su celular)
1. El repartidor entra con su usuario y ve **«Mis rutas activas»**: cuántas paradas faltan, la parada actual y «Continuar ruta».
2. En la ruta ve **«Tus paradas»** en orden. En «Ver detalles» puede abrir la dirección con «Ver en mapa», «Copiar dirección» o escribir por «Correo».
3. Al entregar: **«Marcar entregada»** → **«Confirmar entrega»**. Cuando entrega la última, la ruta pasa a **Completada**.

> El saldo por cobrar no aparece en la vista del repartidor. Hoy el saldo se cobra desde Pedidos → «Cobrar saldo».

**Quién puede hacerlo**: crear y editar rutas requiere los permisos de «rutas de entrega» (encargado). El repartidor solo necesita ver y actualizar rutas y no tiene acceso a ventas, pedidos ni configuración.

---

## 6. Configuración de envíos

Todo está en Sistema → **Envíos**:

| Pestaña | Para qué sirve | Cómo se usa |
|---|---|---|
| **Zonas** | Qué códigos postales atiende el reparto propio y con qué cobro | «Nueva zona», o «⋮» → «Editar» / «Desactivar…» |
| **Cajas** | Las cajas con las que se arman los paquetes (medidas interiores, peso y carga máxima) | «Crear caja»; «⋮» → «Retirar» (se puede reactivar) o «Eliminar…» (para siempre) |
| **Origen** | Desde dónde salen los paquetes: dirección, teléfono de contacto (la paquetería llama ahí), correo (va en las guías si el cliente no tiene), RFC y claves de Carta Porte por defecto | Llenar y «Guardar». Al escribir el código postal propone las colonias |
| **Horario** | Horario de la sucursal (se muestra al recoger en tienda) | Abrir o cerrar cada día, «Agregar horario» para turnos partidos, «Guardar». Avisa si dos horarios se enciman |
| **Proveedores** | Estado de Skydropx y Envíos Perros: conectado, ambiente (pruebas o producción), saldo y funciones | «Revisar conexión». Las credenciales se cambian en el servidor, no aquí |
| **Apoyo de envío** | La política de apoyo y su reporte | Ver sección 3 |

El **peso y las medidas de cada producto** se capturan en la ficha del producto, sección «Presentaciones» → empaque (también por variante).

**Quién puede hacerlo**: ver y editar la configuración de envíos requiere los permisos de «configuración de envíos». Las zonas usan su propio permiso y la política de apoyo el suyo. Cada pestaña aparece solo a quien tiene el permiso correspondiente.
