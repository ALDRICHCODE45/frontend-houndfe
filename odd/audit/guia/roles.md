# Guía · Usuarios, roles y permisos

## Para qué sirve

Cada persona que trabaja en el negocio entra al sistema con **su propio usuario**: su correo y su contraseña. Lo que cada persona puede ver y hacer depende de su **rol**.

- Un **permiso** es una acción concreta, por ejemplo «Ver productos», «Registrar ventas», «Abrir turno de caja» o «Crear clientes».
- Un **rol** es un paquete de permisos con un nombre, por ejemplo «Cajero», «Gerente» o «Repartidor».
- Un **usuario** recibe uno o más roles **en una sucursal**. Si tiene dos roles, puede hacer todo lo que permiten ambos.

**Importante:** lo que decide qué ve una persona son los **permisos** que tiene su rol, no el nombre del rol. Un rol que se llama «Gerente» pero no tiene el permiso «Ver listado de usuarios» no verá la pantalla de Usuarios.

## Cómo se conecta con lo demás

- **El menú de la izquierda** muestra solo las pantallas que la persona tiene permitidas. Si no tiene permiso para Caja, no ve «Caja».
- **El buscador** (botón «Buscar…» o las teclas Ctrl + K) también muestra solo esas pantallas y accesos directos como «Nueva venta», «Abrir caja» o «Nuevo producto».
- **Los botones** dentro de cada pantalla siguen la misma regla. Si alguien puede ver productos pero no crearlos, no le aparece «Nuevo producto».
- **Si alguien escribe la dirección de una pantalla que no tiene permitida**, el sistema muestra «Tu rol no tiene acceso a esta página», con los botones «Volver» e «Ir al inicio». No se muestra ningún dato.
- **La pantalla de inicio** de cada persona es la primera que tiene permitida. El administrador entra a «Resumen», un cajero a «Ventas» y un repartidor a «Mis rutas activas».
- **Sucursales:** los roles se dan por sucursal. Si una persona trabaja en dos sucursales, al entrar elige la sucursal en «Selecciona tu sucursal».

## Roles que ya vienen en el sistema

| Rol | Para quién | Qué puede hacer (resumen) |
|---|---|---|
| **Cashier** (Cajero) | Personal de caja | Registrar y cobrar ventas, abrir su turno de caja, entradas y salidas de efectivo, conteo, entregar efectivo, liquidar reembolsos pendientes. Puede ver productos, clientes, promociones, pedidos y pedidos por reposición, y atender solicitudes del chatbot. No crea productos ni clientes. |
| **Manager** (Gerente) | Encargado de sucursal | Casi todo en la sucursal: productos, ventas, clientes, promociones, cotizaciones, compras, colaboradores (RR.HH.), cortes y verificación de caja, rutas de entrega, envíos, datos bancarios, métodos de cobro y ajustes. Hoy **no** ve «Resumen» ni «Usuarios» y **no** abre turnos de caja. |
| **repartidor** | Choferes | Ver sus rutas asignadas y registrar entregas. Solo ve «Rutas de entrega». |
| **Vendedor** | Mostrador (consulta) | Consultar productos, clientes, ventas y pedidos. Hoy **no** puede registrar ventas: es solo de consulta. |
| **Super Admin** | Dueño / soporte | Todo, en todas las sucursales, incluida la pantalla «Sucursales». |

Se pueden crear roles nuevos con la combinación de permisos que el negocio necesite.

## Qué puedes hacer

- Ver todos los roles, cuántos permisos tiene cada uno y cuántas personas lo usan.
- Crear un rol nuevo, cambiarle el nombre o la descripción y elegir sus permisos.
- Eliminar un rol.
- Crear usuarios y darles un rol.
- Cambiar el nombre, el correo o los roles de un usuario, y darle más de un rol.
- Eliminar usuarios.

## Cómo hacerlo

### Ver los roles y sus permisos
1. En el menú de la izquierda, abre **Admin** y entra a **Roles**.
2. Verás la tabla con cada rol: **Rol**, **Tipo**, **Permisos** (cuántos tiene), **Usuarios** (cuántas personas lo tienen) y **Creación**.
3. Para ver qué permite un rol, pulsa los tres puntos **⋮** al final de su fila y elige **Permisos**.
4. Se abre «Asignar permisos». Pulsa **Expandir todo** para ver cada permiso. Los marcados con ✓ son los que tiene el rol. Abajo dice cuántos tiene en total (por ejemplo «25 de 175 permisos seleccionados»).
5. Puedes buscar un permiso escribiendo en **Buscar permisos…**.
6. Pulsa **Cancelar** para salir sin cambiar nada.

