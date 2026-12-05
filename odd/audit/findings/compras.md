# Auditoría · Compras (`compras`)

- **Área**: Compras: proveedores y órdenes de compra (borrador, confirmar, cancelar, descartar), su relación con el inventario y con «Pedidos por reposición».
- **Pantallas cubiertas**: `/procurement/suppliers` «Proveedores» (lista, búsqueda, filtro de estado, «Crear proveedor», editar, «Archivar», «Reactivar», «Eliminar», validaciones), `/procurement/purchase-orders` «Órdenes de compra» (lista, búsqueda, totales, «Nueva orden», renglones, «Guardar borrador», cambios de otra sesión, «Confirmar orden», «Cancelar orden…», «Descartar borrador», vista de solo lectura), ficha de producto → pestaña «Inventario» (existencias y movimientos antes y después), `/pos/pedidos-reposicion` (solo lectura), `/admin/roles` y `/admin/users` (alta de roles y usuarios para probar permisos).
- **Usuarios usados**: Super Admin (admin del entorno, solo para roles, usuarios y lecturas de inventario), **Audit Compras Total** (todos los permisos de Compras + ver productos) y **Audit Comprador** (ve proveedores; ve, crea y edita órdenes; ve productos; **no** confirma, no cancela, no descarta, no crea proveedores). Sucursal: **Sucursal Centro**.
- **Fecha**: 2026-12-05. Preview :4173 (`--mode development`) + backend :3003 (BD de desarrollo).
- **Viewport**: 1440×900 en todo; 390×844 en lista de proveedores, «Crear proveedor», lista de órdenes, orden confirmada y borrador con renglón abierto; modo oscuro revisado en lista de órdenes, borrador, diálogo de confirmación y proveedores.
- **Fuentes de «qué debería hacer»**: `odd/tasks/procurement-suppliers.md`, `odd/tasks/procurement-draft-orders.md`, `odd/tasks/procurement-order-confirmation.md`, `odd/tasks/restock-backorder.md`, backend `docs/frontend-handoff/README.md` y `03-po-issue-summary.md`.

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 0 |
| Medio | 8 |
| Bajo | 14 |
| **Total** | **22** |

**Lo que funciona bien**

- **Permisos bien separados, en pantalla y en el servidor.** Audit Comprador no ve «Crear proveedor», «Confirmar orden», «Cancelar…» ni «Descartar borrador» (en una orden confirmada solo le aparece «Ver orden»). Si se llama al servidor directamente, confirmar, cancelar y crear proveedor responden 403 «FORBIDDEN». Los proveedores le aparecen en solo lectura.
- **Borradores que se guardan incompletos** (sin proveedor, renglón sin producto, sin costo) con una lista de pendientes clara: «Selecciona un proveedor.», «Falta el costo · Ir al renglón», «Falta el producto o la variante». Los pasos «Completar → Guardar → Confirmar» guían bien.
- **Validación de números** al guardar: cantidad negativa, decimal en «Unidad», costo con comas o letras se rechazan con mensajes en español y no se manda nada al servidor.
- **Cambios desde otra sesión**: si dos personas editan el mismo borrador, la segunda ve «La orden cambió en otra sesión. Tus cambios locales se conservan.» con el botón «Descartar cambios locales y cargar versión actual». No se pierde nada.
- **Confirmar** solo se puede con el borrador guardado, sin cambios pendientes y con proveedor activo. El aviso dice claro que «No se modifican existencias, pagos ni deuda». La orden confirmada queda congelada con «Confirmada por Audit Compras Total el 5/12/2026, 10:04:07 a.m.», y si después se renombra el proveedor conserva el nombre original.
- **Archivar un proveedor** lo saca de «Nueva orden» y bloquea la confirmación de sus borradores («El proveedor está archivado…»). Al «Reactivar», el borrador vuelve a estar listo. **Eliminar** a un proveedor con órdenes se rechaza con un mensaje claro («Este proveedor tiene órdenes de compra y no se puede eliminar. Puedes archivarlo.»). Uno sin órdenes se elimina bien.
- **Las cuentas cuadran**: 10 × $70.50 = $705.00; 3 × $28.3333 = $85.00 (84.9999); 4 × $29.90 = $119.60. El pie de la lista separa «sin imp.» y «con imp.» y suma bien cada grupo.
- Al cerrar el editor de órdenes con cambios aparece «¿Salir sin guardar?». En 390 px las listas pasan a tarjetas sin desbordes horizontales, y el modo oscuro se ve correcto.
- **Ningún correo al proveedor**: el proveedor no tiene campo de correo y al confirmar no sale ningún aviso (la respuesta del servidor no incluye notificaciones). No hay riesgo de correo real en esta parte.

