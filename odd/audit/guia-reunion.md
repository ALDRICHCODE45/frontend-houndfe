# Guía de reunión · El ecosistema HoundFe

## Cómo usar esta guía

Esta guía explica qué hace HoundFe y cómo mostrarlo en vivo. Está escrita para personas que no son técnicas.

- Cada apartado tiene la misma forma: **Para qué sirve**, **Cómo se conecta**, **Qué se puede hacer**, **Cómo hacerlo** y **Quién puede hacerlo**.
- Los pasos de **Cómo hacerlo** están numerados. Se pueden seguir tal cual frente al cliente.
- Los nombres de pantallas y botones van entre «comillas», igual que aparecen en pantalla.
- Algunas palabras de pantalla vienen del inglés. En el menú, «POS» quiere decir punto de venta. «SKU» es el código interno de un producto y «Stock» son las existencias.
- Si tiene poco tiempo, empiece por «Un día en la tienda». Cuenta la historia completa en pocos minutos y le dice a qué apartado ir para cada parte.
- Al final hay preguntas frecuentes y un glosario.

---

## Qué es HoundFe

HoundFe es un sistema para manejar una tienda (por ejemplo, una tienda de mascotas) de punta a punta. Tiene **tres partes** que trabajan juntas:

1. **El sistema de la tienda.** Es donde trabaja el equipo. Tiene dos caras:
   - **Punto de venta**: vender en mostrador, cobrar, apartar, hacer cotizaciones, manejar la caja y los pedidos con envío.
   - **Administración**: productos e inventario, clientes, compras a proveedores, colaboradores, tablero de ventas, usuarios y configuración.
2. **La tienda en línea.** Es el catálogo que ven los clientes desde su celular o computadora. Muestra los productos, precios y existencias que se cargan en el sistema de la tienda.
3. **El chatbot de WhatsApp.** Atiende a los clientes por WhatsApp. Responde preguntas, muestra productos y, cuando hace falta una persona, crea una **solicitud** para el equipo.

### Cómo se conectan

```
            ┌──────────────────────────────────┐
            │       SISTEMA DE LA TIENDA       │
            │ Punto de venta + Administración  │
            │ (productos, precios, clientes,   │
            │  ventas, caja, pedidos, envíos)  │
            └──────┬────────────────────▲──────┘
   productos,      │                    │   solicitudes,
   precios y       │                    │   apartados y
   existencias     ▼                    │   conversaciones
  ┌──────────────────────┐   ┌──────────┴───────────┐
  │   TIENDA EN LÍNEA    │   │ CHATBOT DE WHATSAPP  │
  │ (catálogo para los   │──►│ (atiende clientes y  │
  │  clientes)           │   │  comparte productos) │
  └──────────────────────┘   └──────────────────────┘
        «Pedir por WhatsApp» lleva al cliente
        de la tienda en línea al chatbot.
```

En palabras simples:

- **Todo nace en el sistema de la tienda.** Un producto se da de alta una sola vez. Su precio y existencias se usan en el punto de venta, en la tienda en línea y en el chatbot.
- **Lo que se vende baja el inventario** en todos lados al mismo tiempo.
- **El chatbot trabaja para el equipo.** Lo que no puede resolver solo llega al sistema como una solicitud. Una persona la atiende desde la pantalla de solicitudes.
- **Los clientes son los mismos** en las tres partes: una compra en mostrador y una plática por WhatsApp quedan en la misma ficha del cliente.

### Sucursales

Una **sucursal** es cada tienda física del negocio. Cada sucursal tiene su propio inventario, su caja, sus ventas, sus colaboradores y su configuración. Al entrar, cada persona trabaja en una sucursal. Si trabaja en varias, la elige al entrar y puede cambiar de sucursal sin salir del sistema. Así, el encargado de una tienda solo ve lo de su tienda, y el dueño puede ver todas.

### Usuarios, roles y permisos

Cada persona entra con **su propio usuario** (correo y contraseña). Lo que puede ver y hacer depende de su **rol**. Un rol es un paquete de **permisos** con un nombre, por ejemplo «Cajero», «Gerente» o «Repartidor». Un permiso es una acción concreta, como «Registrar ventas» o «Abrir turno de caja». El sistema solo le muestra a cada persona las pantallas y botones que su rol permite. Así, un repartidor solo ve sus rutas y un cajero solo ve lo que necesita para vender.


---

## 1. Un día en la tienda (la historia completa)

Esta historia recorre todo el sistema en pocos minutos. Sirve para abrir la reunión. Cada paso dice a qué apartado ir para ver el detalle.

**8:50 · La cajera abre su turno.**
Laura entra con su usuario. Como su rol es de cajera, el sistema la lleva directo a sus pantallas. En «POS» → «Caja» elige «Caja Principal», cuenta su fondo de $500 y pulsa «Abrir caja con $500.00». → *Apartados 2 y 7.*

**9:15 · Primera venta en mostrador.**
Llega un cliente por croquetas y un juguete. Laura abre «Nueva venta», busca los productos y los agrega. Hay una promoción 2x1 en juguetes y el sistema la aplica sola. El cliente paga una parte con tarjeta y otra en efectivo. Laura pulsa «Confirmar cobro» y entrega el cambio. Las existencias bajan solas, también en la tienda en línea. → *Apartados 4, 6 y 8.*

**10:30 · Un cliente frecuente compra a crédito.**
Don Ramón tiene ficha con su perro «Firulais». Paga la mitad hoy y deja la otra mitad a deuda con fecha de vencimiento. Después, en su ficha, se ve cuánto debe y se puede descargar su estado de cuenta. → *Apartado 9.*

**11:00 · Una clienta escribe por WhatsApp.**
Desde la tienda en línea, una clienta ve un alimento y pulsa «Pedir por WhatsApp». El chatbot le contesta, le confirma precio y existencias, y le **aparta** el producto para pagar en tienda. En «Ventas» aparece con la leyenda «Apartado · pagar en tienda». → *Apartados 15 y 16.*

**12:00 · El apartado se vuelve pedido con envío.**
La clienta prefiere que se lo lleven a su casa. El gerente arma una venta con sus productos y su dirección, pulsa «Pedido» y elige «Reparto propio». Su código postal está en una zona con cargo de $45, y el sistema calcula el total con envío. Se cobra y aparece «Pedido creado». → *Apartado 10.*

**13:00 · Se arma la ruta del repartidor.**
El gerente abre «Rutas de entrega» → «Nueva ruta», marca los pedidos del día, elige a Pedro como repartidor y pulsa «Iniciar ruta». → *Apartado 10.*

**14:30 · El repartidor entrega.**
Pedro abre el sistema en su celular. Solo ve «Mis rutas activas». Abre la dirección en el mapa, entrega y pulsa «Marcar entregada». Con la última parada, la ruta queda «Completada». → *Apartados 3 y 10.*

**Durante el día · Llegan solicitudes del chatbot.**
Un cliente pide un producto agotado y otro manda su comprobante de transferencia. La campana avisa. El equipo los atiende desde «Chatbot» → «Solicitudes». Si alguien escribe fuera de horario, el chatbot le dice a qué hora vuelve a atender el equipo. → *Apartado 15.*

**19:00 · Cierre de caja.**
Laura cuenta a ciegas lo que hay en su cajón, declara el conteo y entrega el efectivo al gerente. El gerente lo recibe, verifica el conteo y cierra la caja. Sale el «Corte de caja» con folio y PDF. → *Apartado 7.*

**19:30 · El dueño revisa el día.**
Desde su casa, el dueño abre «Resumen» y elige «Hoy». Ve ventas netas, lo cobrado, la deuda pendiente y el ticket promedio. Cambia de sucursal para comparar. → *Apartado 13.*

---

## 2. Entrar al sistema, sucursales y herramientas de todos los días

### Para qué sirve

Es la puerta de entrada. Identifica a la persona y define en qué sucursal va a trabajar. Desde aquí uno se mueve por todo el sistema con el menú, el buscador y los avisos.

### Cómo se conecta

- Lo que cada persona ve en el menú depende de su **rol** y de las **sucursales** donde tiene acceso.
- Todo lo que se ve después (ventas, inventario, caja, colaboradores) es de la sucursal elegida.
- La **campana** avisa de solicitudes que llegan por el chatbot y de pedidos por reposición.
- El **PIN de autorización** que cada persona crea en «Mi perfil» se usa en el punto de venta para aprobar precios o descuentos especiales.

### Qué se puede hacer

- Entrar con correo y contraseña.
- Elegir sucursal y cambiar de sucursal sin salir.
- Volver solo a la última pantalla que se usó.
- Crear un PIN personal de autorización.
- Encender o apagar avisos por correo y sonido de avisos.
- Buscar cualquier cosa (productos, clientes, ventas, pantallas) desde un solo buscador.
- Ver avisos en la campana.
- Cambiar entre tema claro y oscuro.

### Cómo hacerlo

**Entrar**
1. Abra el sistema.
2. Escriba «Correo electrónico» y «Contraseña». Con el ojo puede ver lo que escribió.
3. Pulse «Ingresar».
4. Si aparece «Selecciona tu sucursal», toque la sucursal y pulse «Continuar». Si son muchas, escriba parte del nombre en «Buscar sucursal…».

**Cambiar de sucursal**
1. Arriba a la izquierda, toque el recuadro con el nombre de la sucursal.
2. Elija otra en «Cambiar sucursal». La pantalla se actualiza con los datos de esa sucursal.

**Salir**
1. Abajo a la izquierda, toque su nombre.
2. Elija «Cerrar sesión».

**Crear el PIN de autorización**
1. Abajo a la izquierda, toque su nombre y elija «Mi perfil».
2. Pulse «Crear PIN» (o «Cambiar PIN»).
3. Escriba «Tu contraseña de acceso», el «PIN» (de 4 a 6 números) y «Repite el PIN».
4. Pulse «Guardar PIN». El PIN vale en todas sus sucursales y nadie más lo ve.

**Avisos por correo y sonido**
1. En «Mi perfil», toque el interruptor de «Avisos por correo» o de «Sonido de avisos».
2. Se guarda al instante.

**Usar el buscador**
1. Pulse «Ctrl + K» o toque «Buscar…» en el menú de la izquierda.
2. Escriba lo que busca: un producto, un cliente (también por el nombre de su mascota), una venta por su folio, una pantalla.
3. Filtre con las pestañas «Todo», «Productos», «Clientes», «Ventas», «Pedidos», «Cotizaciones», «Páginas» o «Acciones».
4. Muévase con las flechas y pulse «Enter» para abrir.
5. Pruebe las acciones rápidas: «Nueva venta», «Nueva cotización», «Abrir caja», «Crear producto», «Nuevo cliente», «Cambiar tema».

**Ver avisos**
1. Toque la **campana** arriba a la derecha.
2. Elija «Todas» o «Sin leer».
3. Toque un aviso para ir directo a lo que se refiere.
4. Pulse «Marcar todas como leídas» cuando termine.

**Qué ve si algo no está permitido**
- Si la persona abre una pantalla que su rol no permite, ve «Tu rol no tiene acceso a esta página», con «Volver» e «Ir al inicio». No se muestra ningún dato.
- Si la contraseña o el correo están mal, el sistema dice «No se pudo iniciar sesión. Verifica credenciales.». Por seguridad no dice cuál de los dos falló.

### Quién puede hacerlo

- Cualquier persona con usuario puede entrar, usar el buscador, ver sus avisos y configurar su perfil.
- Cada persona ve solo las sucursales que un administrador le asignó.
- El buscador y la campana solo muestran lo que el rol de esa persona permite.

---

## 3. Usuarios, roles y permisos

### Para qué sirve

Decide quién entra al sistema y qué puede hacer cada persona. Cada quien tiene su propio usuario. Su rol define qué pantallas y qué botones ve.

### Cómo se conecta

- **El menú de la izquierda** muestra solo las pantallas permitidas. Si alguien no tiene permiso para la caja, no ve «Caja».
- **El buscador** también muestra solo lo permitido.
- **Los botones** siguen la misma regla. Si alguien puede ver productos pero no crearlos, no le aparece «Nuevo producto».
- **La pantalla de inicio** de cada persona es la primera que tiene permitida. El administrador entra a «Resumen», un cajero a «Ventas» y un repartidor a «Mis rutas activas».
- **Los roles se dan por sucursal.** Una persona puede ser cajera en una sucursal y gerente en otra.
- Lo que manda son los **permisos** del rol, no su nombre.

