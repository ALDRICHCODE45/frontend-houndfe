# Guía de reunión · Entrada al sistema, perfil, buscador, avisos, tablero y RR.HH.

Esta parte del sistema es la puerta de entrada y el escritorio de trabajo. Aquí se decide **quién entra y a qué sucursal**. Desde aquí se mueve uno por todo el sistema (menú lateral, buscador y avisos), el dueño ve **cuánto se vendió** y Recursos Humanos lleva el **expediente de cada colaborador** (datos, sueldo, documentos y vacaciones).

**Cómo se conecta con lo demás**
- Lo que cada persona ve en el menú depende de su **rol** (se arma en Admin → Roles) y de las **sucursales** donde tiene acceso (Admin → Sucursales → Gestionar miembros).
- El **Tablero** toma las ventas confirmadas en el Punto de Venta (Ventas y Pedidos) y los reembolsos pendientes.
- La **campana** avisa de solicitudes que llegan por el chatbot y de pedidos por reposición.
- El **PIN de autorización** que cada persona crea en «Mi perfil» se usa en el Punto de Venta para autorizar precios o descuentos especiales.
- En RR.HH., un colaborador **no es** lo mismo que un usuario: el colaborador es el expediente laboral y el usuario es la cuenta para entrar al sistema.

---

## Entrar al sistema y sucursales

**Para qué sirve**: identificar a la persona y elegir en qué sucursal va a trabajar. Todo lo que se ve después (ventas, inventario, colaboradores) es de esa sucursal.

**Qué se puede hacer**
- Entrar con correo y contraseña. Con el ojo se puede ver lo que se escribió en la contraseña.
- Si la persona trabaja en varias sucursales, elegir una (con buscador de sucursal).
- Cambiar de sucursal sin salir del sistema.
- Volver automáticamente a la última pantalla que se usó.
- Cerrar sesión.

**Cómo hacerlo**
1. Entrar: abrir el sistema, escribir **Correo electrónico** y **Contraseña** y pulsar **Ingresar**.
2. Si aparece **«Selecciona tu sucursal»**: tocar la sucursal y pulsar **Continuar**. Si son muchas, escribir parte del nombre en **«Buscar sucursal…»**.
3. Cambiar de sucursal: arriba a la izquierda, tocar el recuadro con el nombre de la sucursal y elegir otra en **«Cambiar sucursal»**.
4. Volver a la última pantalla: entrar a la dirección principal del sistema. Abre la última sección que esa persona usó en esa sucursal.
5. Salir: abajo a la izquierda, tocar el nombre de la persona y elegir **Cerrar sesión**.

**Qué pasa si…**
- La contraseña o el correo están mal: dice «No se pudo iniciar sesión. Verifica credenciales.». Nunca dice cuál de los dos falló (por seguridad).
- La persona entra a una pantalla para la que no tiene permiso: aparece «Tu rol no tiene acceso a esta página», con **Volver** e **Ir al inicio**.
- La dirección no existe: aparece «No encontramos esta página».
- La persona deja el sistema abierto un buen rato: al volver sigue trabajando sin tener que entrar de nuevo.

**Quién puede**: cualquier persona con usuario. Las sucursales que ve son las que un administrador le asignó. El Super Admin ve todas, más una opción «(Global)».

---

## Mi perfil

**Para qué sirve**: que cada persona vea sus datos y decida cómo quiere que el sistema le avise. Aquí también crea su **PIN de autorización**.

**Qué se puede hacer**
- Ver nombre y correo de la cuenta.
- Crear o cambiar el **PIN de autorización** (de 4 a 6 números). Sirve en el Punto de Venta para aprobar precios o descuentos manuales que bajan más del límite. Vale en todas las sucursales de la persona y nadie más lo ve.
- Encender o apagar **Avisos por correo** (un correo con las solicitudes nuevas y otro cuando le reasignan una).
- Encender o apagar el **Sonido de avisos**.
- Ver si el navegador permite los **Avisos del navegador** y cómo activarlos.

**Cómo hacerlo**
1. Abajo a la izquierda, tocar el nombre de la persona → **Mi perfil** (o desde la campana → **Preferencias**).
2. PIN: pulsar **Crear PIN** (o **Cambiar PIN**), escribir **Tu contraseña de acceso**, el **PIN** y **Repite el PIN**, y pulsar **Guardar PIN**. Si los PIN no coinciden o la contraseña no es correcta, el sistema lo dice en esa misma caja.
3. Avisos: tocar el interruptor de **Avisos por correo** o de **Sonido de avisos**. Se guarda al instante.

**Quién puede**: todas las personas, para su propia cuenta.

---

## Buscador y atajos

**Para qué sirve**: llegar a cualquier cosa sin navegar por menús: un producto, un cliente, una venta por su folio, una pantalla o una acción rápida.