## Hallazgos

### COMPRAS-01 · La orden confirmada no llega al inventario: no hay recepción de mercancía ni conexión con «Pedidos por reposición»
- **Severidad**: Medio (brecha conocida, pero el negocio debe saberla)
- **Tipo**: Funcional
- **Dónde**: `/procurement/purchase-orders` (orden confirmada) → ficha de producto, pestaña «Inventario» → `/pos/pedidos-reposicion`
- **Pasos para reproducir**:
  1. Anotar las existencias de «Acondicionador de Agua 250 ml» (1, costo $72.00) y de «Peine Antipulgas Metálico» (20, costo $31.00).
  2. Con Audit Compras Total, confirmar «Audit Orden 1» (10 Acondicionador a $70.50 y 3 Peine a $28.3333).
  3. Volver a la pestaña «Inventario» de los dos productos.
  4. Confirmar «Audit Orden 6»: 10 «Alimento Gato Senior 7 kg (demo reposición)», el producto que tiene en espera el pedido por reposición BO-000001 de 10 unidades.
  5. Abrir «Pedidos por reposición».
- **Qué debería hacer**: hoy, confirmar no mueve existencias («CONFIRMED does not mean received», `procurement-order-confirmation.md:13`). La recepción «10 pedidas, 6 aceptadas → +6, 4 pendientes» figura como **O4, no iniciada** (backend `frontend-handoff/README.md:9`). Criterio de negocio: quien compra necesita registrar lo que llega, o al menos ver qué viene en camino.
- **Qué hace**: existencias, costo y movimientos no cambian (Acondicionador 1 / $72.00; Peine 20 / $31.00; Alimento Gato 3). Ni la orden ni el producto tienen un botón «Recibir». El producto no muestra «en camino». BO-000001 sigue «#1 en la fila» con «Llegada estimada 22 nov» vencida, sin relación con la orden. Para que entre la mercancía hay que usar «Ajustar» a mano en cada producto, sin enlace con la orden.
- **Evidencia**: `shots/compras/11-stock-before-Acondicionador.png`, `shots/compras/11-stock-after-confirm-Acondicionador.png`, `shots/compras/11-stock-after-confirm-Peine.png`, `shots/compras/30-order6-confirmed.png`, `shots/compras/29-backorders-after-o6.png`
- **Responsable probable**: Por definir (decisión de alcance O4: backend + frontend)