### Roles que ya vienen en el sistema

| Rol (como aparece en pantalla) | Para quién | Qué puede hacer |
|---|---|---|
| «Cashier» (Cajero) | Personal de caja | Registrar y cobrar ventas, abrir su turno de caja, entradas y salidas de efectivo, conteo, entregar efectivo y liquidar reembolsos. Consulta productos, clientes, promociones y pedidos, y atiende solicitudes del chatbot. |
| «Manager» (Gerente) | Encargado de sucursal | Casi todo en su sucursal: productos, ventas, clientes, promociones, cotizaciones, compras, colaboradores, cortes y verificación de caja, rutas de entrega, envíos y ajustes. |
| «repartidor» | Choferes | Ver sus rutas asignadas y registrar entregas. |
| «Vendedor» | Mostrador | Consultar productos, clientes, ventas y pedidos. |
| «Super Admin» | Dueño | Todo, en todas las sucursales. |

Además, se pueden crear roles nuevos con la combinación exacta de permisos que el negocio necesite.

### Qué se puede hacer

- Ver todos los roles, cuántos permisos tiene cada uno y cuántas personas lo usan.
- Crear un rol nuevo y elegir sus permisos.
- Cambiar los permisos, el nombre o la descripción de un rol.
- Eliminar un rol.
- Crear usuarios y darles un rol.
- Darle a una persona más de un rol.
- Cambiar el nombre o correo de un usuario, o eliminarlo.

### Cómo hacerlo

**Ver los roles y sus permisos**
1. En el menú, abra «Admin» y entre a «Roles».
2. Verá cada rol con sus columnas «Rol», «Tipo», «Permisos», «Usuarios» y «Creación».
3. Pulse los tres puntos «⋮» al final de la fila de un rol y elija «Permisos».
4. En «Asignar permisos», pulse «Expandir todo». Los permisos marcados con ✓ son los que tiene el rol.
5. Puede buscar un permiso en «Buscar permisos…».
6. Pulse «Cancelar» para salir sin cambiar nada.

**Crear un rol nuevo**
1. En «Admin» → «Roles», pulse «Crear rol».
2. Escriba el «Nombre» (por ejemplo «Encargado de bodega») y, si quiere, una «Descripción».
3. Pulse «Crear rol». El rol aparece con 0 permisos.
4. En la fila del rol nuevo, pulse «⋮» → «Permisos».
5. Abra cada módulo (por ejemplo «Productos») y marque los permisos que quiera. Con «Todos los permisos de …» marca todo el módulo de una vez.
6. Pulse «Guardar permisos».

**Cambiar los permisos de un rol**
1. «Admin» → «Roles» → «⋮» en la fila del rol → «Permisos».
2. Marque o desmarque permisos y pulse «Guardar permisos».
3. El cambio aplica a todas las personas que tienen ese rol.

**Cambiar nombre o descripción de un rol**
1. «Admin» → «Roles» → «⋮» → «Editar».
2. Cambie los datos y pulse «Guardar cambios».

**Eliminar un rol**
1. Revise la columna «Usuarios»: esas personas perderán esos permisos.
2. «Admin» → «Roles» → «⋮» → «Eliminar…» → «Eliminar».

**Crear un usuario**
1. Arriba a la izquierda, revise que está en la sucursal correcta. El rol se da en esa sucursal.
2. Abra «Admin» → «Usuarios» y pulse «Crear usuario».
3. Llene «Nombre», «Correo electrónico» y «Contraseña» (mínimo 8 caracteres).
4. En «Rol», abra «Selecciona un rol» y elija uno.
5. Pulse «Crear usuario».
6. Entregue a la persona su correo y su contraseña. Al entrar verá solo lo que su rol permite.

**Darle a una persona más de un rol**
1. «Admin» → «Usuarios» → «⋮» en la fila de la persona → «Editar».
2. En «Roles», marque un segundo rol (por ejemplo «Vendedor» y «repartidor»).
3. Pulse «Guardar cambios». La persona podrá hacer todo lo que permiten los dos roles.

**Cambiar datos o eliminar un usuario**
1. «Admin» → «Usuarios» → «⋮» → «Editar» para cambiar nombre o correo, y «Guardar cambios».
2. Para eliminar: «⋮» → «Eliminar…» y confirmar.

**Comprobar qué ve una persona**
1. Entre con el usuario de esa persona.
2. Revise el menú de la izquierda y abra «Buscar…». Ahí está todo lo que puede usar.

### Quién puede hacerlo

- Crear y editar roles, cambiar permisos y manejar usuarios: el dueño («Super Admin») o un rol al que se le den esos permisos.
- El gerente puede consultar la lista de roles.
- Las sucursales solo las maneja el «Super Admin».

---

## 4. Punto de venta

### Para qué sirve

Es la caja registradora del negocio. Aquí se arma la cuenta del cliente, se aplican precios y descuentos, se cobra con uno o varios métodos y se entrega el cambio. Después se puede consultar el historial, imprimir el recibo, cobrar una deuda o cancelar una venta y devolver el dinero.

### Cómo se conecta

- **Productos:** se venden los productos activos con su precio y existencias. Cada venta descuenta existencias y una cancelación las regresa.
- **Clientes:** con un cliente asignado se puede dejar deuda, enviar a domicilio y ganar promociones para clientes registrados.
- **Promociones:** las automáticas se aplican solas y el carrito explica cuál se aplicó.
- **Listas de precios:** cada venta usa una lista (por ejemplo «PUBLICO» o «Mayoreo»).
- **Caja:** el efectivo cobrado entra a la caja abierta del cajero.
- **Cotizaciones y pedidos:** una venta se puede convertir en cotización o en pedido con envío.
- **Chatbot:** algunos pedidos del chatbot llegan como apartados para pagar en tienda.

### Qué se puede hacer

- Atender varias ventas a la vez, cada una en su pestaña.
- Buscar productos por nombre, código o categoría.
- Cambiar cantidades, precios y aplicar descuentos por producto o a toda la venta.
- Cambiar la lista de precios de la venta.
- Cobrar con uno o varios métodos (efectivo, tarjeta, transferencia y los que agregue el negocio).
- Dejar una parte a deuda a un cliente, con fecha de vencimiento.
- Marcar la venta para entrega a domicilio.
- Pedir autorización del gerente con su PIN para precios muy bajos.
- Recibir y cobrar apartados del chatbot.
- Consultar el historial, filtrar, imprimir recibos y cobrar deudas.
- Cancelar ventas y devolver el dinero.

### Cómo hacerlo

**Hacer una venta**
1. En el menú, abra «Nueva venta».
2. Busque el producto en «Nombre, SKU o código», o filtre con «Todas las categorías» o «Con existencias».
3. Pulse «Agregar» en la tarjeta del producto. Si tiene presentaciones, pulse «Ver variantes» y elija una.
4. Toque una línea del carrito para cambiar la cantidad (− / +), «Cambiar precio», «Descuento» o «Quitar».
5. Para atender a otro cliente sin perder esta venta, pulse «+» junto a las pestañas de arriba.
6. Para asignar un cliente, pulse «Asignar cliente» y búsquelo por nombre, correo o teléfono.
7. El carrito muestra el subtotal, los descuentos y el «Total a cobrar».

**Cobrar**
1. Pulse «Cobrar» (o la tecla F8).
2. Elija un método: Efectivo, Tarjeta crédito, Tarjeta débito o Transferencia. El primero se llena con el total.
3. Para dividir el pago, elija otro método. Puede usar «Lo que falta», «Repartir en partes iguales» o «Por porcentaje» (por ejemplo 70 y 30, y «Aplicar porcentajes»).
4. Con efectivo, escriba lo que entrega el cliente. Abajo se ve el «Cambio».
5. En «Sesión de caja», elija su caja abierta.
6. Si quiere, escriba el número de autorización de la tarjeta en la referencia.
7. Pulse «Confirmar cobro». Aparece «Cobro confirmado» con el folio, el total y el cambio.

**Dejar una parte a deuda**
1. Asigne un cliente a la venta.
2. Al cobrar, escriba solo la parte que paga hoy (por ejemplo, en efectivo).
3. El botón dice «Confirmar cobro · Deuda $…».
4. Con «Agregar fecha de vencimiento» elija cuándo vence la deuda.
5. Confirme. La venta queda con saldo pendiente.

**Cobrar una deuda después**
1. Abra la venta en «Ventas».
2. Pulse «Registrar pago», elija método y monto, y confirme.

**Venta con entrega a domicilio**
1. Asigne un cliente que tenga dirección.
2. Al cobrar, active el interruptor de entrega a domicilio.
3. La venta queda «No entregada» hasta que se entrega.

**Descuento a un producto**
1. Toque la línea → «Descuento».
2. Elija «Monto» o «Porcentaje», escriba el valor y, si quiere, un motivo. Verá «Precio actual → Precio final».
3. Pulse «Aplicar descuento». La línea muestra el precio tachado.

**Descuento a toda la venta**
1. En el menú «⋯» del carrito, elija «Descuento a toda la venta…».
2. Elija porcentaje o monto fijo y pulse «Aplicar a todos».

**Cambiar la lista de precios**
1. En el selector del carrito (por ejemplo «PUBLICO»), elija otra lista.
2. Confirme «Cambiar lista». Si un producto no tiene precio en esa lista, se usa el de «PUBLICO» y la línea lo avisa.

**Cambiar el precio de un producto**
1. Toque la línea → «Cambiar precio».
2. En «Lista de precios» elija otra lista. Verá la diferencia, por ejemplo «−$110.00 · −8.8 %».
3. O en «Precio manual» escriba el precio y elija el motivo («Igualar precio de otra tienda», «Producto dañado o de exhibición», «Cliente frecuente» u «Otro»).
4. Pulse «Aplicar».

**Autorización del gerente**
1. El gerente fija el límite en «Sistema» → «Punto de venta», por ejemplo «Pedir gerente si el precio baja más de 10 %».
2. Cada gerente crea su PIN en «Mi perfil».
3. Si un precio o descuento baja más del límite, aparece «Autorización de gerente».
4. El gerente elige su nombre, escribe su PIN y pulsa «Autorizar y aplicar».
5. Si el PIN se equivoca 5 veces, se bloquea 15 minutos.

**Ver y quitar una promoción automática**
1. Pulse la línea «Descuentos» del carrito. Verá qué promoción se aplicó y cuánto descontó.
2. Para quitarla (solo gerente), pulse la ✕, elija el motivo y pulse «Quitar promoción».
3. Queda registrado quién la quitó y por qué. «Volver a aplicar» la regresa.

**Apartados (pagar en tienda)**
1. Los apartados llegan desde el chatbot. Se reconocen en «Ventas» por la leyenda «Apartado · pagar en tienda».
2. Cuando el cliente llega, abra la venta y pulse «Registrar pago» para cobrar lo que falta.
3. Si el plazo vence, la venta dice «Apartado vencido · revisar» o «Plazo vencido».
4. Si se cambia la fecha límite o se vence el apartado, el cliente recibe aviso por WhatsApp.

**Consultar el historial de ventas**
1. Entre a «POS» → «Ventas».
2. Use las pestañas «Todas», «Cobranza» (con deuda) y «Entregas» (por entregar).
3. Busque por folio o cliente en «Buscar ventas…».
4. Use «Filtros» para estado, pago, método, cajero, montos o fechas. «Limpiar todo» los quita.
5. Ordene por fecha, total o deuda.
6. Abajo verá el «Total del filtro».
7. Toque una venta para ver productos, pagos e historial, imprimir «Recibo A4» o «Recibo ticket», «Asignar vendedor» o «Agregar comentario».
8. Con «Guardar vista» guarda los filtros que más usa.

**Cancelar una venta**
1. Abra la venta → «⋮ Más acciones de la venta» → «Cancelar venta…» → «Cancelar venta».
2. La venta queda «Cancelada». Las existencias regresan al inventario.
3. Si estaba pagada, se crea un reembolso pendiente.
4. Se cancelan ventas que todavía no se entregan.