**Qué se puede hacer**
- Buscar productos (con precio y existencias), clientes (también por el nombre de su mascota), ventas, pedidos y cotizaciones.
- Escribir o escanear un folio completo (por ejemplo, A-202612-000010) para ir directo a esa venta.
- Abrir pantallas («Caja», «Colaboradores», «Ventas»…).
- Acciones rápidas: **Nueva venta**, **Nueva cotización**, **Abrir caja**, **Hacer corte de caja**, **Crear producto**, **Nuevo cliente**, **Nueva promoción**, **Nuevo colaborador**, **Cambiar a (otra sucursal)** y **Cambiar tema** (claro/oscuro).
- Ver las búsquedas recientes y borrarlas.

**Cómo hacerlo**
1. Pulsar **Ctrl + K**, o tocar **«Buscar…»** en el menú lateral o la lupa de arriba.
2. Escribir lo que se busca. Con las pestañas **Todo · Productos · Clientes · Ventas · Pedidos · Cotizaciones · Páginas · Acciones** se filtra (también con la tecla Tab).
3. Moverse con las flechas y pulsar **Enter** para abrir. En un producto, **Ctrl + Enter** lo vende directamente.
4. Para borrar el historial: **Borrar recientes**.

**Quién puede**: todas las personas. Cada una solo ve los resultados de lo que su rol le permite (por ejemplo, un cajero sin permiso de cotizaciones no ve cotizaciones) y solo de su sucursal.

**Otros atajos del escritorio**
- **Tema claro/oscuro**: el ícono de sol/luna arriba a la derecha. Se recuerda en ese equipo.
- **Esconder el menú lateral**: el ícono de panel junto al título de la pantalla. Se recuerda al recargar.
- Los números junto a «POS» y «Sistema» en el menú indican pendientes (por ejemplo, reembolsos por devolver).

---

## Notificaciones

**Para qué sirve**: avisar a la persona de lo que necesita su atención: solicitudes nuevas que llegaron por el chatbot, solicitudes por vencer o vencidas, y pedidos por reposición apartados o vencidos.

**Qué se puede hacer**
- Ver todos los avisos o solo los **Sin leer**.
- Tocar un aviso para ir directo a lo que se refiere (por ejemplo, el pedido por reposición).
- **Marcar todas como leídas**.
- Ir a **Preferencias** (lleva a «Mi perfil»).

**Cómo hacerlo**
1. Tocar la **campana** arriba a la derecha. Si hay avisos nuevos, la campana lo indica.
2. Elegir **Todas** o **Sin leer**.
3. Tocar el aviso que interesa.
4. Para ver más antiguos: **Ver anteriores**.

**Quién puede**: todas las personas. Cada una recibe los avisos de lo que su rol le permite atender.

---

## Tablero (dashboard)

**Para qué sirve**: que el dueño o encargado vea en una pantalla **cuánto vendió la sucursal**, cómo fue cada día y qué tiene pendiente de cobrar o devolver.

**Qué muestra**
- **Ventas netas** del periodo, en grande, con una curva de los días.
- Cinco tarjetas: **Ventas brutas**, **Cobrado**, **Deuda pendiente**, **Cantidad de ventas** y **Ticket promedio**.
- **Reembolsos**, separados de las ventas: **Reembolsos liquidados** y **Obligaciones de reembolso pendientes**.
- **Tendencia diaria**: una gráfica que puede mostrar cualquiera de las seis cifras, con **Ver datos en tabla**.
- Tres listas rápidas: **Ventas recientes**, **Ventas con deuda** y **Reembolsos pendientes** (esta última con **Ver los N**). Estas listas muestran lo pendiente de cualquier fecha, no solo del periodo elegido.
- Todos los importes en pesos mexicanos y en hora de Ciudad de México.

**Cómo hacerlo**
1. En el menú lateral, tocar **Resumen**. Al entrar se abre en **Este mes**.
2. Cambiar el periodo con **Hoy**, **Últimos 7 días**, **Este mes** o **Mes anterior**.
3. Periodo a la medida: tocar el botón del calendario → elegir **Desde** y **Hasta**. Importante: el día «Hasta» **no se incluye**. Para ver solo el 1 de diciembre hay que poner Desde 1 dic y Hasta 2 dic.
4. En **Tendencia diaria**, tocar la cifra que se quiere ver en la gráfica (por ejemplo, **Cantidad de ventas**).
5. Para ver otra sucursal, cambiar de sucursal arriba a la izquierda. El tablero se actualiza solo.

**Quién puede**: quien tenga el permiso de ver el tablero. Se puede dar a cualquier rol en Admin → Roles → Permisos («Analytics»). En los roles de ejemplo actuales solo lo tiene el Super Admin; el rol Manager no. Las tres listas rápidas solo aparecen si la persona además puede ver ventas o reembolsos.