### COMPRAS-02 · El total al pie de la lista suma órdenes canceladas y borradores junto con las confirmadas
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/procurement/purchase-orders` → fila del pie («N órdenes · Esta página · $…»)
- **Pasos para reproducir**:
  1. Con el filtro «Estado · Todas», buscar «Audit Orden».
  2. Mirar el pie.
- **Qué debería hacer**: un total de dinero en una lista de compras debería sumar lo comprometido (confirmadas) o separar por estado. Una orden cancelada no es dinero que se vaya a pagar (criterio UX y de datos).
- **Qué hace**: el pie dice «$959.60 sin imp. · $365.00 con imp. · 1 sin total». Incluye «Audit Orden 4» **cancelada** ($50.00 + $200.00) y los borradores «Audit Orden 2» ($119.60) y «Audit Orden 5» ($165.00). Sin búsqueda, el total de la sucursal mezcla 4 estados («$66,534.70 · 7 sin total», con la cancelada de $3,902.50 incluida).
- **Evidencia**: `shots/compras/26-list-after-rename.png`, `shots/compras/01-orders-list.png`
- **Responsable probable**: Frontend (suma de la página)

### COMPRAS-03 · Al cancelar un borrador se pierden el subtotal y el total
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/procurement/purchase-orders` → orden cancelada desde borrador
- **Pasos para reproducir**:
  1. «Audit Orden 3»: 5 «Peine Antipulgas Metálico» a $30.00 con impuestos. En la lista se ve **$150.00**.
  2. Menú de la fila → «Cancelar…» → «Sí, cancelar orden».
- **Qué debería hacer**: la orden cancelada debería conservar sus montos para consultarla, como pasa con las canceladas después de confirmar (criterio de datos; S7 de `procurement-order-confirmation.md` pide «consultar las órdenes confirmadas y canceladas»).
- **Qué hace**: la orden queda con Total «—» en la lista y Subtotal «—» en el detalle, aunque el renglón sigue mostrando «5 Unidad · $30.00 con imp.». El servidor responde `lineSubtotals: [{ subtotal: null }]`. En cambio, «Audit Orden 4» (confirmada y luego cancelada) sí conserva $50.00 + $200.00.
- **Evidencia**: `shots/compras/21-cancelled.png`, `shots/compras/22-confirmed-then-cancelled.png`
- **Responsable probable**: Backend (devuelve el subtotal vacío al cancelar un borrador)

### COMPRAS-04 · El editor de la orden no muestra el total, y los subtotales solo aparecen después de guardar
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/procurement/purchase-orders` → «Nueva orden» / «Continuar borrador» → tabla «Renglones»
- **Pasos para reproducir**:
  1. «Nueva orden» → agregar «Acondicionador de Agua 250 ml», 10 a $70.50, y «Peine Antipulgas Metálico», 3 a $28.3333.
  2. Mirar la columna «Subtotal» antes de guardar.
  3. «Guardar borrador» y buscar el total de la orden.
- **Qué debería hacer**: mientras se arma una compra, la persona debería ver el subtotal de cada renglón y el total de la orden al momento, como en la venta (criterio UX).
- **Qué hace**: antes de guardar, todos los subtotales dicen «—». Después de guardar aparecen ($705.00 y $85.00), pero **en ningún lugar del editor ni de la vista de solo lectura aparece el total ($790.00)**. Solo se ve en la lista.
- **Evidencia**: `shots/compras/15-order-a-before-save.png`, `shots/compras/15-order-a-saved.png`, `shots/compras/20-confirmed-Audit-Orden-1.png`
- **Responsable probable**: Frontend

### COMPRAS-05 · Los diálogos de confirmar y cancelar no muestran costos ni total
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: «Confirmar orden» → diálogo «Confirmar orden»; «Cancelar orden…» → diálogo «Cancelar orden»
- **Pasos para reproducir**:
  1. Abrir «Audit Orden 1» (lista para confirmar) → «Confirmar orden».
- **Qué debería hacer**: el diálogo avisa «Se congelarán el proveedor, los productos y los costos». Debería mostrar esos costos y el total que se están congelando (S9-D5 de `procurement-order-confirmation.md` pide un «resumen de la orden»).
- **Qué hace**: solo muestra Proveedor, Ubicación, «Renglones 2» y «Acondicionador de Agua 250 ml — 10 Unidad / Peine Antipulgas Metálico — 3 Unidad». No aparecen el costo unitario, los subtotales ni el total de $790.00. El de cancelar es igual.
- **Evidencia**: `shots/compras/19-confirm-dialog.png`, `shots/compras/21-cancel-dialog.png`
- **Responsable probable**: Frontend

### COMPRAS-06 · Se pueden crear dos proveedores con el mismo nombre, sin aviso
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/procurement/suppliers` → «Crear proveedor»
- **Pasos para reproducir**:
  1. Crear «Audit Proveedor 1».
  2. «Crear proveedor» otra vez con el mismo nombre «Audit Proveedor 1».