**Devolver el dinero (reembolso)**
1. Entre a «POS» → «Reembolsos pendientes». Arriba verá cuánto hay por devolver.
2. En la fila, pulse «⋮» → «Liquidar…».
3. Escriba el monto o pulse «Devolver todo». Se puede devolver solo una parte.
4. Elija el «Método de devolución» y la fecha.
5. Si devuelve efectivo de su caja, active «Registrar como salida de mi caja».
6. Pulse «Liquidar $…». Si fue todo, dice «Devolución completada».

### Quién puede hacerlo

- **Cajero:** vender, cobrar, dejar deuda, cobrar deudas y devolver reembolsos.
- **Gerente:** todo lo anterior, más autorizar precios bajos con su PIN, quitar promociones, cancelar ventas, pasar ventas a cotización y fijar el límite de autorización.
- **Dueño:** todo.

---

## 5. Cotizaciones

### Para qué sirve

Prepara un presupuesto formal para el cliente, con productos, cantidades, precios y descuentos. Se manda por correo en PDF o se entrega impreso. Cuando el cliente acepta, la cotización se convierte en venta sin volver a capturar nada.

Cada cotización tiene su propio número, por ejemplo «C-202612-000001», que sirve para buscarla.

### Cómo se conecta

- Usa los mismos **productos** y **listas de precios** que la caja. Muestra la existencia de cada producto, pero cotizar no aparta mercancía.
- Usa los **clientes**. Se puede elegir uno o darlo de alta desde la misma pantalla.
- Aplica las **promociones** de producto vigentes y permite agregar promociones manuales.
- Se conecta con la **caja** en los dos sentidos: una cotización se vuelve venta y una venta en curso se guarda como cotización.

### Qué se puede hacer

- Ver las cotizaciones por estado: «Todas», «Borradores», «Enviadas», «Expiradas», «Canceladas» y «Convertidas».
- Buscar por folio o por nombre del cliente.
- Crear y editar borradores.
- Poner fecha de vencimiento (7, 15 o 30 días, una fecha exacta o sin vencimiento).
- Cambiar precios, quitar productos y escribir notas para el cliente.
- Ver el PDF antes de mandarlo.
- Enviar por correo o marcar como entregada en persona.
- Convertir en venta.
- Cancelar con un motivo y eliminar borradores o cotizaciones canceladas.

### Cómo hacerlo

**Crear una cotización**
1. En el menú, abra «POS» → «Cotizaciones» → «Nueva cotización». Se abre un borrador con su folio.
2. En la tarjeta «Cliente», pulse «Cambiar cliente» y elija uno. Si no existe, pulse «Nuevo cliente», llene nombre, teléfono y correo, y pulse «Crear cliente».
3. En «Productos», pulse «Agregar producto», búsquelo y tóquelo. Repita para cada producto.
4. Ajuste las cantidades con «–» y «+».
5. Para un precio especial, abra el menú «⋮» de la línea → «Cambiar precio…», escriba el precio y pulse «Aplicar».
6. En «Expira», elija «7 días», «15 días», «30 días» o una fecha.
7. Escriba en «Notas» las condiciones para el cliente.
8. Revise el «Resumen» (subtotal, descuentos, IVA incluido y total) y pulse «Guardar borrador». Los cambios también se guardan solos.

**Promociones en la cotización**
1. Las promociones automáticas aparecen solas en «Promociones» → «Aplicadas».
2. Para usar una promoción manual, pulse «Agregar promoción» y elíjala.
3. Para no aplicar una automática, pulse «Vetar». Para regresarla, pulse «Re-activar».

**Ver el PDF**
1. Pulse «Previsualizar PDF».
2. Se abre el documento con logo, folio, cliente, productos, totales y fecha de validez.

**Enviar la cotización**
1. Pulse «Enviar cotización».
2. Si el cliente tiene correo, pulse «Enviar por email». El cliente recibe el PDF.
3. Si la entrega en mano, pulse «Marcar como enviado».
4. La cotización pasa a «Enviada» y ya no se puede editar.

**Convertir en venta**
1. Abra la cotización enviada y pulse «Convertir en venta». Si es un borrador, use «⋮» → «Convertir en venta…».
2. Confirme. Se abre la caja con los mismos productos, precios y descuentos.
3. Si hoy existe una promoción nueva para esos productos, la caja la muestra como «No aplicada por venir de una cotización». El cajero puede pulsar «Aplicar».
4. La cotización queda «Convertida en venta», con el enlace «Ver venta».
5. Si se cotizó un precio muy por debajo de la lista, al convertir se pide la autorización del gerente con su PIN.

**Guardar una venta de la caja como cotización**
1. En «Nueva venta», con productos en el carrito, abra «⋯» → «Pasar a cotización…».
2. Si quiere, escriba una «Nota para el cliente».
3. Pulse «Pasar a cotización». Se abre la cotización nueva con los mismos productos y precios.
4. También al cerrar una pestaña de venta, la caja ofrece «Guardar como cotización».

**Cancelar o eliminar**
1. Para cancelar un borrador: «⋮» → «Cancelar cotización…», elija el motivo («El cliente pidió cancelar», «El cliente rechazó por precio», «La cotización expiró sin respuesta» u «Otro motivo») y confirme.
2. Para eliminar un borrador o una cancelada: en la lista, menú de la fila → «Eliminar…» → «Eliminar».
3. Las enviadas, vencidas y convertidas no se eliminan: quedan como registro.

### Quién puede hacerlo

- **Gerente:** todo (ver, crear, enviar, cancelar, eliminar y convertir en venta).
- **Cajero:** no ve las cotizaciones.
- Convertir en venta requiere permiso para vender y para modificar cotizaciones.

---

## 6. Promociones

### Para qué sirve

Crea descuentos que el sistema calcula solo en la caja y en las cotizaciones. Se pueden limitar por fechas, días de la semana, clientes, listas de precios y cantidad de unidades.

### Cómo se conecta

- Se aplican en «Nueva venta» (caja) y en «Cotizaciones».
- Se pueden limitar a **clientes** concretos, a **listas de precios** o a **días de la semana**.
- Si tienen cupo de unidades, el cupo baja cuando la venta se cobra.
- Con la opción «Disponible para el chatbot (WhatsApp)», el chatbot puede ofrecerla a los clientes.

### Tipos de promoción

| Tipo (como aparece en pantalla) | Qué hace | Ejemplo |
|---|---|---|
| «Descuento en productos» | Porcentaje o monto fijo sobre productos, marcas, categorías o presentaciones. | 20 % en un peine: $69.00 → $55.20 |
| «Descuento en el total del pedido» | Porcentaje o monto fijo sobre toda la compra, si quiere desde un monto mínimo. | $50 menos en compras desde $300 |
| «2x1, 3x2 o similares» | Al comprar cierta cantidad, unidades extra gratis o con descuento. Tiene atajos: «2x1», «3x2», «Segundo al 50%». | 2x1 en un juguete: 2 × $139.00 → paga $139.00 |
| «Promoción avanzada» | Compra productos de un grupo y obtiene otro producto con descuento. | Compra un plato y lleva premios al 50 % |

Cada promoción se aplica de una de dos formas:
- «Aplicar automáticamente»: el sistema la pone sola cuando se cumplen las condiciones.
- «Manualmente»: el cajero la elige cuando corresponde.

### Qué se puede hacer

- Ver todas las promociones con su estado («Activa», «Programada», «Finalizada»), cupo restante y fecha de inicio.
- Buscar y filtrar por tipo, estado y forma de aplicarse.
- Crear, editar, terminar hoy («Finalizar») y eliminar.
- Poner un cupo de unidades y ver cuántas quedan.

### Cómo hacerlo

**Crear una promoción**
1. En el menú, abra «POS» → «Promociones» → «Nueva promoción» y elija el tipo.
2. Escriba el «Nombre de la promoción».
3. En «Cómo se aplica», elija «Aplicar automáticamente» o «Manualmente».
4. Si quiere un límite, active «Limitar la cantidad de unidades» y ponga el número.
5. Escriba el descuento:
   - Descuento en productos o en el pedido: «Tipo» (Porcentaje o Monto fijo) y «Valor».
   - 2x1, 3x2: elija un atajo o llene «Compra», «Lleva» y el descuento.
   - Avanzada: «Si el cliente compra» y «El cliente obtiene».
6. En «Aplica a», elija categorías, marcas, productos o presentaciones → «Agregar productos» → márquelos → «Agregar seleccionados».
7. Si quiere, en «Vigencia» active «Limitar su uso a ciertas fechas».
8. Si quiere, en «Condiciones adicionales» limite a clientes («Registrados» o «Específicos»), listas de precio o días de la semana.
9. Revise el «Resumen» de la derecha y pulse «Crear promoción».

**Ver la promoción en la caja**
1. Abra «Nueva venta».
2. Si la promoción es para ciertos clientes, asigne el cliente.
3. Agregue los productos.
4. Cada línea con promoción muestra el precio original tachado, el nombre de la promoción y el ahorro.
5. Abajo, «Descuentos · N promociones» muestra el total descontado.
6. Si deja de cumplirse la condición (quita el cliente o la compra baja del mínimo), el descuento desaparece al cambiar el carrito.

**Editar, finalizar o eliminar**
1. En la lista, abra el menú «⋮» de la fila.
2. «Editar»: cambie lo necesario y pulse «Guardar cambios».
3. «Finalizar…»: deja de aplicar desde ese momento. No se puede deshacer.
4. «Eliminar…»: la borra de la lista.

### Quién puede hacerlo

- **Gerente:** ver, crear, editar, finalizar y eliminar.
- **Cajero:** solo consultar. Las promociones automáticas se le aplican solas en la caja.

---

## 7. Caja

### Para qué sirve

Controla el dinero físico de cada mostrador: con cuánto empieza cada turno, cuánto entró por ventas, qué se sacó o se metió, cuánto se contó al final y quién se llevó el efectivo. Al terminar se genera un **corte de caja** con folio y PDF.

Dos palabras clave:
- **Caja:** el mostrador o cajón físico («Caja Principal», «Caja Express»). Se da de alta una vez.
- **Turno:** el tiempo en que una persona trabaja con esa caja, desde que la abre con un fondo hasta que se cierra con su corte.

### Cómo se conecta

- **Ventas:** al cobrar, en «Sesión de caja» se elige la caja abierta. Así los cobros y el cambio entregado cuentan para ese turno.
- **Reembolsos:** un reembolso en efectivo puede salir de la caja del cajero.
- **Roles:** lo que cada persona puede hacer en la caja depende de los permisos de su rol.
- **Control entre personas:** el cajero cuenta a ciegas, otra persona verifica y un supervisor cierra. Nadie revisa su propio turno.

### Los pasos de un turno

La pantalla muestra estos pasos como una línea de tiempo. Arriba siempre aparece el «Siguiente paso» con su botón.

1. Abrir caja con el fondo inicial.
2. Vender y registrar entradas o salidas de efectivo.
3. Iniciar conteo (la caja se congela).
4. Declarar a ciegas lo contado.
5. Entregar el efectivo y que quien lo recibe lo confirme.
6. Verificar el conteo (otra persona).
7. Liberar el cajón.
8. Cerrar caja (un supervisor) y generar el corte.

### Qué se puede hacer

- Dar de alta, desactivar y activar cajas.
- Abrir un turno con su fondo inicial.
- Registrar entradas y salidas de efectivo que no son ventas.
- Contar a ciegas al final del turno, por método de pago y por billetes y monedas.
- Entregar el efectivo como fondo para el siguiente turno o como retiro.
- Recibir y confirmar entregas.
- Verificar el conteo con otra persona.
- Cerrar el turno y descargar el corte en PDF.
- Consultar todos los cortes anteriores.

### Cómo hacerlo

**Dar de alta una caja**
1. Vaya a «POS» → «Caja».
2. En «Abrir caja», abajo de la lista, pulse «Administrar cajas».
3. Escriba el nombre en «Nombre de la nueva caja» y pulse «Crear caja».
4. Para dejar de usarla: menú «⋮» → «Desactivar» («Activar» para volver a usarla).

