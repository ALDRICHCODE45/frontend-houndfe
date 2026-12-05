# Guía · Administración y ajustes del negocio

Esta parte del sistema es el «cuarto de control» del negocio. Aquí se decide quién trabaja en cada sucursal y qué puede hacer, con qué formas de pago se cobra, a qué cuenta transfieren los clientes, quién recibe avisos por correo, qué ven los clientes en la tienda en línea y cuándo un precio rebajado necesita el visto bueno de un gerente.

Casi todo esto lo maneja el dueño o un administrador. Lo que se decide aquí cambia lo que ven los cajeros en la pantalla de venta, lo que el bot de WhatsApp le dice a los clientes y lo que aparece en la tienda en línea.

---

## Usuarios

**Para qué sirve**: dar acceso al sistema a cada persona del equipo, con su correo y contraseña, y decidir qué puede hacer mediante uno o varios **roles** (Cajero, Gerente, Repartidor…). También permite ver el **reporte de ventas de cada vendedor**.

**Cómo se conecta**: el rol decide qué pantallas ve la persona (por ejemplo, un cajero entra directo a Ventas). El nombre del usuario aparece como vendedor en cada venta y en su reporte. Los usuarios también son los que se pueden elegir para recibir avisos por correo.

**Quién puede**: quien tenga los permisos de usuarios (en la práctica, el Super Admin; el rol Gerente de fábrica no los tiene).

### Cómo dar de alta a una persona
1. Menú **Admin → Usuarios**.
2. Pulsa **Crear usuario**.
3. Llena **Nombre**, **Correo electrónico** y **Contraseña** (mínimo 8 caracteres) y elige un **Rol**.
4. Pulsa **Crear usuario**. La persona aparece en la lista como «Activo» y ya puede entrar con ese correo y contraseña.

> Al crear se elige un solo rol. Para darle un segundo rol, usa **Editar** después.

### Cómo cambiar nombre, correo o roles
1. En la fila de la persona, abre el menú **⋮ → Editar**.
2. Cambia **Nombre**, **Correo electrónico** o **Roles** (puedes elegir varios: la persona recibe la suma de los permisos).
3. Pulsa **Guardar cambios**.

### Cómo dar de baja a una persona
1. **⋮ → Eliminar…** y confirma con **Eliminar**.
2. La persona queda como «Inactivo» y ya no puede entrar. Sus ventas y su historial se conservan.

### Cómo ver cuánto vendió alguien
1. **⋮ → Ver reporte de ventas**.
2. Elige **Hoy**, **Últimos 7 días**, **Este mes**, **Mes anterior** o un rango en el calendario.
3. Verás: número de ventas, **Ventas netas**, **Cobrado**, **Saldo pendiente** (lo que le deben), **Ticket promedio**, una gráfica por día, los productos más vendidos y la lista de ventas (las canceladas salen aparte y no suman).
4. **Descargar PDF** genera el reporte para imprimir.

> El reporte cuenta las ventas del vendedor **asignado hoy** a cada venta: si se cambia el vendedor de una venta antigua, el reporte de ese periodo también cambia.

### Buscar
Escribe parte del nombre o del correo en el buscador de la lista.

---

## Sucursales y miembros

**Para qué sirve**: dar de alta las sucursales del negocio (nombre, dirección, teléfono) y decidir **quién trabaja en cada una** y con qué rol.

**Cómo se conecta**: cada sucursal tiene sus propias ventas, caja, catálogo en línea, métodos de cobro, cuentas bancarias y roles. Una persona puede trabajar en varias sucursales. Al entrar elige en cuál, y puede cambiar desde el selector de sucursal del menú lateral.

**Quién puede**: solo el **Super Admin**.

### Cómo crear una sucursal
1. Menú **Admin → Sucursales** → **Crear sucursal**.
2. Escribe el **Nombre**. El **Slug** (el nombre corto que va en la dirección de la tienda en línea, por ejemplo `centro`) se llena solo y lo puedes ajustar.
3. Agrega **Dirección** y **Teléfono** y pulsa **Crear sucursal**.

> Importante para la reunión: una sucursal recién creada aún no tiene roles. Antes de poder agregarle personal hay que preparar sus roles (hoy eso requiere ayuda técnica; ver reporte de auditoría).