- **Qué debería hacer**: avisar o impedir un nombre repetido. En toda la app los proveedores se reconocen y se eligen **por nombre**, nunca por id (regla S3 de `procurement-order-confirmation.md`).
- **Qué hace**: guarda los dos sin aviso («Proveedor guardado correctamente.»). La lista y el selector de proveedor de «Nueva orden» muestran dos «Audit Proveedor 1» idénticos. Para distinguirlos solo quedan las «Condiciones». (El duplicado se renombró a «Audit Proveedor 2» y después se eliminó.)
- **Evidencia**: `shots/compras/03-supplier-duplicate.png`
- **Responsable probable**: Por definir (regla de negocio; el backend acepta el duplicado y el frontend no avisa)

### COMPRAS-07 · El proveedor no tiene datos de contacto y la orden no se le puede enviar ni imprimir
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/procurement/suppliers` → «Crear proveedor»; orden confirmada
- **Pasos para reproducir**:
  1. «Crear proveedor»: solo hay «Nombre del proveedor *» y «Condiciones acordadas (opcional)».
  2. Confirmar una orden y buscar cómo mandársela al proveedor.
- **Qué debería hacer**: criterio de negocio. Un proveedor suele necesitar contacto (correo, teléfono, persona) y la orden confirmada debería poder enviarse o imprimirse. La spec de O3a solo pidió nombre, condiciones y estado, así que es una decisión pendiente.
- **Qué hace**: no hay campos de correo, teléfono ni RFC. Para guardar el contacto escribí «Contacto: nocheblanca92+audit-compras-1@gmail.com…» dentro de «Condiciones». La orden confirmada no tiene «Imprimir», «PDF» ni «Enviar». Confirmar **no manda ningún correo** (bien para la seguridad de la auditoría), pero el proveedor no se entera de la orden por el sistema.
- **Evidencia**: `shots/compras/02-supplier-create-empty.png`, `shots/compras/20-confirmed-Audit-Orden-1.png`
- **Responsable probable**: Por definir (alcance: backend + frontend)

### COMPRAS-08 · En un borrador conviven «Cancelar…» y «Descartar borrador» sin explicar la diferencia, y el diálogo de descartar usa «Cancelar» para no hacer nada
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: lista → menú de la fila de un borrador; editor → «Más acciones de la orden»
- **Pasos para reproducir**:
  1. Abrir el menú de la fila de «Audit Orden 3» (borrador): aparecen «Continuar», «Confirmar…», «Cancelar…» y «Descartar borrador».
  2. En «Audit Orden 7» → «Más acciones de la orden» → «Descartar borrador».
- **Qué debería hacer**: que se entienda que «Cancelar» deja la orden en el historial como cancelada y que «Descartar» la borra para siempre. Los botones de los diálogos deberían ser coherentes (criterio UX).
- **Qué hace**: las dos opciones están juntas sin ninguna explicación. El diálogo «Descartar borrador» («Se eliminará permanentemente…») tiene los botones **«Cancelar»** y «Sí, descartar», mientras que confirmar y cancelar usan «Volver». En el contexto de una orden, «Cancelar» puede leerse como «cancelar la orden». Además, para identificar el borrador el diálogo solo muestra «Sin proveedor», sin la nota.
- **Evidencia**: `shots/compras/21-row-menu-draft.png`, `shots/compras/31-discard-dialog.png`
- **Responsable probable**: Frontend

### COMPRAS-09 · El panel de proveedor se cierra con Esc o con la X y pierde los cambios sin avisar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/procurement/suppliers` → «Editar» / «Crear proveedor»
- **Pasos para reproducir**:
  1. «Editar» «Audit Proveedor 1», cambiar el nombre a «Audit Proveedor 2» y escribir condiciones.
  2. Pulsar Esc.