**Abrir caja**
1. Vaya a «POS» → «Caja». Verá «Abre tu turno».
2. En «1. Caja», elija una caja que diga «Disponible para abrir». Las ocupadas dicen quién la tiene.
3. En «2. Fondo inicial», escriba el dinero con el que empieza (por ejemplo 500).
4. Si alguien le dejó un fondo, aparece como «Fondo recibido»: selecciónelo.
5. En «3. Confirma lo que cuentas en el cajón», pulse «Confirmar fondo inicial».
6. Pulse «Abrir caja con $500.00». La caja queda «Abierta».
7. Desde aquí el cajero trabaja a ciegas: no ve lo esperado hasta que declara su conteo.

**Vender con la caja abierta**
1. Vaya a «Nueva venta», agregue productos y pulse «Cobrar».
2. Elija el método de pago.
3. En «Sesión de caja», elija su caja.
4. Pulse «Confirmar cobro».

**Registrar una entrada o salida de efectivo**
1. En «POS» → «Caja», con su caja abierta, pulse «Registrar entrada o salida».
2. Escriba el «Importe (pesos)» y el «Motivo» (por ejemplo «compra de bolsas»).
3. Pulse «Registrar ingreso» o «Registrar retiro».

**Contar al final del turno**
1. Abra el paso «Iniciar conteo» y pulse «Iniciar conteo y congelar caja». Desde aquí ya no se cobra en efectivo en esa caja.
2. Pulse «Declarar conteo».
3. Escriba lo contado en cada método (Efectivo, Tarjeta de débito, Transferencia…). Si un método no tiene nada, escriba 0.
4. Si quiere, en «Denominaciones de Efectivo» anote cuántos billetes y monedas hay de cada valor.
5. Si sabe que hay diferencia, escriba una nota.
6. Pulse «Enviar conteo ciego».
7. Ahora verá «Esperado en efectivo» y «Diferencia (declarado − esperado)». Puede agregar una nota con «Agregar nota».

**Entregar el efectivo**
1. Después de declarar, pulse «Entregar efectivo».
2. Elija el «Tipo de entrega»: «Fondo» (para el siguiente turno) o «Retiro».
3. Elija la «Persona que recibe».
4. Escriba el importe y pulse «Declarar entrega».
5. Repita hasta repartir todo el efectivo contado.

**Recibir una entrega**
1. La persona que recibe va a «POS» → «Recepciones de caja».
2. En cada tarjeta, escribe el «Monto recibido (pesos)» que contó.
3. Si no coincide, escribe la nota de recepción.
4. Pulsa «Recibir $…». Los fondos recibidos quedan en «Fondos disponibles» para abrir otra caja.

**Verificar el conteo (supervisor)**
1. En «Sesiones de la sucursal», pulse «Por verificar o cerrar» y elija el turno.
2. Abra «Verificar el conteo». Arriba verá lo que declaró el cajero.
3. En «Tu recuento», escriba lo que usted cuenta en cada método.
4. Pulse «Enviar verificación». Verá la comparación: esperado, declarado y verificado, con faltantes o sobrantes.

**Liberar el cajón**
1. Cuando todas las entregas están recibidas, el cajero pulsa «Liberar cajón».
2. La caja queda libre para el siguiente turno.

**Cerrar caja y sacar el corte (supervisor)**
1. En «Sesiones de la sucursal» → «Por verificar o cerrar», elija el turno.
2. Abra «Cerrar caja». Verá la lista de lo necesario para cerrar.
3. Si quiere, escriba una «Nota de cierre».
4. Pulse «Cerrar [nombre de la caja]» y confirme con «Cerrar caja».
5. Aparece el «Corte de caja» con folio (por ejemplo «CC-000001»): quién abrió, contó, verificó y cerró, y el detalle por método.
6. Pulse «Descargar PDF» o «Ver PDF».
7. Los cortes anteriores están en la tarjeta «Cortes», con filtros por caja, persona y fechas.

### Quién puede hacerlo

- **Cajero:** abrir su turno, vender, registrar entradas y salidas, contar, entregar y liberar su cajón.
- **Supervisor o gerente:** dar de alta cajas, recibir entregas, verificar y cerrar turnos, y ver los cortes.
- Quien declaró no puede verificar su propio turno. Quien abrió la caja no la puede cerrar.

---

## 8. Productos e inventario

### Para qué sirve

Aquí vive todo lo que la tienda vende: productos (croquetas, juguetes, medicinas) y servicios (baño, consulta, paseo). Cada producto guarda su nombre, códigos, precios, impuestos, fotos y existencias por sucursal.

### Cómo se conecta

- **Punto de venta:** los productos con «Vender en punto de venta» encendido aparecen en la caja con su precio y existencias. Cada venta descuenta piezas sola.
- **Tienda en línea:** los productos con «Incluir en catálogo en línea» encendido se ven en la tienda en línea de la sucursal, con fotos, precio y disponibilidad.
- **Inventario:** cada entrada o salida de piezas queda anotada en un historial (el kárdex).
- **Compras, pedidos, cotizaciones y chatbot** usan estos mismos productos y precios.
- Cada sucursal tiene sus propias existencias.

### Qué se puede hacer

- Ver, buscar, filtrar y ordenar el catálogo.
- Dar de alta productos y servicios, rápido o con todos los datos.
- Poner precios distintos por lista (por ejemplo «PUBLICO», «Mayoreo», «Empleados», «Veterinarias»).
- Configurar costo e impuestos (IVA e IEPS).
- Crear presentaciones (tallas, colores, sabores, tamaños).
- Subir fotos y elegir la principal.
- Ver existencias y el historial de movimientos.
- Hacer ajustes de inventario con motivo (conteo físico, merma, caducado, pérdida).
- Escribir la ficha para la tienda en línea y publicarla.

### Cómo hacerlo

**Ver el catálogo**
1. En el menú, abra «POS» → «Productos».
2. Busque en «Buscar productos...» por nombre, código o código de barras.
3. Use «Tipo · Todos» para ver solo productos o solo servicios.
4. Con «Columnas» elija qué columnas ver.
5. En la columna de existencias, un aviso amarillo marca pocas piezas y uno rojo, cero.

**Alta rápida de un producto**
1. En «POS» → «Productos», pulse «Nuevo producto». Se abre un panel a la derecha.
2. Llene «Nombre» y, si los tiene, «SKU» (código interno), «Código de barras», «Categoría», «Marca», «Precio de venta», «Stock» y «Stock mínimo».
3. Revise los interruptores «Usar stock», «Vender en POS», «Catálogo online» y «Cobrar impuestos».
4. Pulse «Crear producto».

**Alta completa de un producto**
1. Pulse «Nuevo producto» y, al final del panel, en «Más opciones», use «ir al editor completo».
2. En la pestaña «Identidad», elija «Tipo»: Producto o Servicio. Un servicio no lleva inventario.
3. Llene «Nombre», «Unidad», «Categoría», «Marca» y «Descripción».
4. En «Códigos», escriba el código de barras, el SKU y la «Clave SAT» (escriba una palabra y elija de la lista).
5. En «Dónde se vende», encienda «Vender en punto de venta», «Incluir en catálogo en línea» o «Requerir receta médica».
6. En la pestaña «Presentaciones», escriba costo, impuestos, existencias y precios.
7. Pulse «Crear producto». A la derecha verá precio, costo, margen y existencias.

**Subir fotos**
1. Abra el producto y vaya a «Presentaciones» → «Imágenes».
2. Pulse «Subir fotos» o arrastre los archivos.
3. La primera foto es la principal: se ve en la caja y en la tienda en línea.
4. Para cambiarla, abra otra foto y pulse «Marcar como principal».

**Costo, impuestos y precios por lista**
1. En «Presentaciones» → «Costo e impuestos», elija si el costo es «Neto · sin impuestos» o «Bruto · con impuestos» y escríbalo.
2. Con «Cobrar impuestos» encendido, elija el IVA (16 %, 8 %, 0 % o Exento) y el IEPS.
3. En la tabla de precios, escriba el precio de cada lista con impuestos incluidos. Al lado verá el margen.
4. Para agregar otra lista, pulse «Agregar lista de precios».

**Presentaciones (variantes)**
1. En «Presentaciones», encienda «Tiene variantes». Las existencias se manejan por presentación.
2. Pulse «Agregar variante». Elija la «Opción» (Tamaño, Color, Material, Estilo) y escriba el «Valor» (por ejemplo «Chico»).
3. Si quiere, agregue su propio código, existencias y costo. Pulse «Agregar variante».
4. En la tabla, escriba el «Precio público» de cada presentación. Ponga precio a todas.

**Editar o retirar un producto**
1. Abra el producto, cambie lo necesario y pulse «Guardar».
2. Para borrarlo: en la lista, «⋮» → «Eliminar…» → «Eliminar».
3. Un producto que ya tuvo ventas se conserva. Para retirarlo, apague «Vender en punto de venta» e «Incluir en catálogo en línea».

**Ver existencias y movimientos**
1. Abra el producto y entre a la pestaña «Inventario».
2. Arriba verá «Total» y «Vendible».
3. Abajo, «Movimientos» muestra cada entrada o salida: fecha, quién lo hizo, motivo y cómo quedó el saldo.

**Hacer un ajuste de inventario**
1. En «Inventario», junto al producto o la presentación, pulse «Ajustar».
2. Elija «Sumar», «Restar» o «Conteo físico». En conteo físico escribe cuántas contó y el sistema calcula la diferencia.
3. Escriba la «Cantidad». Arriba verá «Quedará en …».
4. Elija el «Motivo»: Conteo físico, Merma/daño, Caducado, Robo/pérdida, Corrección de captura u Otro.
5. Pulse «Aplicar ajuste». Las existencias nunca quedan en negativo.

Ejemplo para mostrar: entran 20 piezas, el conteo físico da 18 (−2), se rompe una bolsa (−1) y se venden 2. Quedan 15 piezas, y así se ve en el historial, en la lista y en la caja.

### Contenido para la tienda en línea

Sirve para escribir cómo se presenta el producto al cliente en la tienda en línea: un título comercial, una descripción y datos como especie, etapa de vida o peso neto. La caja no cambia con esto.

**Escribir y publicar la ficha**
1. Abra el producto y entre a la pestaña «Contenido».
2. Pulse «Empezar ficha». Se crea un «Borrador».
3. En «Familia», elija el tipo de producto: Accesorios, Alimento, Cuidado y salud, Higiene, Hábitat, Juguetes o Premios y snacks. La familia decide qué datos se piden.
4. Escriba el «Título comercial» y la «Descripción».
5. Pulse «Guardar». Arriba verá lo que falta para publicar, por ejemplo «Falta el título comercial.».
6. Cuando no falte nada, pulse «Publicar». La ficha pasa a «Publicado».
7. Para cambiarla, pulse «Empezar desde lo publicado», edite, guarde y publique otra vez.
8. «Historial» muestra los cambios. «Despublicar» retira la ficha.

**Cómo llega a la tienda en línea**
- La tienda en línea muestra los productos con «Incluir en catálogo en línea», su foto principal, su precio y si hay piezas.
- En «Sistema» → «Catálogo online», el interruptor «Mostrar solo productos con ficha publicada» hace que la tienda use el título y la descripción de la ficha, y muestre solo los productos que ya tienen ficha publicada.

### Quién puede hacerlo

- **Consultar productos:** cualquiera con permiso de ver productos, incluido el «Vendedor».
- **Crear, editar y eliminar productos:** gerente y dueño.
- **Ver inventario y hacer ajustes:** gerente (son dos permisos: consultar y ajustar).
- **Escribir y publicar fichas para la tienda en línea:** el dueño, o quien reciba esos permisos (ver, editar y publicar).

---

## 9. Clientes, mascotas, deuda y cobranza

### Para qué sirve

Es la agenda del negocio. Cada cliente tiene su ficha: datos de contacto, direcciones de entrega, datos para factura, su lista de precios, sus mascotas, todo lo que ha comprado y lo que debe. Desde la ficha se cobra la deuda, se descarga su estado de cuenta y se le escribe por WhatsApp.

### Cómo se conecta

- **Ventas:** al asignar un cliente a una venta, la caja usa sola su lista de precios (por ejemplo «Mayoreo») y ofrece sus direcciones.
- **Caja:** lo que se cobra de una deuda en efectivo entra a la caja abierta de quien cobra.
- **Entregas:** la dirección de envío queda guardada en la venta tal como estaba ese día.
- **Mascotas:** cada producto de una venta puede llevar «Para: Firulais», y el historial del cliente se puede ver por mascota.
- **Cotizaciones:** las cotizaciones del cliente aparecen en su ficha.
- **Chatbot:** el cliente que escribe por WhatsApp puede quedar registrado aquí con sus mascotas.