### Cómo agregar o quitar personal de una sucursal
1. En la fila de la sucursal: **⋮ → Gestionar miembros**.
2. **Agregar miembro** → elige el **Usuario** y el **Rol** → **Agregar miembro**.
3. Para cambiarle el rol: **⋮ → Editar rol** → elige otro → **Guardar cambios**.
4. Para quitarlo de la sucursal: **⋮ → Eliminar miembro…** → **Eliminar**. La persona sigue existiendo y conserva sus otras sucursales.

Cuando alguien trabaja en dos sucursales, al entrar ve la pantalla **Selecciona tu sucursal** y elige dónde va a trabajar. Después puede cambiar desde el menú lateral, sin cerrar sesión.

### Cómo editar o desactivar una sucursal
- **⋮ → Editar** para cambiar sus datos o apagar **Sucursal activa**.
- **⋮ → Desactivar…** la saca de la lista de sucursales activas. El filtro **Estado** permite ver también las inactivas.

---

## Datos bancarios y métodos de cobro

### Datos bancarios
**Para qué sirve**: guardar las cuentas a las que los clientes pueden transferir.

**Cómo se conecta**: cuando un cliente quiere pagar por transferencia, **el bot de WhatsApp le envía las cuentas activas**. Si no hay ninguna cuenta activa, la pantalla avisa con «Sin cuenta activa: el bot no puede cobrar por transferencia».

**Cómo agregar una cuenta**
1. Menú **Admin → Datos bancarios** → **Crear cuenta**.
2. Llena **Banco**, **Beneficiario**, **CLABE** (18 dígitos) y **Número de cuenta** (al menos 10 dígitos).
3. **Crear cuenta**. Queda «Activa» de inmediato.

> Revisa la CLABE dos veces: el sistema solo comprueba que tenga 18 dígitos, no que sea válida.

**Cómo cambiarla o dejar de usarla**
- **⋮ → Editar** para corregir los datos.
- **⋮ → Desactivar…** para que el bot deje de enviarla. Hoy esta baja no se puede deshacer.

### Métodos de cobro
**Para qué sirve**: definir las formas de pago que el cajero ve al cobrar (por ejemplo «Efectivo en mostrador», «Tarjeta de débito y crédito · Terminal Clip en caja», «Transferencia SPEI»).

**Cómo se conecta**: aparecen en la ventana **Cobrar venta** de la pantalla de venta, con su subtítulo debajo. Cada método pertenece a una de cuatro categorías (Efectivo, Tarjeta de crédito, Tarjeta de débito, Transferencia), que es como se agrupan en la caja.

**Cómo agregar un método**
1. Menú **Admin → Métodos de cobro** → **Crear método**.
2. Escribe el **Nombre**, elige la **Categoría** y, si quieres, un **Subtítulo** (aparece debajo del nombre al cobrar).
3. **Crear método**. Aparece en la siguiente venta que se cobre.

**Cómo dejar de usarlo**
- **⋮ → Editar** → apaga **Estado** (o **⋮ → Desactivar…**). Desaparece de la ventana de cobro al instante. Para volver a usarlo, enciende **Estado** otra vez.

**Quién puede**: quien tenga los permisos de datos bancarios y métodos de cobro (el Gerente de fábrica sí los tiene).

---

## Notificaciones por correo

**Para qué sirve**: elegir **qué avisos** manda el sistema por correo y **a qué personas del equipo**.

**Avisos disponibles**
- **Punto de venta · Bajo inventario**: un producto bajó de su inventario mínimo.
- **Recursos humanos · Solicitud de validación**: alguien pidió días libres y espera aprobación.
- **Entregas · Próxima parada**: avisa al **cliente** que su paquete está por llegar (este no llega al equipo).
- **Promociones · Vencimiento próximo**: una promoción vence en los próximos 7 días.
- **Promociones · Cerca del límite**: una promoción con cupo llegó al 80 % de su uso.

**Cómo se conecta**: los avisos salen solos cuando pasa el evento (una venta que deja poco inventario, una solicitud de vacaciones, una ruta de entrega en marcha…).

### Cómo configurarlo
1. Menú **Sistema → Notificaciones**.
2. **Notificaciones por correo**: el interruptor general. Apagado, no sale ningún aviso y tu selección se conserva para después.
3. **Usuarios a notificar**: toca a cada persona que debe recibir los avisos (puedes buscar por nombre). Abajo dice cuántas están elegidas.
4. **Acciones a notificar**: toca cada aviso para encenderlo o apagarlo. En Promociones, **Activar todas** enciende los dos de golpe.
5. Arriba verás un resumen, por ejemplo «Se envían 4 avisos por correo a 2 usuarios».
6. Pulsa **Guardar cambios**. Nada cambia hasta que guardas. Si sales sin guardar, los cambios se pierden.

