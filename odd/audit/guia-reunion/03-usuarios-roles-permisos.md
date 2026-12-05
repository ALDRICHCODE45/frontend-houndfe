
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