### Crear un rol nuevo
1. En **Admin → Roles**, pulsa **Crear rol**.
2. Escribe el **Nombre** (por ejemplo «Encargado de bodega») y, si quieres, una **Descripción**.
3. Pulsa **Crear rol**. El rol aparece en la lista con **0** permisos.
4. **Falta un paso importante:** en la fila del rol nuevo pulsa **⋮ → Permisos**.
5. Abre cada módulo (por ejemplo «Productos») y marca los permisos que quieras (por ejemplo «Ver productos»). Con **Todos los permisos de …** marcas todos los de ese módulo de una vez.
6. Pulsa **Guardar permisos**. La columna «Permisos» muestra la cantidad nueva.

### Cambiar los permisos de un rol que ya existe
1. **Admin → Roles** → **⋮** en la fila del rol → **Permisos**.
2. Marca o desmarca permisos y pulsa **Guardar permisos**.
3. El cambio aplica a **todas** las personas que tienen ese rol.

### Cambiar el nombre o la descripción de un rol
1. **Admin → Roles** → **⋮** → **Editar**.
2. Cambia **Nombre** o **Descripción** y pulsa **Guardar cambios**.

### Eliminar un rol
1. **Admin → Roles** → **⋮** → **Eliminar…** → **Eliminar**.
2. Antes de hacerlo, mira la columna **Usuarios**: las personas con ese rol se quedan sin esos permisos en la sucursal.

### Crear un usuario y darle un rol
1. Arriba a la izquierda, comprueba que estás en la **sucursal** correcta (el recuadro con el nombre de la sucursal). El rol se da en esa sucursal.
2. En el menú, abre **Admin → Usuarios** y pulsa **Crear usuario**.
3. Completa **Nombre**, **Correo electrónico** y **Contraseña** (mínimo 8 caracteres).
4. En **Rol**, abre la lista **Selecciona un rol** y elige uno.
5. Pulsa **Crear usuario**. La persona aparece en la lista con su rol.
6. Entrégale su correo y su contraseña. Al entrar verá solo lo que su rol permite.

### Darle a un usuario más de un rol
1. **Admin → Usuarios** → **⋮** en la fila de la persona → **Editar**.
2. En **Roles**, abre la lista y marca un segundo rol (por ejemplo «Vendedor» y «repartidor»).
3. Pulsa **Guardar cambios**. En la columna «Roles» aparecen ambos.
4. La persona podrá hacer todo lo que permiten los dos roles juntos.

> Al crear un usuario solo se puede elegir **un** rol. Los demás se agregan después con **Editar**.

### Cambiar el nombre o el correo de un usuario
1. **Admin → Usuarios** → **⋮** → **Editar**.
2. Cambia **Nombre** o **Correo electrónico** y pulsa **Guardar cambios**.

### Eliminar un usuario
1. **Admin → Usuarios** → **⋮** → **Eliminar…** y confirma.

### Comprobar qué ve una persona
1. Entra con el usuario de esa persona (o pídele que entre).
2. Mira el menú de la izquierda y abre **Buscar…**: ahí está todo lo que puede usar.
3. Si intenta abrir algo que no tiene permitido, verá «Tu rol no tiene acceso a esta página».

## Quién puede hacerlo

- **Ver roles**: quien tenga el permiso «Ver roles». Hoy el Gerente lo tiene, pero solo ve la lista, no el detalle de permisos.
- **Crear, editar y eliminar roles y cambiar sus permisos**: permisos «Crear roles», «Editar roles» y «Eliminar roles». Hoy solo el Super Admin.
- **Ver, crear, editar y eliminar usuarios**: permisos de «Usuarios» («Ver listado de usuarios», «Crear usuarios nuevos», etc.). Para cambiar los roles de alguien también hace falta «Cambiar rol de miembros». Hoy solo el Super Admin.
- **Sucursales**: solo el Super Admin.