- **Qué debería hacer**: preguntar antes de perder los cambios, como hace el editor de órdenes («¿Salir sin guardar?») (criterio UX, coherencia).
- **Qué hace**: el panel se cierra sin preguntar y, al reabrirlo, el nombre vuelve a ser «Audit Proveedor 1».
- **Evidencia**: `shots/compras/05-supplier-edit-esc-dirty.png`, `shots/compras/34-order-dirty-close.png`
- **Responsable probable**: Frontend

### COMPRAS-10 · El error de nombre del proveedor es genérico y no marca el campo
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: «Crear proveedor» → «Nombre del proveedor *»
- **Pasos para reproducir**:
  1. Pulsar «Crear proveedor» con el nombre vacío, con solo espacios o con 201 caracteres.
- **Qué debería hacer**: un mensaje según la causa («Escribe el nombre» o «Máximo 200 caracteres»), con el campo marcado en rojo y el foco puesto en él (criterio UX y accesibilidad).
- **Qué hace**: los tres casos muestran el mismo recuadro amarillo debajo de las condiciones, «El nombre es obligatorio y debe tener hasta 200 caracteres.», aunque el nombre ya esté escrito (contador «201 / 200»). El campo no queda marcado como inválido (sin `aria-invalid`) y el foco no vuelve a él.
- **Evidencia**: `shots/compras/02-supplier-create-validation.png`, `shots/compras/03-supplier-201.png`
- **Responsable probable**: Frontend

### COMPRAS-11 · Un costo con 4 decimales se muestra redondeado y no cuadra con el subtotal
- **Severidad**: Bajo
- **Tipo**: Datos
- **Dónde**: editor y vista de la orden → columna «Costo unit.»
- **Pasos para reproducir**:
  1. Renglón «Peine Antipulgas Metálico», cantidad 3, costo 28.3333 (el formulario permite «hasta cuatro» decimales). Guardar.
- **Qué debería hacer**: mostrar el costo tal como se capturó, o una nota del redondeo, para que cantidad × costo cuadre a la vista (criterio de datos).
- **Qué hace**: muestra «$28.33» y Subtotal «$85.00». A la vista, 3 × $28.33 = $84.99. El servidor guarda 28.3333 y 84.9999.
- **Evidencia**: `shots/compras/15-order-a-saved.png`
- **Responsable probable**: Frontend (formato de moneda a 2 decimales)

### COMPRAS-12 · El total de una orden no dice si incluye impuestos cuando todos los renglones son iguales
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/procurement/purchase-orders` → columna «Total»
- **Pasos para reproducir**:
  1. Comparar «Audit Orden 3» (todo «Incluye impuestos») con «Audit Orden 1» (todo «No incluye impuestos») y «Audit Orden 4» (mixta).
- **Qué debería hacer**: indicar siempre «con imp.» o «sin imp.», porque el pie sí separa por esa base (criterio UX).
- **Qué hace**: Orden 3 dice «$150.00» y Orden 1 «$790.00», sin etiqueta. Solo la mixta muestra «$50.00 sin imp. / $200.00 con imp.».
- **Evidencia**: `shots/compras/16-list-audit-orders.png`
- **Responsable probable**: Frontend

### COMPRAS-13 · El total del pie se corta con «…» en escritorio
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/procurement/purchase-orders` → pie de la tabla, 1440×900
- **Pasos para reproducir**:
  1. Buscar «Audit Orden» con borradores de las dos bases de impuestos.
