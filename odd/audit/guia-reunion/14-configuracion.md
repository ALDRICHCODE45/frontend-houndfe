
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