---

## Colaboradores / RR.HH.

**Para qué sirve**: llevar el expediente de cada persona que trabaja en la sucursal: datos personales, puesto, jefe, sueldo, documentos con su vencimiento, contactos de emergencia, vacaciones y permisos.

**Pantallas**
- **Colaboradores**: la lista del equipo.
- **Ficha del colaborador**, con pestañas: **Resumen · Personal · Laboral · Compensación · Organigrama · Documentos · Ausencias · CV**.
- **Documentos por vencer**: los documentos de todo el equipo que vencen pronto o ya vencieron.
- **Validaciones pendientes**: las solicitudes de vacaciones y permisos que esperan aprobación.

### Dar de alta a un colaborador
1. RR.HH. → **Colaboradores** → **Nuevo colaborador**.
2. Llenar **Número de empleado**, **Nombre(s)**, **Apellido(s)** y **Fecha de ingreso** (obligatorios). Opcionales: correo, teléfono, **Tipo de contrato**, **Modalidad**, **Cargo / Puesto**, **Departamento**, **Días de vacaciones anuales** y **Jefe directo**.
3. Pulsar **Crear colaborador**. Aparece «Colaborador creado exitosamente» y la persona sale en la lista.

### Buscar y filtrar
- En **«Buscar colaborador…»** escribir el nombre **o** el apellido (por separado) o el correo.
- **Estado · Todos / Activos / Bajas** para filtrar.
- **Columnas** para elegir qué columnas ver.

### Completar el expediente (ficha)
- Abrir la ficha tocando el nombre del colaborador.
- **Editar perfil**: fecha de nacimiento, tipo y número de documento de identidad, domicilio, horario, responsabilidades, jefe directo, etc. Al terminar, **Guardar cambios**.
- **Personal → Contactos de emergencia → Agregar**: nombre, relación y teléfono (obligatorios) y correo opcional → **Agregar**.
- **Compensación → Nuevo ajuste**: monto, fecha de vigencia y motivo → **Registrar ajuste**. El nuevo sueldo aparece como «Sueldo actual» y en el historial.
- **Compensación → Historial de posiciones → Nuevo**: nuevo puesto, departamento, fecha y motivo → **Registrar cambio**.
- **Documentos → Subir**: elegir el archivo (PDF, Word o imagen), la **Categoría** (Contrato, Identificación, Médico, Certificado…), la fecha de vencimiento si tiene, y una descripción → **Subir documento**. Si vence, aparece en «Vencimientos» de la ficha y en **Documentos por vencer**.
- **Organigrama**: muestra a quién reporta la persona (toda la cadena) y quién le reporta.
- **CV**: lugar para el currículum de la persona (**Subir CV**, después **Descargar** o **Reemplazar**).

### Vacaciones y permisos
1. En la ficha → **Ausencias** → **Solicitar ausencia**.
2. Elegir **Tipo** (Vacaciones, Enfermedad, Personal, Sin goce de sueldo), **Fecha inicio**, **Fecha fin** y, si se quiere, el motivo → **Solicitar**.
3. La solicitud queda **Pendiente** y aparece en **Validaciones pendientes**.
4. Para aprobar o rechazar:
   - Desde **Validaciones pendientes**: menú ⋮ de la fila → **Aprobar…** o **Rechazar…** → notas opcionales → **Confirmar**.
   - Desde la ficha: menú ⋮ de la solicitud → **Revisar…** → elegir **Aprobar** o **Rechazar** → **Confirmar**.
5. El cuadro **Saldo de vacaciones** se actualiza (Asignadas, Usadas, Pendientes, Disponibles).
6. Privacidad: el motivo de una ausencia por **Enfermedad** solo lo ve quien tiene permiso de datos médicos. Los demás ven «Motivo médico reservado».

### Dar de baja y reactivar
1. En la lista, menú ⋮ del colaborador → **Dar de baja…** → **Fecha de baja** y **Motivo de la baja** → **Dar de baja**. Queda en estado «Baja».
2. Para regresarlo: menú ⋮ → **Reactivar…** → **Reactivar**.

### Documentos por vencer
1. RR.HH. → **Documentos por vencer**.
2. Elegir la ventana: **30, 60 o 90 días**. También se listan los ya vencidos, con «Vencido hace N días».
3. Buscar por documento o colaborador, y ordenar por vencimiento, categoría o colaborador.

**Quién puede**: depende del rol, por partes. Ver la lista y la ficha requiere el permiso de colaboradores. Ver sueldos requiere el de compensaciones (sin él la pestaña no aparece). Documentos, contactos de emergencia, ausencias y datos médicos tienen cada uno su permiso. Con permiso de «solo ver», la persona consulta pero no ve los botones de crear, editar ni aprobar. En los datos de prueba, el rol **Manager** tiene todo RR.HH.