- **Qué debería hacer**: mostrar el texto completo (criterio UX).
- **Qué hace**: se ve «$840.00 sin imp. · …». El texto completo es «$840.00 sin imp. · $350.00 con imp. · 1 sin total».
- **Evidencia**: `shots/compras/16-list-audit-orders.png`
- **Responsable probable**: Frontend

### COMPRAS-14 · «Cambiar producto» borra la cantidad del renglón sin avisar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: editor → «Más acciones del renglón» → «Cambiar producto»
- **Pasos para reproducir**:
  1. «Audit Orden 2»: renglón «Sin producto» con cantidad 4.
  2. «Cambiar producto» → «Peine Antipulgas Metálico» (unidad «Unidad») → poner costo → «Guardar borrador».
- **Qué debería hacer**: conservar la cantidad si la unidad es la misma, o avisar que se borró (criterio UX).
- **Qué hace**: la cantidad desaparece y la orden vuelve a «Completar · 1 pendiente — Falta la cantidad».
- **Evidencia**: `shots/compras/18-order-b-fixed.png`
- **Responsable probable**: Frontend

### COMPRAS-15 · Si se renombra un proveedor, buscar por el nombre nuevo no encuentra sus órdenes confirmadas ni canceladas
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/procurement/purchase-orders` → «Buscar por proveedor o nota…»
- **Pasos para reproducir**:
  1. Renombrar «Audit Proveedor 1» a «Audit Proveedor 1 Renombrado».
  2. Buscar «Renombrado».
- **Qué debería hacer**: encontrar todas las órdenes de ese proveedor. El nombre congelado está bien en el detalle, pero la búsqueda debería poder encontrar al proveedor también por su nombre actual. Tampoco hay un filtro por proveedor (criterio UX).
- **Qué hace**: solo aparece el borrador «Audit Orden 2». Las órdenes 1 (confirmada), 3 y 4 (canceladas) siguen como «Audit Proveedor 1» y no salen.
- **Evidencia**: `shots/compras/26-list-after-rename.png`
- **Responsable probable**: Por definir (búsqueda del backend y decisión de producto)

### COMPRAS-16 · Los avisos de bloqueo no dicen qué hacer: proveedor archivado y usuario sin permiso de confirmar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: borrador con proveedor archivado; borrador abierto por Audit Comprador
- **Pasos para reproducir**:
  1. Archivar «Audit Proveedor 3» con el borrador «Audit Orden 5» listo, y abrir el borrador.
  2. Con Audit Comprador, abrir «Audit Orden 5» (lista para confirmar).
- **Qué debería hacer**: que la confirmación queda bloqueada «hasta que alguien con permiso lo reactive» (S4 de `procurement-suppliers.md`), y que al comprador se le diga que la confirmación la hace otra persona (criterio UX).
- **Qué hace**: (1) «Confirmar orden» aparece gris con el aviso «El proveedor está archivado. Puedes conservarlo en este borrador.», que no menciona reactivar. (2) El comprador ve «Lista para confirmar» y el paso «3 Confirmar», pero no tiene el botón ni una explicación.
- **Evidencia**: `shots/compras/23-order-archived-supplier.png`, `shots/compras/27-comprador-draft-open.png`
- **Responsable probable**: Frontend

### COMPRAS-17 · Mensajes de proveedor imprecisos: «Eliminar» se ofrece cuando no se puede y «Proveedor guardado» al archivar o reactivar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/procurement/suppliers` → menú de la fila
- **Pasos para reproducir**:
  1. «Archivar» «Audit Proveedor 2» y luego «Reactivar» «Audit Proveedor 3». Leer el aviso.
  2. «Eliminar» «Audit Proveedor 3» (tiene órdenes) → «Sí, eliminar».