### Qué se puede hacer

- Buscar clientes por nombre, correo, teléfono o nombre de la mascota.
- Usar vistas rápidas: «Con deuda vencida», «Inactivos +90 días», «Mejores clientes», «Nuevos este mes».
- Filtrar por deuda, compras, mascotas, ubicación y datos comerciales, y guardar la vista.
- Dar de alta clientes con direcciones (con pin en el mapa) y datos de facturación.
- Asignar a cada cliente una lista de precios y marcarlo como «De confianza».
- Registrar sus mascotas, con especie, raza, tamaño, edad y alergias.
- Ver sus ventas, pagos, cotizaciones e indicadores (deuda, total comprado, ticket promedio).
- Cobrar toda su deuda de una vez y descargar su estado de cuenta en PDF.
- Escribirle por WhatsApp desde su ficha.
- Descargar estados de cuenta de varios clientes y exportar la lista a una hoja de cálculo.

### Cómo hacerlo

**Buscar clientes**
1. En el menú, abra «POS» → «Clientes».
2. Use las pestañas de arriba: «Todos», «Con deuda vencida», «Inactivos +90 días», «Mejores clientes» o «Nuevos este mes».
3. En «Buscar clientes o mascotas…», escriba un nombre, correo, el teléfono (los 10 dígitos, sin espacios) o el nombre de una mascota.
4. Pulse «Filtros» para filtrar por deuda, compras, mascotas, colonia o lista de precios.
5. Cambie el orden con «Ordenar:».
6. Si armó una combinación útil, pulse «Guardar vista».
7. Abajo verá cuántos clientes hay y la suma de su deuda.

**Dar de alta un cliente**
1. En la lista, pulse «Crear cliente».
2. En «Datos básicos», escriba «Nombre», «Apellido», «Teléfono» (lada México +52) y «Correo electrónico».
3. Si tiene precios especiales, active «Asignar una lista de precios al cliente» y elija la lista.
4. En «Notas», escriba lo que conviene recordar.
5. Para facturar, abra «Datos de facturación»: «Razón social», «Código postal fiscal», «R.F.C.» y «Régimen fiscal».
6. Regrese a «Datos básicos» y pulse «Crear cliente».
7. Al editar después, aparece también «Cliente de confianza».

**Agregar una dirección**
1. En el editor del cliente, pulse «Añadir dirección».
2. Llene «Calle», «Número exterior», «Código postal», «Colonia», «Municipio / Delegación», «Ciudad» y «Estado».
3. En «Ubicación en el mapa (opcional)», toque el mapa y arrastre el pin hasta la casa.
4. Pulse «Añadir dirección». Queda marcada «Con ubicación» o «Sin ubicación».
5. Al vender, el sistema ofrece estas direcciones para el envío.

**Registrar una mascota**
1. En la ficha, abra la pestaña «Mascotas».
2. Pulse «Añadir mascota».
3. Escriba «Nombre», «Especie» (Perro, Gato u Otra), «Raza», «Tamaño», «Edad» (aproximada o con fecha de nacimiento), «Alergias» y «Notas».
4. Pulse «Añadir mascota». Las alergias se ven resaltadas.
5. Si la mascota ya no está, use «⋮» → «Archivar…». Conserva su historial y se puede «Restaurar» desde «Ver archivadas».

**Revisar la ficha del cliente**
1. Toque el nombre del cliente.
2. Arriba verá «Deuda», «Vencido», «Total comprado», «Ticket promedio» y «Última compra».
3. Recorra las pestañas: «Resumen», «Ventas» (con filtro por mascota), «Cobros y recibos», «Cotizaciones» y «Datos y direcciones».
4. En «Cobros y recibos» puede reimprimir cada comprobante con «Ticket» o «A4».

**Vender a crédito desde la ficha**
1. En la ficha, pulse «Nueva venta». Se abre la caja con el cliente ya asignado.
2. Agregue productos y pulse «Cobrar».
3. Elija «Efectivo» y escriba solo lo que paga hoy.
4. En «Sesión de caja», elija su caja.
5. Con «Agregar fecha de vencimiento», elija cuándo vence. Si no elige, vence en 15 días.
6. Pulse «Confirmar cobro · Deuda $…».

**Cobrar toda la deuda («Cobrar todo»)**
1. Abra su caja en «Caja».
2. En la ficha del cliente, pulse «Cobrar todo $…».
3. Verá las ventas con deuda, la más vieja primero.
4. Elija uno o varios métodos y escriba los montos. La tabla muestra cuánto se abona a cada venta.
5. Pulse «Cobrar $…». Aparece «Cobro registrado» con «Imprimir comprobante» y «Descargar A4».

**Descargar el estado de cuenta**
1. En la ficha, pulse «Estado de cuenta».
2. Elija «Este mes», «Mes anterior», «Últimos 3 meses» o «Elegir fechas».
3. Pulse «Descargar PDF». Trae los datos del cliente, su deuda de hoy, las ventas y los pagos del periodo.

**Escribirle por WhatsApp**
1. En la ficha, abra «⋮» → «Escribir por WhatsApp».
2. Se abre el chat con el número del cliente.

**Acciones con varios clientes**
1. En la lista, marque la casilla de cada cliente (o la del encabezado para toda la página).
2. Para incluir todos los del filtro, pulse «Seleccionar los N clientes del filtro».
3. En la barra de abajo, pulse «Estados de cuenta PDF», elija el periodo y pulse «Descargar ZIP». Baja un PDF por cliente (hasta 50 a la vez).
4. O pulse «Exportar CSV» para bajar una hoja de cálculo con los datos de los clientes.

### Quién puede hacerlo

- **Consultar clientes:** quien tenga permiso de ver clientes. Los montos de dinero solo los ve quien además puede ver ventas.
- **Dar de alta y editar clientes, direcciones y mascotas:** quien tenga permiso de editar clientes.
- **Eliminar clientes:** quien tenga ese permiso. Antes de eliminar, revise que el cliente no deba nada.
- **Cobrar la deuda:** quien cobra, con su caja abierta.
- **Exportar a hoja de cálculo:** solo quien tenga el permiso «Exportar clientes».

---

## 10. Pedidos y envíos

### Para qué sirve

Cuando el cliente no se lleva la mercancía en ese momento, la venta se convierte en un **pedido**. El sistema ayuda a decidir cómo se entrega, calcula el costo del envío, compra la guía de la paquetería, organiza las rutas de los repartidores y deja todo registrado.

### Cómo se conecta

- **Punto de venta:** el pedido nace en «Nueva venta». Es una venta con forma de entrega.
- **Clientes:** la dirección y el correo salen de la ficha del cliente.
- **Productos:** el peso y las medidas de cada producto deciden qué caja se usa y cuánto cobra la paquetería.
- **Cobro:** se cobra igual que cualquier venta. Si queda saldo, aparece en «Cobranza».
- **Chatbot:** usa las mismas zonas y el mismo apoyo de envío. Si un cliente escribe desde un código postal nuevo, el chatbot pide al equipo confirmar la zona.
- **Paqueterías conectadas:** Skydropx y Envíos Perros.

### Qué se puede hacer

- Pasar una venta a pedido y cobrar todo o solo un anticipo.
- Elegir la forma de entrega: paquetería, reparto propio o recoger en tienda.
- Comparar precios de varias paqueterías al mismo tiempo.
- Comprar e imprimir la guía, asegurar el envío, pedir recolección y ver el rastreo.
- Armar rutas de entrega para los repartidores y seguir su avance.
- Definir zonas de entrega por código postal.
- Definir cuánto del envío paga la tienda (apoyo de envío).
- Configurar cajas de empaque, dirección de origen y horario de la sucursal.

### Cómo hacerlo

**Pasar una venta a pedido**
1. En «Nueva venta», agregue los productos y asigne el cliente. Elija la dirección de envío.
2. Pulse «Pedido», arriba a la derecha. En el celular: «⋯» → «Pasar a pedido…».
3. Se abre «Pedido de …»: a la izquierda la entrega y a la derecha el «Resumen del pedido».
4. Elija la forma de entrega (vea abajo).
5. Revise el resumen: productos, descuentos, envío, apoyo de envío, seguro y «Total del pedido».
6. Pulse «Cobrar pedido · $…», elija el método de pago y confirme.
7. Aparece «Pedido creado» con el folio y el saldo pendiente.

**Entrega por paquetería**
1. En el pedido, elija «Paquetería».
2. El sistema arma el paquete solo y pide precios a las dos paqueterías a la vez.
3. En la tabla «Tarifa» verá servicio, días de entrega y precio. La más barata viene marcada como «Recomendada».
4. Para elegir otra, toque su renglón.
5. Si la paquetería no reconoce la colonia, el sistema propone la correcta. Elíjala y se vuelve a cotizar.
6. La guía se compra cuando el pedido está pagado completo.

**Entrega con reparto propio**
1. Elija «Reparto propio».
2. Se usa cuando el código postal del cliente está en una zona de «Envío gratis» o «Con cargo».
3. El cargo es el de la zona (por ejemplo $45.00) o $0.00 en zonas gratis.
4. Conviene tener capturados el peso y las medidas de los productos.
5. Después, agregue el pedido a una ruta de entrega.

**Recoger en tienda**
1. Elija «Recoger en tienda». Se muestra la dirección y el horario de la sucursal.
2. Si quiere, ponga una fecha en «Recoger antes de». Si pasa, el pedido aparece en «Recoger vencidos».
3. Al cobrar puede dejar un anticipo. La mercancía queda apartada.
4. Cuando llega el cliente: «Pedidos» → «⋮» del pedido → «Entregar…» → elija cómo paga el saldo → «Cobrar $… y entregar».

**Comprar la guía**
1. Abra el pedido en «Pedidos» y pulse «Generar guía».
2. Elija el formato: «Térmica 4 × 6» (impresora de etiquetas) o «Carta».
3. En «Carta Porte (SAT)», busque la clave del producto (por ejemplo escriba «perro») y la clave de unidad («H87 · Pieza»).
4. Pulse «Comprar guía». Aparece «Guía generada» con el número de rastreo.
5. Pulse «Descargar guía» para imprimirla.

**Asegurar el envío**
1. En el resumen del pedido, abra «Seguro del envío» y active «Asegurar el envío».
2. Con «Cobrar seguro al cliente» decida quién lo paga.
3. Para comprar la guía con seguro se necesita el RFC de la tienda o del cliente.

**Después de comprar la guía**
- «Reimprimir» en otro formato.
- «Actualizar rastreo» para ver la línea de tiempo («Guía generada», «En tránsito», «Entregado»). También se actualiza solo cada 2 horas.
- «Pedir recolección»: elija el día y el horario.
- «Cancelar guía»: escriba un motivo. El dinero regresa al saldo de la tienda con la paquetería.

**Seguir los pedidos**
1. Abra «POS» → «Pedidos».
2. Use las pestañas «Todos», «Sin guía», «En camino», «Por conciliar», «Recoger vencidos» y «Por cobrar».
3. Busque por cliente o folio.
4. En el menú «⋮» de cada pedido están las acciones: «Reimprimir guía», «Actualizar rastreo», «Entregar…», «Cobrar saldo».

**Crear una ruta de entrega**
1. Abra «POS» → «Rutas de entrega» → «Nueva ruta».
2. Busque y marque los pedidos (por cliente, folio o dirección).
3. Elija el «Repartidor» y escriba notas si quiere («Llevar cambio»).
4. Pulse «Crear ruta». Queda en «Borrador».
5. En el detalle puede «Agregar parada» y cambiar el orden con las flechas («Guardar orden»).
6. Pulse «Iniciar ruta» → «Sí, iniciar». La ruta pasa a «Activa».
7. El detalle muestra entregadas, pendientes, tiempo en ruta y una barra de avance.

**Lo que ve el repartidor en su celular**
1. Entra con su usuario y ve «Mis rutas activas», con la parada actual y «Continuar ruta».
2. En «Tus paradas» ve el orden. Con «Ver detalles» puede abrir «Ver en mapa» o «Copiar dirección».
3. Al entregar, pulsa «Marcar entregada» → «Confirmar entrega».
4. Con la última entrega, la ruta pasa a «Completada».
5. Si quedó saldo, se cobra desde «Pedidos» → «Cobrar saldo».