**Quién puede**: quien tenga el permiso de configuración de notificaciones (el Gerente de fábrica sí lo tiene).

---

## Configuración del catálogo en línea

**Para qué sirve**: decidir si los clientes pueden ver la **tienda en línea** de la sucursal, **qué precios** ven y **cómo se les informa la disponibilidad**.

**Cómo se conecta**: la tienda en línea está en la dirección `/catalogo/<sucursal>` (por ejemplo `/catalogo/centro`). Muestra los productos de esa sucursal con los precios de las listas que actives aquí. Si una sucursal no publica su catálogo, el cliente ve «Esta sucursal aún no publica su catálogo» y se le ofrece otra.

### Cómo configurarla
1. Menú **Sistema → Catálogo online**.
2. **Publicación**
   - **Catálogo publicado**: enciéndelo para que la tienda sea visible. Debajo dice si está visible o por qué no.
   - **Mostrar solo productos con ficha publicada**: la tienda solo muestra productos que ya tienen su ficha (título y descripción para la tienda).
3. **Precios que ve el público**: enciende **Pública** en cada lista de precios que los clientes pueden ver y marca cuál es la **Predeterminada** (la que ven primero).
4. **Stock en el catálogo**: elige cómo se informa la disponibilidad:
   - **Estado detallado**: «Disponible», «Pocas piezas» o «Agotado».
   - **Solo disponibilidad**: solo «Disponible» o «Agotado».
   - **Mostrar cantidad fija**: siempre muestra la cantidad que escribas en **Cantidad a mostrar** (es solo informativo, no cambia el inventario).
   - **No mostrar stock**: no muestra nada sobre existencias.
   Cada producto puede tener su propia regla; los que dicen «Usar configuración global» siguen esta.
5. Pulsa **Guardar**. Al publicar, el sistema pide confirmar.

> Los clientes ven los cambios de la tienda hasta **uno o varios minutos después** de guardar.

**Quién puede**: quien tenga el permiso de configuración del catálogo (el Gerente de fábrica sí lo tiene). Quien solo puede verla, ve la configuración sin poder cambiarla.

---

## Configuración del punto de venta

**Para qué sirve**: poner un **límite a las rebajas manuales**. Si un cajero baja un precio o aplica un descuento manual por encima de ese porcentaje, el sistema le pide la **autorización de un gerente**.

**Cómo se conecta**: afecta la pantalla de **Nueva venta** (al usar **Cambiar precio** o **Descuento** en un producto) y la conversión de una cotización en venta. El gerente autoriza con su **PIN personal**, que cada gerente configura en **Mi perfil**.

### Cómo configurarlo
1. Menú **Sistema → Punto de venta**.
2. En **Pedir gerente si el precio baja más de**, escribe un número del 1 al 99 (por ejemplo 10 para 10 %). Déjalo vacío para no pedir nunca.
3. Pulsa **Guardar**. Arriba se confirma, por ejemplo, «Se pide gerente cuando un precio o descuento manual baja más de 10 %».

> Elegir otra **lista de precios** (por ejemplo, Mayoreo) nunca pide gerente. El porcentaje se mide contra el precio de la lista que tiene la venta.

### Cómo se ve en la venta
1. El cajero toca un producto del carrito → **Cambiar precio** → **Precio manual**, escribe el precio nuevo y elige un **Motivo**.
2. Pulsa **Aplicar**. Si la rebaja pasa del límite, aparece **Autorización de gerente**: muestra cuánto baja, el límite y quién puede autorizar. El gerente elige su nombre, escribe su **PIN** y pulsa **Autorizar y aplicar**.
3. Los gerentes que todavía no tienen PIN aparecen en la lista con «Sin PIN» y no se pueden elegir.

### Otra regla del cobro
Al cobrar con tarjeta y efectivo juntos, el sistema **no permite dar un cambio mayor que el efectivo recibido**: avisa «El cambio no puede ser mayor que el efectivo entregado. Ajusta los montos.» y no deja confirmar hasta corregir.

**Quién puede**: quien tenga el permiso de ajustes del punto de venta (el Gerente de fábrica sí lo tiene).