- **Qué debería hacer**: «Proveedor archivado» o «Proveedor reactivado»; y desactivar «Eliminar» (o explicar por qué) en un proveedor con órdenes antes de que la persona confirme (criterio UX).
- **Qué hace**: los dos casos dicen «Proveedor guardado correctamente.». «Eliminar» se ofrece y, solo después de «Sí, eliminar», aparece «Este proveedor tiene órdenes de compra y no se puede eliminar. Puedes archivarlo.», con el botón «Sí, eliminar» todavía activo.
- **Evidencia**: `shots/compras/05-supplier-archived.png`, `shots/compras/25-reactivated.png`, `shots/compras/23-delete-supplier-with-orders.png`
- **Responsable probable**: Frontend

### COMPRAS-18 · Los selectores de proveedor y producto se anuncian en inglés («Show popup»)
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: editor de la orden → selector «Proveedor» y selector de producto del renglón
- **Pasos para reproducir**:
  1. «Nueva orden» → revisar el nombre accesible del botón que abre cada selector.
- **Qué debería hacer**: que un lector de pantalla lea un texto en español («Elegir proveedor», «Elegir producto») (criterio de accesibilidad).
- **Qué hace**: los dos botones se llaman «Show popup». Los campos «Detalle de ubicación» y «Nota» tampoco tienen ayuda que explique para qué sirven.
- **Evidencia**: `shots/compras/09-supplier-picker.png`, `shots/compras/12-line-fields.png`
- **Responsable probable**: Frontend

### COMPRAS-19 · Dos formatos de fecha distintos en la misma vista de la orden
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: orden confirmada o cancelada → encabezado y «Registro»
- **Pasos para reproducir**:
  1. Abrir «Audit Orden 1» confirmada.
- **Qué debería hacer**: un solo formato de fecha (criterio UX, coherencia).
- **Qué hace**: el encabezado dice «confirmada 5 dic, 10:04» y el registro, «Confirmada por Audit Compras Total el 5/12/2026, 10:04:07 a.m.».
- **Evidencia**: `shots/compras/20-confirmed-Audit-Orden-1.png`
- **Responsable probable**: Frontend

### COMPRAS-20 · El historial del proveedor no se ve en ninguna pantalla
- **Severidad**: Bajo
- **Tipo**: Funcional
- **Dónde**: `/procurement/suppliers` → panel del proveedor
- **Pasos para reproducir**:
  1. Crear, editar, archivar y reactivar «Audit Proveedor 3».
  2. Abrir su panel.
- **Qué debería hacer**: S1 de `procurement-suppliers.md` pide proveedores «con permisos e historial», y los diálogos dicen «Se conservarán sus datos e historial».
- **Qué hace**: el panel solo muestra «Activo · actualizado 5 dic, 10:07». No se ve quién lo creó, quién lo archivó ni cuándo. Si el historial existe en el servidor, no está a la vista.
- **Evidencia**: `shots/compras/04-supplier-detail.png`, `shots/compras/27-comprador-supplier-open.png`
- **Responsable probable**: Por definir (el historial podría ser solo interno del backend)

### COMPRAS-21 · En móvil, el selector de proveedor y «Nota y ubicación» llegan hasta el borde derecho
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: editor de borrador a 390×844
- **Pasos para reproducir**:
  1. A 390 px, abrir «Audit Orden 5» y mirar el campo «Proveedor» y el bloque «Nota y ubicación».
- **Qué debería hacer**: el mismo margen a los dos lados que la tarjeta de renglones (criterio visual).
- **Qué hace**: los dos elementos terminan pegados al borde derecho de la pantalla (x≈390), mientras la tarjeta de renglones deja 16 px.
- **Evidencia**: `shots/compras/32-m390-order-draft-line.png`
- **Responsable probable**: Frontend

### COMPRAS-22 · El costo del renglón no ofrece el costo actual del producto
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: editor → renglón → «Costo unitario (MXN)»
- **Pasos para reproducir**:
  1. Agregar «Acondicionador de Agua 250 ml», que tiene costo $72.00 en su ficha.