**Zonas de entrega**
1. Abra «Sistema» → «Envíos» → pestaña «Zonas» → «Nueva zona».
2. Escriba el código postal y elija el tipo: «Envío gratis», «Con cargo», «Solo paquetería» o «Sin entrega».
3. Escriba el cargo y los días de entrega, y pulse «Crear zona».
4. Para cambiar una zona, use «⋮» → «Editar». Para dejar de usarla, «Desactivar…».

**Zonas que pide el chatbot**
1. Abra «Sistema» → «Validaciones de zona». Verá los códigos postales nuevos y cuántos clientes esperan.
2. Abra uno, elija «Envío gratis», «Con cargo», «Solo paquetería» o «No entregar», y pulse «Guardar decisión».
3. El chatbot le contesta al cliente por WhatsApp.

**Apoyo de envío (lo que la tienda paga del envío)**
1. Abra «Sistema» → «Envíos» → «Apoyo de envío» → «Configuración».
2. Pulse «Agregar regla». Por ejemplo: $120 por cada pieza de más de $500, o envío gratis desde $1,500.
3. A la derecha, use «Prueba con un pedido» para ver cuánto apoyo daría.
4. Pulse «Publicar versión N…» y confirme. Solo los pedidos nuevos usan la versión nueva.
5. Si aplican varias reglas, se da la más alta. El apoyo nunca pasa del costo del envío.
6. En el pedido, el cliente ve «Apoyo de envío», «Cobro de envío al cliente» y «Te faltan $X para envío gratis». «Por qué este cobro» explica la regla.
7. La pestaña «Reporte» muestra el apoyo dado por día, canal o regla.

**Ajustar el cobro de envío de un pedido (gerente)**
1. En el resumen, toque el lápiz de «Cobro de envío al cliente».
2. Elija «Envío gratis», «Apoyo en porcentaje», «Apoyo en monto», «Cobrar un monto fijo» o «Volver al predeterminado».
3. Elija el motivo (por ejemplo «Cliente frecuente») y pulse «Guardar ajuste».

**Configuración de envíos**
En «Sistema» → «Envíos» están las pestañas:
- «Cajas»: las cajas de empaque con sus medidas.
- «Origen»: dirección, teléfono, correo y RFC desde donde salen los paquetes.
- «Horario»: horario de la sucursal, por día y con turnos partidos.
- «Proveedores»: estado de cada paquetería y su saldo («Revisar conexión»).

### Quién puede hacerlo

- **Crear pedidos:** quien puede vender (cajero o vendedor).
- **Comprar y cancelar guías, pedir recolección:** quien tenga el permiso de guías de envío.
- **Ajustar el cobro de envío y cambiar el paquete:** el gerente.
- **Crear rutas:** el encargado o gerente.
- **Repartidor:** solo ve sus rutas y marca entregas.
- **Zonas, apoyo de envío y configuración:** cada uno tiene su propio permiso, normalmente del gerente.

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

---

## 12. Colaboradores (Recursos Humanos)

### Para qué sirve

Lleva el expediente de cada persona que trabaja en la sucursal: datos personales, puesto, jefe, sueldo, documentos con su vencimiento, contactos de emergencia, vacaciones y permisos.

### Cómo se conecta

- Un **colaborador** no es lo mismo que un **usuario**. El colaborador es el expediente laboral. El usuario es la cuenta para entrar al sistema.
- Cada sucursal tiene su propio equipo.
- Los documentos que vencen pronto aparecen juntos en una sola pantalla para no olvidarlos.
- Las vacaciones y permisos que se piden llegan a una pantalla de aprobación.

### Qué se puede hacer

- Dar de alta a un colaborador y buscarlo en la lista.
- Completar su ficha: datos personales, puesto, horario, jefe directo.
- Registrar contactos de emergencia.
- Registrar cambios de sueldo y de puesto, con su historial.
- Subir documentos (contrato, identificación, certificados) con fecha de vencimiento.
- Ver el organigrama: a quién reporta y quién le reporta.
- Guardar el currículum.
- Pedir, aprobar o rechazar vacaciones y permisos, y ver el saldo de vacaciones.
- Dar de baja y reactivar a un colaborador.

### Cómo hacerlo

**Dar de alta a un colaborador**
1. En el menú, abra «RR.HH.» → «Colaboradores» → «Nuevo colaborador».
2. Llene «Número de empleado», «Nombre(s)», «Apellido(s)» y «Fecha de ingreso».
3. Si quiere, agregue correo, teléfono, «Tipo de contrato», «Modalidad», «Cargo / Puesto», «Departamento», «Días de vacaciones anuales» y «Jefe directo».
4. Pulse «Crear colaborador». Aparece «Colaborador creado exitosamente».

**Buscar y filtrar**
1. En «Buscar colaborador…», escriba el nombre, el apellido o el correo.
2. Use «Estado» para ver «Todos», «Activos» o «Bajas».
3. Con «Columnas» elija qué columnas ver.

**Completar la ficha**
1. Toque el nombre del colaborador para abrir su ficha.
2. Recorra las pestañas: «Resumen», «Personal», «Laboral», «Compensación», «Organigrama», «Documentos», «Ausencias» y «CV».
3. Pulse «Editar perfil» para agregar fecha de nacimiento, identificación, domicilio, horario, responsabilidades o jefe directo. Pulse «Guardar cambios».

**Agregar un contacto de emergencia**
1. En la ficha, pestaña «Personal» → «Contactos de emergencia» → «Agregar».
2. Escriba nombre, relación y teléfono (y correo si quiere).
3. Pulse «Agregar».

**Registrar un aumento de sueldo**
1. En la ficha, pestaña «Compensación» → «Nuevo ajuste».
2. Escriba monto, fecha de vigencia y motivo.
3. Pulse «Registrar ajuste». El nuevo sueldo aparece como «Sueldo actual» y queda en el historial.

**Registrar un cambio de puesto**
1. «Compensación» → «Historial de posiciones» → «Nuevo».
2. Escriba nuevo puesto, departamento, fecha y motivo.
3. Pulse «Registrar cambio».

**Subir un documento**
1. En la ficha, pestaña «Documentos» → «Subir».
2. Elija el archivo (PDF, Word o imagen) y la «Categoría» (Contrato, Identificación, Médico, Certificado…).
3. Si el documento vence, ponga la fecha de vencimiento.
4. Pulse «Subir documento».

**Revisar documentos por vencer**
1. Abra «RR.HH.» → «Documentos por vencer».
2. Elija la ventana: 30, 60 o 90 días. También salen los ya vencidos.
3. Busque por documento o colaborador.

**Pedir y aprobar vacaciones o permisos**
1. En la ficha, pestaña «Ausencias» → «Solicitar ausencia».
2. Elija «Tipo» (Vacaciones, Enfermedad, Personal, Sin goce de sueldo), «Fecha inicio» y «Fecha fin». Agregue el motivo si quiere.
3. Pulse «Solicitar». La solicitud queda «Pendiente».
4. Para aprobar, abra «RR.HH.» → «Validaciones pendientes».
5. En la fila, pulse «⋮» → «Aprobar…» o «Rechazar…», agregue notas si quiere y pulse «Confirmar».
6. El cuadro «Saldo de vacaciones» se actualiza (Asignadas, Usadas, Pendientes, Disponibles).

**Dar de baja y reactivar**
1. En la lista, pulse «⋮» del colaborador → «Dar de baja…».
2. Escriba «Fecha de baja» y «Motivo de la baja» y pulse «Dar de baja».
3. Para regresarlo: «⋮» → «Reactivar…» → «Reactivar».

### Quién puede hacerlo

- Depende del rol, por partes. Ver la lista y la ficha es un permiso. Ver sueldos es otro. Documentos, contactos de emergencia, ausencias y datos médicos tienen cada uno su propio permiso.
- Quien solo tiene permiso de consulta ve la información pero no los botones para crear, editar o aprobar.
- El gerente («Manager») tiene todo Recursos Humanos.
- Por privacidad, el motivo de una ausencia por enfermedad solo lo ve quien tiene permiso de datos médicos.

---

## 13. Tablero de ventas («Resumen»)

### Para qué sirve

Muestra en una sola pantalla cuánto vendió la sucursal, cómo fue cada día y qué está pendiente de cobrar o de devolver. Es la pantalla del dueño o encargado.

### Cómo se conecta

- Toma las ventas y pedidos confirmados en el punto de venta.
- Muestra la deuda de clientes que compraron a crédito.
- Muestra los reembolsos por devolver y los ya devueltos.
- Cambia según la sucursal elegida arriba a la izquierda.

### Qué se puede hacer

- Ver las **ventas netas** del periodo, en grande, con una curva de los días.
- Ver cinco tarjetas: «Ventas brutas», «Cobrado», «Deuda pendiente», «Cantidad de ventas» y «Ticket promedio».
- Ver los reembolsos aparte: «Reembolsos liquidados» y «Obligaciones de reembolso pendientes».
- Ver la «Tendencia diaria» de cualquiera de esas cifras, también como tabla.
- Ver tres listas rápidas: «Ventas recientes», «Ventas con deuda» y «Reembolsos pendientes».
- Cambiar el periodo o elegir fechas a la medida.

Todos los importes están en pesos mexicanos y en hora de la Ciudad de México.

### Cómo hacerlo

**Ver el tablero**
1. En el menú, toque «Resumen». Se abre en «Este mes».
2. Cambie el periodo con «Hoy», «Últimos 7 días», «Este mes» o «Mes anterior».

**Elegir fechas a la medida**
1. Toque el botón del calendario.
2. Elija «Desde» y «Hasta».
3. Tome en cuenta que el día «Hasta» no se incluye. Para ver solo el 1 de diciembre, ponga «Desde» 1 de diciembre y «Hasta» 2 de diciembre.

**Ver la tendencia de una cifra**
1. En «Tendencia diaria», toque la cifra que quiere ver (por ejemplo «Cantidad de ventas»).
2. Para ver los números exactos, toque «Ver datos en tabla».

**Revisar pendientes**
1. Baje a las listas «Ventas con deuda» y «Reembolsos pendientes».
2. Estas listas muestran todo lo pendiente, de cualquier fecha.
3. Toque una venta para abrirla.

**Ver otra sucursal**
1. Arriba a la izquierda, cambie de sucursal.
2. El tablero se actualiza solo.

### Quién puede hacerlo

- Quien tenga el permiso de ver el tablero. Hoy lo tiene el dueño («Super Admin»).
- Se le puede dar a cualquier rol desde «Admin» → «Roles» → «Permisos».
- Las listas rápidas solo aparecen si la persona además puede ver ventas o reembolsos.

---

## 14. Administración y configuración del negocio

### Para qué sirve

Es el «cuarto de control». Aquí se decide quién trabaja en cada sucursal, con qué formas de pago se cobra, a qué cuenta transfieren los clientes, quién recibe avisos por correo, qué ven los clientes en la tienda en línea y cuándo un precio rebajado necesita el visto bueno de un gerente.

### Cómo se conecta

- **Métodos de cobro:** son los que el cajero ve al cobrar.
- **Datos bancarios:** son las cuentas que el chatbot envía a los clientes que quieren pagar por transferencia.
- **Notificaciones:** deciden quién del equipo recibe avisos por correo.
- **Punto de venta:** el límite de rebaja decide cuándo se pide el PIN del gerente en la caja.
- **Catálogo en línea:** decide si la tienda en línea está visible, qué precios muestra y cómo informa las existencias.
- **Sucursales:** cada sucursal tiene sus propias ventas, caja, tienda en línea, métodos de cobro, cuentas y roles.

### Qué se puede hacer

- Crear sucursales y decidir quién trabaja en cada una y con qué rol.
- Ver el reporte de ventas de cada vendedor y descargarlo en PDF.
- Guardar las cuentas bancarias para transferencias.
- Crear las formas de pago que aparecen en la caja.
- Elegir qué avisos se mandan por correo y a quién.
- Poner el límite de rebaja que pide autorización del gerente.
- Publicar la tienda en línea, elegir sus precios y cómo muestra las existencias.

### Cómo hacerlo