- **Qué debería hacer**: proponer o mostrar como referencia el último costo conocido, para comprar sin tener que ir a buscarlo (criterio UX).
- **Qué hace**: el campo queda vacío («0.00») y no hay ninguna referencia al costo actual. Al revés tampoco hay vínculo: confirmar a $70.50 no actualiza el costo del producto (ver COMPRAS-01).
- **Evidencia**: `shots/compras/12-line-fields.png`, `shots/compras/11-stock-before-Acondicionador.png`
- **Responsable probable**: Por definir

## No probado

- **Envío de correo al proveedor al confirmar**: no existe. El proveedor no tiene campo de correo y la confirmación no genera avisos (ver COMPRAS-07). Por eso no pude crear el proveedor con el correo de contacto que pedía la tarea: lo dejé escrito dentro de «Condiciones».
- **Recepción de mercancía**: no existe (O4 no iniciada, ver COMPRAS-01).
- **Productos con variantes en una orden** (aviso «Falta el producto o la variante» con una variante concreta): solo usé productos simples.
- **Paginación** de órdenes con más de una página: hay 21 órdenes, todas en la primera.
- **Varias sucursales**: todo se probó en Sucursal Centro.
- Los 403 de «/categories» y «/brands» al entrar a Productos con solo «Ver productos» son de otra área (productos/roles) y no se reportan aquí.

## Datos creados

| Tipo | Nombre | Id | Estado final |
|---|---|---|---|
| Rol | Audit Rol Compras Total (todos los permisos de Compras + product:read) | — | creado |
| Rol | Audit Rol Comprador (procurementsupplier:read, procurementpurchaseorder:read/create/update, product:read) | — | creado |
| Usuario | Audit Compras Total · nocheblanca92+audit-compras-8@gmail.com | — | creado (rol Audit Rol Compras Total) |
| Usuario | Audit Comprador · nocheblanca92+audit-compras-9@gmail.com | — | creado (rol Audit Rol Comprador) |
| Proveedor | «Audit Proveedor 1», hoy **«Audit Proveedor 1 Renombrado»** | 9047b853-5591-4a30-baeb-b8f91e8b8dae | Activo |
| Proveedor | «Audit Proveedor 1» duplicado → renombrado «Audit Proveedor 2» | ffcb9a33-e0b2-4dda-b37d-0e64444776d4 | **Eliminado** |
| Proveedor | «Audit Proveedor 3» | 8be8ac32-f63b-41ac-ba99-af5ba69dd85d | Activo (se archivó y se reactivó) |
| Orden de compra | Audit Orden 1 (para confirmar), $790.00 | 21463fd1-2c10-4507-800c-973c017dffd3 | Confirmada |
| Orden de compra | Audit Orden 2 (borrador incompleto), $119.60 | 1049c6ba-a991-4822-b9d8-72f16439be6d | Borrador |
| Orden de compra | Audit Orden 3 (para cancelar) | 336c266c-bdc3-4542-8284-8814d7a9a00c | Cancelada |
| Orden de compra | Audit Orden 4 (impuestos mixtos) | 51c4a772-fa99-49cc-b9e7-9a75ec9d79f1 | Confirmada → Cancelada |
| Orden de compra | Audit Orden 5 (proveedor que se archiva), $165.00 | ea19000d-4fcd-44ad-8ef2-fb1fa3d795ff | Borrador |
| Orden de compra | Audit Orden 6 (producto con pedido por reposición), $3,500.00 | 4dc8b7b0-de03-4363-950b-b995eee62805 | Confirmada |
| Orden de compra | Audit Orden 7 (para descartar) | 6cb3f0c4-81fe-4acc-ba0e-243d344c475d | **Descartada** (eliminada) |

No se modificó ninguna existencia ni ningún costo de productos. Los productos usados («Acondicionador de Agua 250 ml», «Peine Antipulgas Metálico» y «Alimento Gato Senior 7 kg (demo reposición)») son datos demo existentes y solo aparecen como renglones de las órdenes.