**Crear una sucursal**
1. En el menú, abra «Admin» → «Sucursales» → «Crear sucursal».
2. Escriba el «Nombre». El «Slug» (nombre corto que va en la dirección de la tienda en línea, por ejemplo «centro») se llena solo.
3. Agregue «Dirección» y «Teléfono» y pulse «Crear sucursal».

**Agregar personal a una sucursal**
1. En la fila de la sucursal, pulse «⋮» → «Gestionar miembros».
2. Pulse «Agregar miembro», elija el «Usuario» y el «Rol», y pulse «Agregar miembro».
3. Para cambiarle el rol: «⋮» → «Editar rol».
4. Para quitarlo de la sucursal: «⋮» → «Eliminar miembro…». La persona conserva sus otras sucursales.

**Ver cuánto vendió un vendedor**
1. Abra «Admin» → «Usuarios».
2. En la fila de la persona, pulse «⋮» → «Ver reporte de ventas».
3. Elija «Hoy», «Últimos 7 días», «Este mes», «Mes anterior» o un rango de fechas.
4. Verá número de ventas, «Ventas netas», «Cobrado», «Saldo pendiente», «Ticket promedio», una gráfica por día y los productos más vendidos.
5. Pulse «Descargar PDF» para imprimirlo.

**Agregar una cuenta bancaria**
1. Abra «Admin» → «Datos bancarios» → «Crear cuenta».
2. Llene «Banco», «Beneficiario», «CLABE» (18 dígitos) y «Número de cuenta».
3. Pulse «Crear cuenta». Queda «Activa» y el chatbot ya puede enviarla a los clientes.
4. Revise la CLABE dos veces antes de guardar.
5. Para corregirla: «⋮» → «Editar».

**Crear una forma de pago**
1. Abra «Admin» → «Métodos de cobro» → «Crear método».
2. Escriba el «Nombre» (por ejemplo «Tarjeta · Terminal en caja»).
3. Elija la «Categoría»: Efectivo, Tarjeta de crédito, Tarjeta de débito o Transferencia.
4. Si quiere, escriba un «Subtítulo». Aparece debajo del nombre al cobrar.
5. Pulse «Crear método». Aparece en la siguiente venta que se cobre.
6. Para dejar de usarlo: «⋮» → «Editar» → apague «Estado». Para volver a usarlo, enciéndalo.

**Elegir los avisos por correo**
1. Abra «Sistema» → «Notificaciones».
2. Encienda «Notificaciones por correo» (el interruptor general).
3. En «Usuarios a notificar», toque a cada persona que debe recibir los avisos.
4. En «Acciones a notificar», encienda los avisos que quiera:
   - «Punto de venta · Bajo inventario»: un producto bajó de su mínimo.
   - «Recursos humanos · Solicitud de validación»: alguien pidió días libres.
   - «Entregas · Próxima parada»: avisa al cliente que su paquete está por llegar.
   - «Promociones · Vencimiento próximo»: una promoción vence en 7 días.
   - «Promociones · Cerca del límite»: una promoción llegó al 80 % de su cupo.
5. Arriba verá un resumen, por ejemplo «Se envían 4 avisos por correo a 2 usuarios».
6. Pulse «Guardar cambios».

**Poner el límite de rebaja del punto de venta**
1. Abra «Sistema» → «Punto de venta».
2. En «Pedir gerente si el precio baja más de», escriba un número del 1 al 99 (por ejemplo 10).
3. Pulse «Guardar». Arriba se confirma la regla.
4. Desde ahora, si un cajero baja un precio más de ese porcentaje, la caja pide «Autorización de gerente».
5. Elegir otra lista de precios (por ejemplo «Mayoreo») nunca pide autorización.
6. Cada gerente debe crear su PIN en «Mi perfil». Los que no lo tienen aparecen con «Sin PIN».

**Configurar la tienda en línea**
1. Abra «Sistema» → «Catálogo online».
2. En «Publicación», encienda «Catálogo publicado» para que la tienda sea visible. Debajo dice si está visible.
3. Si quiere, encienda «Mostrar solo productos con ficha publicada».
4. En «Precios que ve el público», encienda «Pública» en cada lista que los clientes pueden ver y marque la «Predeterminada».
5. En «Stock en el catálogo», elija cómo se informan las existencias:
   - «Estado detallado»: «Disponible», «Pocas piezas» o «Agotado».
   - «Solo disponibilidad»: «Disponible» o «Agotado».
   - «Mostrar cantidad fija»: muestra siempre la cantidad que usted escriba.
   - «No mostrar stock»: no dice nada de existencias.
6. Pulse «Guardar» y confirme.
7. Los clientes ven los cambios uno o varios minutos después.

### Quién puede hacerlo

- **Sucursales y usuarios:** el dueño («Super Admin»).
- **Datos bancarios, métodos de cobro, notificaciones, punto de venta y catálogo en línea:** el gerente («Manager») y el dueño.
- Quien solo tiene permiso de consulta ve la configuración sin poder cambiarla.

---

## 15. Chatbot de WhatsApp y solicitudes al equipo

### Para qué sirve

El chatbot platica con los clientes por WhatsApp. Contesta solo lo que puede: precios, existencias, horarios y pedidos. Cuando algo necesita a una persona, deja una **solicitud** en el sistema y el equipo la atiende desde la pantalla de solicitudes.

### Cómo se conecta

- **Productos y precios:** el chatbot usa los mismos productos, precios y existencias del sistema.
- **Promociones:** ofrece las promociones marcadas como «Disponible para el chatbot (WhatsApp)».
- **Datos bancarios:** envía las cuentas activas al cliente que quiere pagar por transferencia.
- **Envíos:** usa las mismas zonas y el mismo apoyo de envío. Si no conoce un código postal, pide al equipo decidir la zona.
- **Ventas:** puede crear apartados para pagar en tienda, y el equipo confirma comprobantes de transferencia.
- **Pedidos por reposición:** anota a los clientes que esperan un producto agotado.
- **Clientes:** el cliente que escribe puede quedar registrado con sus mascotas.
- **Campana de avisos:** el equipo recibe aviso de las solicitudes nuevas y por vencer.

### Tipos de solicitud que llegan al equipo

| Tipo (como aparece en pantalla) | Qué significa |
|---|---|
| Reposición | Un cliente pide un producto agotado y quiere saber cuándo vuelve. |
| Caducidad | Se consulta la fecha de caducidad de un producto. |
| Zona de entrega | El cliente quiere envío a un código postal que todavía no tiene zona. |
| Comprobante | El cliente mandó el comprobante de una transferencia y hay que confirmarlo. |
| Hablar con una persona | El cliente pide atención humana, ahora o a una hora agendada. |
| Queja | Una queja que requiere seguimiento. |
| Pregunta del bot | Una pregunta que el chatbot no supo contestar. |
| Descuento | El cliente pide un descuento. |
| Revisión de cobro de envío | El chatbot pide a una persona aprobar el cobro de envío de un pedido. |

Cada solicitud tiene un folio (por ejemplo «S-000016») y un tiempo para atenderla. Ese reloj solo corre dentro del horario de atención del chatbot.

### Qué se puede hacer

- Ver todas las solicitudes en una bandeja, con lo más urgente primero.
- Filtrar por «Mías», «Sin responsable», «Vencidas» y «Ventana por cerrar».
- Abrir una solicitud y ver el cliente, lo que necesita, la conversación y el historial.
- Tomar, responder, resolver, pasar a otra persona o reagendar una solicitud.
- Configurar el horario de atención, las fechas cerradas y los plazos de cada tipo.
- Configurar la plantilla de WhatsApp y las conversaciones agendadas.
- Revisar los pedidos por reposición.

### Cómo hacerlo

**Revisar la bandeja de solicitudes**
1. En el menú, abra «Chatbot» → «Solicitudes».
2. Arriba verá el resumen, por ejemplo «18 abiertas · 18 nuevas · 0 en atención».
3. Use las pestañas «Abiertas», «Agendadas», «Resueltas · 7 días», «Canceladas · 7 días» e «Historial».
4. Pulse «Vencidas» para ver lo urgente o «Sin responsable» para ver lo que nadie ha tomado.
5. Busque en «Folio o nombre del cliente».
6. El color de cada solicitud indica su tiempo: a tiempo, pasó la mitad, cerca de vencer, vencida, en pausa o agendada.

**Abrir una solicitud**
1. Pulse una fila.
2. Verá el «Cliente», «Qué necesita el cliente» (el resumen del chatbot) y los datos según el tipo (producto, código postal o comprobante).
3. Verá la «Conversación» entre el cliente y el chatbot, si su rol lo permite.
4. Verá el «Tiempo límite» y el «Historial de la solicitud».
5. En «Qué hacer» aparecen solo los botones que esa solicitud y su rol permiten.
6. Casi todos esos botones le escriben al cliente por WhatsApp. En una demostración, úselos solo con un número de prueba.

**Revisar los pedidos por reposición**
1. Abra «POS» → «Pedidos por reposición».
2. Use las pestañas «En espera», «Apartados», «Confirmados», «Vencidos» y «Cancelados».
3. En «En espera» verá el lugar de cada cliente en la fila.
4. Cuando llega mercancía, el sistema aparta las piezas por orden de llegada. El cliente tiene 24 horas para confirmar.
5. Toque el folio para ver el detalle, con el teléfono del cliente para llamarle.
6. Para cancelar un pedido, pulse «Cancelar pedido» y escriba un motivo amable. El cliente lo recibe por WhatsApp.

### Atención del chatbot

Se abre en «Sistema» → «Atención del chatbot». Es **por sucursal** y tiene cinco pestañas: «Horario», «Fechas cerradas», «Plazos», «Ventana y plantilla» y «Agendadas». Al cambiar algo, abajo aparece «N cambios sin guardar». Pulse siempre «Guardar cambios» antes de salir.

**Horario: cuándo atiende el equipo**

Son los días y horas en que el equipo atiende las solicitudes del chatbot. Fuera de ese horario, el reloj de las solicitudes se pausa y la solicitud dice «En pausa · se reanuda…». Este horario es solo del chatbot; el horario para recoger en tienda está en «Sistema» → «Envíos» → «Horario».

**Mensaje fuera de horario:** si un cliente escribe cuando el equipo no atiende, el chatbot le contesta con el horario real. Por ejemplo: «En este momento estamos fuera de horario. Volvemos a atender el lunes a las 9:00 a. m.; ya dejé su solicitud y le escriben en cuanto abramos.»

1. Abra la pestaña «Horario».
2. Encienda o apague cada día («Abierto» / «Cerrado»).
3. Haga clic en la hora y escriba. El campo se ilumina mientras lo edita.
4. Para cortar el día (por ejemplo, la comida), use «Agregar horario». Para repetir un día en otros, use «Copiar a…».
5. Para empezar con el horario de la tienda, pulse «Copiar horario de recolección».
6. A la derecha, el «Resumen» dice si está abierto ahora, la próxima fecha cerrada y cuántas horas a la semana se atiende.
7. Pulse «Guardar cambios».

**Fechas cerradas: días sin atención**
1. Abra la pestaña «Fechas cerradas».
2. En «Nueva fecha cerrada», elija el día y pulse «Agregar fecha».
3. Si quiere, escriba un motivo, por ejemplo «Navidad».
4. Las fechas pasadas se quitan juntas con «Quitar N pasadas».
5. Pulse «Guardar cambios». Ese día el reloj de las solicitudes se pausa completo.

**Plazos: cuánto tiempo hay para cada solicitud**

Cada tipo tiene dos plazos: «Atender en» (que alguien la tome) y «Resolver en» (cerrarla). Solo cuentan las horas de atención. Por ejemplo: una reposición, 1 hora para tomarla y 4 horas para resolverla. Un comprobante vence al cierre del día en que llega.

1. Abra la pestaña «Plazos».
2. En cada tipo, escriba el número y elija «min» o «h».
3. Pulse «Guardar cambios». Las solicitudes abiertas se recalculan.

**Ventana de 24 horas de WhatsApp y plantilla**

WhatsApp permite escribirle gratis a un cliente durante 24 horas desde su último mensaje. Después, solo se le puede escribir con una **plantilla** aprobada por WhatsApp, y eso tiene un costo para el negocio.

1. Abra la pestaña «Ventana y plantilla».
2. En «Avisar antes de que se cierre la ventana de WhatsApp», elija con cuánta anticipación una solicitud entra al filtro «Ventana por cerrar».
3. En «Plantilla de WhatsApp», escriba el nombre de la plantilla aprobada y su idioma. Con la plantilla puesta, en las solicitudes aparece el botón «Enviar plantilla».
4. En «Texto de costo al enviar una plantilla», escriba la advertencia que verá el equipo antes de enviarla.
5. En «Espera al tomar una conversación en vivo», elija cuántos segundos espera el chatbot antes de dejar la plática a la persona.
6. Pulse «Guardar cambios».

**Conversaciones agendadas**

El cliente puede pedir que una persona lo atienda a una hora que elige entre las que el chatbot le ofrece.

1. Abra la pestaña «Agendadas».
2. Encienda «Permitir conversaciones agendadas».
3. Elija la «Duración de cada horario (min)», cuántos «Horarios que se ofrecen» al cliente y el «Máximo por horario».
4. Pulse «Guardar cambios».
5. Si después cierra un día y una cita ya no cabe, la solicitud queda «Por reagendar». Alguien debe elegir otra hora con «Reagendar…» desde la solicitud.

**Copiar la configuración a otras sucursales**
1. Guarde primero los cambios.
2. Pulse «Aplicar a todas mis sucursales». Antes de confirmar, el sistema muestra a qué sucursales llegaría.
3. Se copian horario, fechas cerradas, plazos y agendadas. La plantilla y su idioma se quedan por sucursal.

### Quién puede hacerlo

- **Ver solicitudes:** ver la bandeja y el detalle.
- **Atender solicitudes:** tomar, responder, resolver y reagendar.
- **Asignar solicitudes:** pasar una solicitud a otra persona.
- **Ver conversaciones:** leer lo que se escribieron el cliente y el chatbot.
- **Ver el teléfono completo:** sin este permiso, el teléfono se ve oculto («55 **** 4444»).
- **Configurar la atención del chatbot:** en una sucursal, o en todas con «Aplicar a todas mis sucursales».
- El cajero puede atender solicitudes. El gerente puede cancelar pedidos por reposición.
- Quien solo puede ver la configuración encuentra el aviso «Solo lectura».

---

## 16. Tienda en línea

### Para qué sirve

Cualquier persona, sin crear cuenta, puede ver los productos de una sucursal desde su celular o computadora: presentaciones, precio y si hay existencias. Desde ahí puede pedir por WhatsApp.

### Cómo se conecta

- **Productos:** solo salen los productos con «Incluir en catálogo en línea» encendido, con su foto principal. Si un producto tiene el precio oculto, dice «Consultar precio».
- **Ficha para la tienda en línea:** si está encendido «Mostrar solo productos con ficha publicada», la tienda usa el título y la descripción de la ficha publicada.
- **Configuración:** en «Sistema» → «Catálogo online» se publica la tienda, se eligen las listas de precios que ve el público y cómo se informan las existencias.
- **Inventario:** lo que se vende en la tienda física cambia la disponibilidad en la tienda en línea.
- **Chatbot:** el botón de WhatsApp abre la plática con el chatbot con el producto ya escrito.
- **Sucursales:** cada sucursal tiene su propia tienda en línea, con su propia dirección.

### Qué se puede hacer (como cliente)

- Elegir la sucursal.
- Buscar productos o marcas.
- Filtrar por categoría y ordenar por novedades o precio.
- Cambiar la lista de precios (por ejemplo «Mayoreo»), si la tienda la ofrece.
- Ver el detalle del producto: fotos grandes, precio, disponibilidad y presentaciones.
- Ver los datos de la sucursal: dirección, horario de hoy, recoger en sucursal y envío a domicilio.
- Compartir el enlace de un producto.
- Pedir o preguntar por WhatsApp.

### Cómo hacerlo

**Entrar y elegir sucursal**
1. Abra la dirección de la tienda en línea.
2. Arriba a la derecha, en «Sucursal · Elegir sucursal», elija la sucursal.
3. Si una sucursal todavía no publica su tienda, verá «Esta sucursal aún no publica su catálogo» y podrá elegir otra.

**Buscar y filtrar**
1. Escriba en «Buscar productos o marcas» y pulse «Buscar». Por ejemplo: «croqueta» o «Royal».
2. Use el botón «Categorías» o la lista «Filtrar por» → «Categoría» de la izquierda. «Ver más» muestra todas.
3. En el celular, abra «Filtros» y confirme con «Ver N productos».
4. En «Ordenar por», elija «Novedades», «Precio menor» o «Precio mayor».
5. En «Precios», elija la lista. Solo aparecen los productos con precio en esa lista.
6. Abajo cambie de página con «Anterior», los números y «Siguiente».

**Ver un producto**
1. Pulse «Ver detalle», o «Elegir presentación» si tiene varias.
2. Verá las fotos. Con «Ampliar imagen» las ve en grande.
3. Verá el precio en pesos, o «Consultar precio».
4. Verá la disponibilidad: «Disponible», «Pocas piezas» o «Agotado».
5. Elija la presentación. Cada una muestra su precio y disponibilidad.
6. Abajo verá la dirección de la sucursal, «Abierto hoy …», «Recoger en sucursal» y «Envío a domicilio · Según tu zona».
7. Pulse «Compartir» para copiar el enlace del producto. Aparece «Enlace copiado».
8. Pulse «Volver al catálogo» para regresar a la lista.

**Pedir por WhatsApp**
1. Cuando la sucursal tiene su número de WhatsApp capturado, el producto muestra «Pedir por WhatsApp» (o «Preguntar por WhatsApp» si está agotado).
2. Al pulsarlo, se abre WhatsApp con el mensaje ya escrito, por ejemplo «Hola, quiero Croqueta … · Sucursal Centro», y el enlace del producto.
3. El chatbot recibe el mensaje y sigue la atención.
4. Al pie de la página también está «Pedidos y dudas por WhatsApp».

**Cómo prepararla desde el sistema de la tienda**
1. En cada producto, encienda «Incluir en catálogo en línea» y suba al menos una foto.
2. Si quiere, escriba y publique la ficha del producto en la pestaña «Contenido».
3. En «Sistema» → «Catálogo online», encienda «Catálogo publicado», elija las listas de precios públicas y cómo se muestran las existencias.
4. Pulse «Guardar». Los clientes verán los cambios en uno o varios minutos.

### Quién puede hacerlo

- **Ver la tienda en línea:** cualquier persona, sin cuenta.
- **Configurar la tienda en línea:** el gerente y el dueño.
- **Escribir y publicar fichas de producto:** el dueño, o quien reciba esos permisos.

---

## 17. Preguntas frecuentes

**¿Tengo que capturar los productos dos veces, una para la tienda y otra para la tienda en línea?**
No. Se dan de alta una sola vez. Con el interruptor «Incluir en catálogo en línea» aparecen también en la tienda en línea y el chatbot los conoce.

**Si vendo en mostrador, ¿se actualiza la tienda en línea?**
Sí. Cada venta baja las existencias, y la tienda en línea muestra la disponibilidad actualizada en unos minutos.

**¿Puedo tener varias sucursales?**
Sí. Cada sucursal tiene su inventario, su caja, sus ventas, su equipo y su tienda en línea. El dueño puede ver todas y cambiar de una a otra sin salir.

**¿Cada empleado ve todo?**
No. Cada persona tiene su usuario y su rol. Un cajero ve lo de la caja, un repartidor solo sus rutas. El dueño decide qué permisos tiene cada rol.

**¿Qué pasa si un cajero quiere hacer un descuento muy grande?**
Si baja el precio más del límite que usted fije (por ejemplo 10 %), la caja pide el PIN de un gerente. Queda registrado quién autorizó y por qué.

**¿Puedo cobrar con varias formas de pago en la misma venta?**
Sí. Por ejemplo, una parte con tarjeta y otra en efectivo. El sistema calcula el cambio.

**¿Puedo vender a crédito?**
Sí, a clientes registrados. Se cobra una parte y el resto queda como deuda con fecha de vencimiento. Después se cobra desde la ficha del cliente con «Cobrar todo».

**¿Cómo sé si falta o sobra dinero en la caja?**
El cajero cuenta a ciegas, sin ver lo esperado. Después el sistema muestra la diferencia. Otra persona verifica y un supervisor cierra. Todo queda en el corte de caja con PDF.

**¿Qué hace el chatbot cuando no sabe contestar?**
Deja una solicitud para el equipo. La campana avisa, y el equipo la atiende desde «Chatbot» → «Solicitudes».

**¿Qué pasa si un cliente escribe de noche?**
El chatbot le contesta que están fuera de horario y le dice cuándo vuelven a atender. Su solicitud queda guardada y el reloj se pausa hasta que el equipo abre.

**¿Por qué a veces no se le puede escribir gratis a un cliente por WhatsApp?**
WhatsApp permite escribir gratis solo durante 24 horas desde el último mensaje del cliente. Después hay que usar una plantilla aprobada, que tiene costo. La bandeja avisa cuando esa ventana está por cerrarse.

**¿Puedo enviar por paquetería desde el sistema?**
Sí. El sistema compara precios de las paqueterías conectadas, compra la guía, la imprime y da el número de rastreo. También se puede pedir recolección.

**¿Cómo funciona el envío gratis?**
Usted define reglas, por ejemplo «envío gratis desde $1,500». El sistema calcula solo cuánto paga la tienda y cuánto el cliente, y le muestra al cliente cuánto le falta para el envío gratis.

**¿Qué pasa si un cliente quiere un producto agotado?**
El chatbot lo anota en una fila de espera. Cuando llega mercancía, el sistema aparta las piezas por orden de llegada y el cliente tiene 24 horas para confirmar.

**¿Puedo llevar el control de mis empleados?**
Sí. En «RR.HH.» se lleva el expediente de cada colaborador: datos, puesto, sueldo, documentos con vencimiento, vacaciones y permisos.

---

## 18. Glosario

- **Apartado:** producto reservado para un cliente, que paga al recogerlo antes de una fecha límite.
- **Apoyo de envío:** la parte del costo del envío que paga la tienda. El cliente paga el resto.
- **Chatbot:** el asistente automático que platica con los clientes por WhatsApp.
- **Corte de caja:** el comprobante final de un turno, con folio y PDF.
- **Cotización:** presupuesto formal para el cliente, que después se puede convertir en venta.
- **Existencias (stock):** cuántas piezas hay de un producto en la sucursal.
- **Ficha del producto (contenido):** el título y la descripción con que se presenta un producto en la tienda en línea.
- **Folio:** el número único de una venta, cotización, pedido o solicitud (por ejemplo «C-202612-000001»).
- **Guía:** la etiqueta de la paquetería que va pegada al paquete, con su número de rastreo.
- **Kárdex:** el historial de entradas y salidas de piezas de un producto.
- **Lista de precios:** un juego de precios, por ejemplo «PUBLICO», «Mayoreo» o «Empleados».
- **Pedido:** una venta que se entrega después, por paquetería, reparto propio o para recoger en tienda.
- **Pedido por reposición:** la fila de espera de clientes que quieren un producto agotado.
- **Permiso:** una acción concreta que alguien puede hacer, por ejemplo «Registrar ventas».
- **PIN de autorización:** número personal de 4 a 6 dígitos con que un gerente aprueba rebajas grandes.
- **Plantilla de WhatsApp:** mensaje aprobado por WhatsApp para escribirle a un cliente después de 24 horas. Tiene costo.
- **Presentación (variante):** una versión de un producto, por ejemplo talla, color, sabor o tamaño.
- **Promoción:** un descuento que el sistema aplica solo o que el cajero elige.
- **Reembolso:** el dinero que se le devuelve al cliente cuando se cancela una venta pagada.
- **Rol:** un paquete de permisos con un nombre, por ejemplo «Cajero» o «Gerente».
- **Ruta de entrega:** la lista ordenada de pedidos que lleva un repartidor.
- **Solicitud:** un asunto que el chatbot pasa al equipo porque necesita a una persona.
- **Sucursal:** cada tienda física del negocio, con su propio inventario, caja y equipo.
- **Tienda en línea:** el catálogo que ven los clientes desde internet, sin crear cuenta.
- **Zona de entrega:** cómo se atiende un código postal: envío gratis, con cargo, solo paquetería o sin entrega.
