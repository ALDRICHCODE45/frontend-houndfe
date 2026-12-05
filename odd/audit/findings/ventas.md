# Auditoría · Ventas (POS)

- **Área:** `ventas`
- **Pantallas cubiertas:** `/pos/ventas/nueva` (venta: pestañas, catálogo y filtros, carrito, cantidades, descuento por línea y global, listas de precios, precio manual con autorización de gerente, promociones (quitar y volver a aplicar), cliente y dirección, cobro en uno o varios métodos, tope del cambio, venta con deuda y vencimiento, «Pasar a cotización», entrada a «Pasar a pedido», vaciar venta, cerrar pestaña); `/pos/ventas` (historial: pestañas, filtros, búsqueda, columnas, orden, paginación, memoria del tamaño de página, totales); `/pos/ventas/:id` (detalle: productos, pagos, historial, comentarios, recibos, cancelar, registrar pago de deuda, apartado vencido); `/pos/reembolsos` (liquidación parcial y total); `/perfil` (PIN de autorización) y `/sistema/punto-de-venta` (porcentaje de autorización), solo lo que toca la venta.
- **Usuarios usados:** Super Admin (lectura del historial, comentario de prueba); **Audit Vendedor Ventas** (rol Cashier, sin `validate:PriceOverride` ni `delete:SalePromotion`; vendió con su caja); **Audit Gerente Ventas** (rol Manager, con PIN de autorización; quitó promociones, canceló ventas).
- **Entorno:** preview :4173 contra la API :3003 (base de desarrollo), Sucursal Centro, escritorio 1440×900, móvil 390×844, tema claro y una revisión en oscuro.
- **Fecha:** 2026-12-05 (08:38–09:22 hora de CDMX).

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 4 |
| Medio | 16 |
| Bajo | 9 |
| **Total** | **29** |

**Lo que funciona bien**
- Las cuentas cuadran en los 4 carritos probados (tabla abajo): subtotales, descuento por línea, precio manual, promoción de la venta, lista Mayoreo con respaldo a PUBLICO, cambio, repartos en partes iguales y por porcentaje, deuda.
- Autorización de gerente: aparece solo cuando la rebaja supera el límite (19.94 % > 10 %; descuento global 15 % > 10 %). Muestra el porcentaje, el límite y el precio de referencia. Lista a los gerentes y marca «Sin PIN» a los que no tienen. Con un PIN incorrecto dice «Quedan 4 intentos…» y limpia el campo. Con el PIN correcto aplica el precio.
- El vendedor no ve la ✕ para quitar una promoción automática; el gerente sí la ve, con motivo obligatorio y «Volver a aplicar». La promoción quitada sigue quitada al cambiar de lista de precios.
- Cambiar a «Mayoreo» pide confirmación y marca cada línea sin precio con «Sin precio en Mayoreo: se usa PUBLICO».
- Bloqueos del cobro correctos: si lo pagado con tarjeta supera el total, dice «Lo pagado con tarjeta… no puede superar el total»; con tarjeta $1,700 + efectivo $10 dice «El cambio no puede ser mayor que el efectivo entregado». En ambos casos Confirmar queda desactivado.
- El stock se valida en el servidor: pedir 4 piezas con 3 disponibles muestra «Stock insuficiente. Disponible: 3».
- Cerrar una pestaña con productos pide confirmación («¿Cerrar Venta 1? Tiene 1 producto ($189.00)…»). Las pestañas toman el nombre del cliente.
- La memoria del tamaño de página funciona: 15 por página se conserva tras recargar y al volver a entrar.
- Reembolsos: liquidaciones parcial y total correctas, el error «No puede ser mayor que lo pendiente ($278.00)» aparece en su lugar, la fila sale de la lista y los totales del pie cuadran.
- El pago de una deuda en efectivo se vincula solo a la caja abierta del cajero (la petición envía `cashSessionId`).
- En 390 px no hay desplazamiento lateral en historial, detalle, reembolsos ni venta. El modo oscuro se lee bien.

**Cuentas verificadas**

| Carrito | Operaciones | Esperado | Mostrado |
|---|---|---|---|
| A (vendedor, folio A-202612-000014) | 2 × $129.00 con −10 % por línea = 2 × $116.10 = $232.20 (−$25.80) + 1 × $89.00 | Subtotal $347.00, total $321.20; efectivo $500.00 → cambio $178.80 | Igual ✓ |
| B (vendedor, A-202612-000015) | $749.00 + $1,249.00 con precio manual $1,000.00 (−19.94 %, autorizado) = $1,749.00; promoción −$100.00 | Total $1,649.00; tarjeta $1,000 + efectivo $700 → cambio $51.00; partes iguales $824.50 / $824.50; 70/30 → $1,154.30 / $494.70 | Igual ✓ |
| C (gerente, quedó como cotización C-202612-000006) | 3 × $129 + $89 + $1,249 = $1,725.00 − $100 = $1,625.00; sin la promoción $1,725.00; en Mayoreo $387 + $89 + $1,139 = $1,615.00; promoción de nuevo → $1,515.00 | Igual | Igual ✓ |
| D (vendedor, A-202612-000016) | $189.00, efectivo $100.00 | Deuda $89.00; después pago de $89.00 → Pagada | Igual ✓ |
| Reembolso de A-202612-000017 | $378.00: $100.00 en efectivo + $278.00 por transferencia | Pendiente $278.00 → sale de la lista; «Por devolver» baja de $18,103.35 a $17,725.35 | Igual ✓ |

## Hallazgos

### VENTAS-01 · El cobro en efectivo queda «Sin caja» aunque el cajero tiene su caja abierta
- **Severidad:** Alto
- **Tipo:** Funcional / Datos
- **Dónde:** `/pos/ventas/nueva` → Cobrar → «Sesión de caja»
- **Pasos para reproducir:**
  1. Como Audit Vendedor Ventas, abre la caja «Audit Caja Ventas» en `/pos/caja` (es su única caja abierta).
  2. En la venta agrega productos, pulsa «Cobrar» y elige «Efectivo».
  3. Mira el campo «Sesión de caja».
- **Qué debería hacer:** con una sola caja abierta del usuario, el efectivo se vincula a esa caja, o se avisa antes de cobrar (odd/tasks/pay-in-store-hold.md L7–L9: «CASH counter payments send the user's OPEN cash session; with none, warn before charging»). El pago de deudas ya lo hace (VENTAS «Lo que funciona bien»).
- **Qué hace:** el campo muestra «Sin caja» y el texto «Si no eliges ninguna, el cobro queda sin vincular». «Confirmar cobro» está activo. El cajero tiene que abrir el selector (opción cortada «Audit Caj…») para vincular el cobro. En 390 px el selector ni se ve: queda debajo de los 7 métodos de pago y el botón «Confirmar cobro» sigue activo. El efectivo cobrado así no entra en ninguna caja, y el corte lo verá como sobrante (pay-in-store-hold L7).
- **Evidencia:** `shots/ventas/44-cartA-cash-500.png`, `shots/ventas/45-session-options.png`, `shots/ventas/136-m-payment.png`, contraste `shots/ventas/121-debt-cash.png`
- **Responsable probable:** Frontend (preselección del selector de caja en el cobro de mostrador).

### VENTAS-02 · El cajero no puede cerrar ni descartar pestañas de venta
- **Severidad:** Alto
- **Tipo:** Permisos / Funcional
- **Dónde:** `/pos/ventas/nueva` → ✕ de la pestaña → «Cerrar y descartar»
- **Pasos para reproducir:**
  1. Como Audit Vendedor Ventas (rol Cashier por defecto), abre una segunda venta con «+».
  2. Cierra la pestaña que tiene productos («Cerrar y descartar») o una pestaña vacía.
- **Qué debería hacer:** la pestaña se cierra y el borrador se descarta (odd/tasks/pos-sale-ux-redesign.md T4a «close-tab confirmation»). Si el rol no lo permite, no se ofrece la ✕, o se explica en español.
- **Qué hace:** `DELETE /sales/drafts/:id` responde 403 y aparece un aviso en inglés: «Error · Insufficient permissions». La pestaña se queda abierta, tanto la que tiene productos como la vacía. Los borradores se acumulan y el cajero no puede limpiarlos; tampoco puede «Vaciar venta» de forma permanente si no es quitando producto por producto. El rol Cashier no tiene `delete:Sale`.
- **Evidencia:** `shots/ventas/70-close-tab-confirm.png`, `shots/ventas/71-after-discard.png`, `shots/ventas/72-close-empty-tab-seller.png`
- **Responsable probable:** Por definir. Backend o roles: permitir que el cajero borre sus propios borradores. Frontend: ocultar o explicar la acción y traducir el error.

### VENTAS-03 · «Cancelar venta» falla siempre en ventas de mostrador y pide «Reintenta»
- **Severidad:** Alto
- **Tipo:** Funcional
- **Dónde:** `/pos/ventas/:id` → ⋮ «Más acciones de la venta» → «Cancelar venta…»
- **Pasos para reproducir:**
  1. Como Audit Gerente Ventas, abre la venta A-202612-000014 (cobrada en mostrador, que queda «Entregada» automáticamente).
  2. Pulsa ⋮ → «Cancelar venta…» → «Cancelar venta».
- **Qué debería hacer:** cancelar la venta y dejar el reembolso pendiente, o no ofrecer la acción y explicar por qué no se puede (criterio UX; odd/handoff/06 §1: «created only by cancelling a confirmed sale that had money paid»).
- **Qué hace:** el servidor responde 409 `SALE_DELIVERED_CANNOT_CANCEL` y el POS dice «No se pudo cancelar la venta · Reintenta en unos segundos.». Reintentar nunca funciona. Toda venta cobrada en mostrador sin «Entrega a domicilio» nace «Entregada», así que en la práctica ninguna venta de mostrador se puede cancelar ni reembolsar. Solo se pudo con A-202612-000017, cobrada con «Entrega a domicilio».
- **Evidencia:** `shots/ventas/98-cancel-dialog.png`, `shots/ventas/99-canceled-detail.png`
- **Responsable probable:** Frontend (mensaje y visibilidad de la acción) + Por definir (regla de negocio: cómo se devuelve una venta de mostrador).

### VENTAS-04 · Venta con deuda pagada en parte con tarjeta o transferencia: el POS la ofrece y el servidor la rechaza
- **Severidad:** Alto
- **Tipo:** Funcional
- **Dónde:** `/pos/ventas/nueva` → Cobrar con cliente asignado
- **Pasos para reproducir:**
  1. Asigna un cliente (Carmen Prueba Ubicación) y agrega «Arena Sanitaria Aglomerante 10 kg» ($189.00).
  2. Pulsa «Cobrar», elige «Tarjeta débito» y escribe $100.00. Opcional: «Agregar fecha de vencimiento».
  3. Pulsa «Confirmar cobro · Deuda $89.00».
- **Qué debería hacer:** registrar la venta con $100.00 pagados y $89.00 de deuda, igual que con efectivo (que sí funciona: A-202612-000016), o no ofrecer la deuda con ese método y decirlo antes.
- **Qué hace:** el modal muestra «Deuda a generar: $89.00» y el botón activo. Al confirmar, el servidor responde 422 `PAYMENT_AMOUNT_INSUFFICIENT` y el modal dice «Agrega un pago en efectivo o ajusta los montos para cubrir el total». Pasa con el gerente y con el vendedor, con y sin fecha de vencimiento.
- **Evidencia:** `shots/ventas/89-credit-success.png`, `shots/ventas/93-mgr-card-partial-nodue.png`, `shots/ventas/94-seller-card-partial.png`; funciona con efectivo: `shots/ventas/92-seller-partial-result.png`
- **Responsable probable:** Por definir (Backend: ¿la regla es intencional? Frontend: alinear la validación y el texto).

### VENTAS-05 · Productos sin existencias se ven vendibles («Solo 0 disponibles» con «Agregar»)
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas/nueva` → tarjetas del catálogo
- **Pasos para reproducir:**
  1. Busca «Esterilizado para Gato 2».
  2. Mira la tarjeta y pulsa «Agregar».
- **Qué debería hacer:** que un producto agotado se vea no disponible (design/pos-sale-ux-redesign/BRIEF.md S10: «Out-of-stock products are visibly unavailable»).
- **Qué hace:** la tarjeta dice «Solo 0 disponibles» y el botón «Agregar» está activo. Al pulsarlo sale el aviso «Stock insuficiente. Disponible: 0». También dice «Solo 1 disponibles» (concordancia).
- **Evidencia:** `shots/ventas/16-nueva-admin.png`, `shots/ventas/140-add-out-of-stock.png`
- **Responsable probable:** Frontend.

### VENTAS-06 · Se puede vender a $0.00 sin ningún aviso
- **Severidad:** Medio
- **Tipo:** Datos / Funcional
- **Dónde:** `/pos/ventas/nueva` → «Arnés Acolchado para Paseo» → «Ver variantes»
- **Pasos para reproducir:**
  1. Busca «Arnés Acolchado» y pulsa «Ver variantes».
- **Qué debería hacer:** un producto sin precio no debería venderse a $0 sin aviso (criterio UX y de dinero).
- **Qué hace:** las variantes Chico, Mediano y Grande cuestan «$0.00» y se pueden agregar. La tarjeta dice «Desde $0.00». Un borrador del Super Admin ya tiene una línea «Arnés Acolchado para Paseo 1 × $0.00». Lo mismo pasa con «Collar ajustable» y «Collar Ajustable de Nailon».
- **Evidencia:** `shots/ventas/143-variants-zero-price.png`, `shots/ventas/16-nueva-admin.png`
- **Responsable probable:** Por definir (datos de catálogo + Frontend o Backend: bloquear o avisar al vender a $0).

### VENTAS-07 · Una venta pagada en parte se muestra como «Impaga»
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas` (columna Pago, filtro «Estado de pago») y `/pos/ventas/:id` (insignia)
- **Pasos para reproducir:**
  1. En Filtros elige «Estado de pago: Parcial».
  2. Mira las insignias de las filas, o abre A-202612-000016 después de pagar $100.00 de $189.00.
- **Qué debería hacer:** el filtro y la insignia deberían usar la misma palabra; «Impaga» sugiere que no se pagó nada (criterio UX; odd/tasks/sales-history-redesign.md S5 deja abierta la decisión de unificar).
- **Qué hace:** el filtro dice «Parcial» y las filas dicen «Impaga» (#24: total $34.20, deuda $17.20). Las ventas a crédito sin pago dicen «Deuda». El filtro de entrega dice «Pendiente» y la insignia «No entregada».
- **Evidencia:** `shots/ventas/04-filter-Parcial.png`, `shots/ventas/119-detail-16-debt.png`
- **Responsable probable:** Por definir (decisión del owner) → Frontend.

### VENTAS-08 · El folio corto «#10» se repite cada mes y se mezclan dos formatos
- **Severidad:** Medio
- **Tipo:** UX/UI / Datos
- **Dónde:** `/pos/ventas` (columna Venta y filtro Folio)
- **Pasos para reproducir:**
  1. En el historial hay dos filas «#10»: A-202612-000010 (4 dic) y A-202611-000010 (4 nov).
  2. En Filtros → Folio escribe «#10» y pulsa Enter.
- **Qué debería hacer:** que el folio de la lista identifique la venta sin ambigüedad y que sea el mismo en todas las pantallas (criterio UX).
- **Qué hace:** «#10» solo encuentra la venta del mes actual (la petición va como `folio=A-202612-000010`). Las ventas de noviembre aparecen como «#89», «#10», «#6», todas mezcladas. El cobro, el detalle de la cotización y Reembolsos muestran el folio completo «A-202612-000014»; el historial y el detalle muestran «#14». Además, escribir en el campo Folio no hace nada hasta pulsar Enter, y no hay ninguna indicación de eso.
- **Evidencia:** `shots/ventas/03-list-folio-10.png`, `shots/ventas/108-refunds-list.png`, `shots/ventas/46-cartA-success.png`
- **Responsable probable:** Frontend.

### VENTAS-09 · La pestaña «Todas» oculta las ventas canceladas
- **Severidad:** Medio
- **Tipo:** UX/UI / Datos
- **Dónde:** `/pos/ventas` → pestaña «Todas»
- **Pasos para reproducir:**
  1. Abre «Todas» (86 al empezar la auditoría).
  2. En Filtros elige «Cancelada»: aparecen 11 más (#86, #85, #84, #79…).
- **Qué debería hacer:** «Todas» debería incluirlas, o llamarse «Confirmadas» (criterio UX).
- **Qué hace:** «Todas · 86» es lo mismo que el filtro «Confirmada» (86 ventas, $54,661.03). Las canceladas solo se ven si se filtran.
- **Evidencia:** `shots/ventas/01-list-desktop.png`, `shots/ventas/04-filter-Cancelada.png`
- **Responsable probable:** Frontend (nombre o filtro por defecto) / Backend (estado por defecto de `GET /sales`).

### VENTAS-10 · El filtro «Borrador» muestra filas sin sentido y lleva a «No encontramos la venta»
- **Severidad:** Medio
- **Tipo:** Funcional
- **Dónde:** `/pos/ventas` → Filtros → Estado «Borrador»
- **Pasos para reproducir:**
  1. Elige «Borrador».
  2. Abre cualquier fila.
- **Qué debería hacer:** no ofrecer borradores en el historial, o mostrarlos con datos útiles y un enlace que funcione (criterio UX).
- **Qué hace:** aparecen 15 filas con «Sin folio · Sin estado · **Entregada** · $0.00 · Fecha no disponible», algunas de otros cajeros. Al abrir una fila sale «No encontramos la venta · Puede que se haya eliminado…» (`GET /sales/:id` → 404).
- **Evidencia:** `shots/ventas/11-drafts-in-history.png`, `shots/ventas/11b-draft-row-click.png`
- **Responsable probable:** Frontend (quitar la opción) / Backend (`deliveryStatus` DELIVERED en borradores).

### VENTAS-11 · Cancelar una venta no pide motivo y el aviso dice «reembolsados» sin haber devuelto nada
- **Severidad:** Medio
- **Tipo:** Datos / UX/UI
- **Dónde:** `/pos/ventas/:id` → «Cancelar venta…»
- **Pasos para reproducir:**
  1. Como gerente, cancela A-202612-000017 ($378.00, con entrega a domicilio pendiente).
- **Qué debería hacer:** pedir el motivo (existen «Solicitud del cliente», «Error en el pedido», «Sin existencias», «Venta duplicada» y «Otro»; odd/handoff/06 §3) y avisar que queda un reembolso pendiente (criterio UX).
- **Qué hace:** el diálogo solo tiene texto, sin motivo (el texto aparece dos veces en el árbol accesible), y botones «Cancelar» / «Cancelar venta». La venta queda con «Motivo: Solicitud del cliente», que nadie eligió. El aviso dice «Venta cancelada · $378.00 reembolsados · 2 unidades restauradas», pero el detalle muestra «Pendiente $378.00»: todavía no se devolvió nada.
- **Evidencia:** `shots/ventas/98-cancel-dialog.png`, `shots/ventas/103-detail-17-canceled.png`
- **Responsable probable:** Frontend.

### VENTAS-12 · «Agregar comentario» visible para gerente y cajero, pero el guardado da 403
- **Severidad:** Medio
- **Tipo:** Permisos
- **Dónde:** `/pos/ventas/:id` → Historial → «Agregar comentario»
- **Pasos para reproducir:**
  1. Como Audit Gerente Ventas (rol Manager), abre A-202612-000017, pulsa «Agregar comentario», escribe y pulsa «Guardar».
- **Qué debería hacer:** guardar el comentario, o no ofrecer el botón a quien no puede (odd/handoff/06 §3: «Comments stay allowed»).
- **Qué hace:** `POST /sales/:id/comments` responde 403 y el aviso dice «Error · No se pudo guardar el comentario», sin decir que falta permiso. El vendedor también ve el botón. Con Super Admin funciona (comentario en A-202612-000015).
- **Evidencia:** `shots/ventas/106-comment-saved.png`, `shots/ventas/107-admin-comment.png`
- **Responsable probable:** Por definir (permiso de comentarios en los roles Manager y Cashier) + Frontend (ocultar o explicar).

### VENTAS-13 · El detalle de venta no explica descuentos ni precios manuales
- **Severidad:** Medio
- **Tipo:** UX/UI / Datos
- **Dónde:** `/pos/ventas/:id` → Productos y Totales
- **Pasos para reproducir:**
  1. Abre A-202612-000015 (promoción −$100 y precio manual autorizado) y #9 (A-202612-000009).
- **Qué debería hacer:** mostrar el motivo del descuento, como en la venta: nombre de la promoción, «Otros descuentos» (odd/tasks/pos-sale-ux-redesign.md S6). En una línea con precio manual, mostrar el precio de lista tachado, no $0.00.
- **Qué hace:** Totales dice «Descuentos −$100.00» sin nombrar la promoción. En #9 las dos líneas «PRECIO MANUAL» muestran tachado «$0.00» (el backend manda `originalPriceCents: 0`) y «Descuentos −$100.00» sin origen. No se ve quién autorizó el precio manual ni por qué (el backend lo guarda pero no lo expone; handoff 44 §5).
- **Evidencia:** `shots/ventas/12-detail-9.png`, `shots/ventas/97-detail-15.png`
- **Responsable probable:** Frontend (texto) + Backend (promoción aplicada y auditoría en el detalle confirmado).

### VENTAS-14 · El detalle registra el efectivo entregado como si fuera el cobro
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas/:id` → Historial y «Pagos registrados»
- **Pasos para reproducir:**
  1. Abre A-202612-000014 (total $321.20, entregó $500.00, cambio $178.80).
- **Qué debería hacer:** distinguir lo cobrado ($321.20) de lo entregado ($500.00) (criterio UX).
- **Qué hace:** el Historial dice «Cobro de $500.00 en Efectivo» y «Pagos registrados» muestra «Efectivo $500.00», mientras Totales dice «Pagado $321.20 · Cambio $178.80». En A-202612-000015 pasa igual: «Efectivo $700.00» con un cobro real de $649.00.
- **Evidencia:** `shots/ventas/95-seller-detail-14.png`, `shots/ventas/97-detail-15.png`
- **Responsable probable:** Frontend.

### VENTAS-15 · Al asignar un cliente, el único botón dice «Cancelar», pero el cliente ya quedó asignado
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas/nueva` → «Asignar cliente»
- **Pasos para reproducir:**
  1. Pulsa «Asignar cliente», busca «Rosa Mendoza» y elígela.
  2. Pulsa «Cancelar».
- **Qué debería hacer:** cerrar con «Listo» o «Usar este cliente». «Cancelar» debería deshacer la asignación (criterio UX).
- **Qué hace:** la asignación se guarda en cuanto eliges al cliente (`PUT …/customer`). El panel queda con «Dirección de envío» y un solo botón, «Cancelar». Al pulsarlo, el cliente sigue asignado. Tampoco aparece el aviso que pedía el rediseño al asignar cliente (T4c).
- **Evidencia:** `shots/ventas/58-customer-assigned.png`, `shots/ventas/59-after-cancel-customer.png`
- **Responsable probable:** Frontend.

### VENTAS-16 · Métodos de pago duplicados en el cobro
- **Severidad:** Medio
- **Tipo:** UX/UI / Datos
- **Dónde:** Cobrar venta y Cobrar deuda → «Métodos de pago»
- **Pasos para reproducir:**
  1. Abre el cobro de cualquier venta.
- **Qué debería hacer:** una opción por forma de pago (criterio UX).
- **Qué hace:** aparecen 7 opciones: «Efectivo» y «Efectivo en mostrador»; «Tarjeta crédito», «Tarjeta débito» y «Tarjeta de débito y crédito»; «Transferencia» y «Transferencia SPEI». El cajero no sabe cuál usar. En 390 px ocupan toda la pantalla.
- **Evidencia:** `shots/ventas/28-cobrar-modal.png`, `shots/ventas/120-debt-modal.png`
- **Responsable probable:** Por definir (métodos configurados en Admin y métodos fijos del POS).

### VENTAS-17 · El catálogo no actualiza las existencias después de cobrar
- **Severidad:** Medio
- **Tipo:** Funcional
- **Dónde:** `/pos/ventas/nueva` → catálogo
- **Pasos para reproducir:**
  1. Vende 1 «Alimento para Peces Tropicales 100 g» (decía «30 disponibles»).
  2. Cierra «Cobro confirmado» y mira la tarjeta. Luego recarga.
- **Qué debería hacer:** mostrar 29 al terminar el cobro (criterio UX).
- **Qué hace:** sigue diciendo «30 disponibles» hasta recargar la página; después dice «29 disponibles».
- **Evidencia:** `shots/ventas/46-cartA-success.png`
- **Responsable probable:** Frontend (refrescar el catálogo después del cobro).

### VENTAS-18 · Liquidar reembolso: «Registrar como salida de mi caja» viene apagado y habla de efectivo con cualquier método
- **Severidad:** Medio
- **Tipo:** Datos / UX/UI
- **Dónde:** `/pos/reembolsos` → ⋮ «Liquidar…»
- **Pasos para reproducir:**
  1. Como cajero con caja abierta, abre «Liquidar» en A-202612-000017.
  2. Mira el interruptor. Cambia el método a «Transferencia».
- **Qué debería hacer:** con caja abierta y devolución en efectivo, vincularla por defecto (odd/handoff/06 §7: «From the POS with an open session, send `cashSessionId`»). Ocultar o adaptar el interruptor si el método no es efectivo.
- **Qué hace:** el interruptor arranca «Desactivado» y se vuelve a apagar después de cada liquidación. Con «Transferencia» sigue diciendo «La devolución aparece como salida de efectivo en tu caja abierta».
- **Evidencia:** `shots/ventas/110-settle-panel.png`, `shots/ventas/116-settle-final-ready.png`
- **Responsable probable:** Frontend.

### VENTAS-19 · El encabezado del carrito corta el nombre del cliente
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas/nueva` → encabezado del carrito (1440 px)
- **Pasos para reproducir:**
  1. Asigna «Carmen Prueba Ubicación» y mira el encabezado del carrito.
- **Qué debería hacer:** que se lea quién es el cliente, que es lo primero que el cajero revisa (design/pos-sale-ux-redesign/BRIEF.md S5: «customer (tap to change)»).
- **Qué hace:** se ve «Car… / Masc…». Sin cliente, se lee «Venta sin c… / Asignar clien…». El botón mide 98 a 144 px aunque hay espacio. El aviso de descuento también se corta: «Descuentos · $100 de descuent…».
- **Evidencia:** `shots/ventas/91-header-customer-truncated.png`, `shots/ventas/24-cart-1-added.png`, `shots/ventas/16-nueva-admin.png`
- **Responsable probable:** Frontend.

### VENTAS-20 · «Cobro confirmado» no ofrece imprimir el ticket ni abrir la venta
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas/nueva` → diálogo «Cobro confirmado»
- **Pasos para reproducir:**
  1. Cobra cualquier venta.
- **Qué debería hacer:** dar acceso directo al recibo o a la venta (criterio UX de punto de venta).
- **Qué hace:** solo muestra Folio, Total, Pagado, Cambio, «Confirmado: 5/12/2026, 8:58:32 a.m.» y «Cerrar». Para imprimir hay que ir a Ventas, buscar la venta y usar ⋮ → «Recibo ticket».
- **Evidencia:** `shots/ventas/46-cartA-success.png`
- **Responsable probable:** Frontend.

### VENTAS-21 · El contador del catálogo no cambia con la búsqueda ni con los filtros
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas/nueva` → «Catálogo de productos · 103 productos»
- **Pasos para reproducir:**
  1. Busca «Acondicionador» (1 resultado), activa «Con existencias» (94) o busca «zzzzzz» (0).
- **Qué debería hacer:** decir «1 de 103» (design/pos-sale-ux-redesign/BRIEF.md S3).
- **Qué hace:** siempre dice «103 productos». El conteo real solo está en el selector («Todas las categorías · 1»). El estado vacío dice «No hay productos habilitados para POS con ese término», que es jerga.
- **Evidencia:** `shots/ventas/24-cart-1-added.png`, `shots/ventas/141-con-existencias.png`, `shots/ventas/142-catalog-empty.png`
- **Responsable probable:** Frontend.

### VENTAS-22 · Textos con errores o repetidos
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** varios
- **Pasos para reproducir:** abre las pantallas indicadas.
- **Qué debería hacer:** español correcto, sin repeticiones (criterio UX).
- **Qué hace:**
  - «Solo 1 disponibles» / «Solo 0 disponibles» (catálogo).
  - «El descuento se aplicará a los 1 producto del carrito» (Descuento global).
  - En Filtros: «Estado» como sección y otra vez como campo.
  - En el cobro sin cliente: «Asigna un cliente para registrar una venta con deuda» dos veces seguidas, visible antes de agregar ningún pago.
  - En «Entrega a domicilio» con el cliente ya asignado pero sin dirección: «asigna cliente y dirección primero · Asignar cliente».
  - Descuento por línea: «Aplica un porcentaje del 0 al 100» frente a «Rango válido: mayor a 0 y hasta 100».
- **Evidencia:** `shots/ventas/16-nueva-admin.png`, `shots/ventas/67-global-discount.png`, `shots/ventas/02-list-filters.png`, `shots/ventas/28-cobrar-modal.png`, `shots/ventas/60-card-overpay.png`
- **Responsable probable:** Frontend.

### VENTAS-23 · Accesibilidad: botones sin nombre, textos en inglés y sin región principal
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** cobro, historial, encabezados
- **Pasos para reproducir:** revisa los nombres accesibles con un lector de pantalla o el inspector.
- **Qué debería hacer:** todos los botones con nombre en español; una región principal por página (BRIEF de auditoría: «labels»).
- **Qué hace:**
  - La ✕ del panel «Cobrar venta» y la papelera de cada método agregado no tienen nombre (`""`).
  - La paginación del historial se anuncia «First Page», «Previous Page», «Page 2»…
  - Los selectores de lista de precios y de rol se anuncian «Show popup».
  - Ninguna página tiene la región principal `<main>`.
  - En la venta, la búsqueda no recibe el foco al entrar (el rediseño S7 lo pedía).
  - Los avisos emergentes de la barra lateral («Buscar…», «Nueva venta») quedan pegados encima del catálogo al moverse con Tab.
- **Evidencia:** `shots/ventas/153-keyboard-focus.png`, `shots/ventas/30-session-picker.png`
- **Responsable probable:** Frontend.

### VENTAS-24 · Formatos de fecha mezclados y ticket con nombre de archivo ilegible
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** detalle y cobro
- **Pasos para reproducir:**
  1. Compara las fechas de #15 («Hoy a las 09:03»), #80 («18/11/2026 18:02:05») y del cobro («5/12/2026, 8:58:32 a.m.»).
  2. En el detalle pulsa ⋮ → «Recibo ticket».
- **Qué debería hacer:** un solo formato de fecha y un archivo con el folio en el nombre (criterio UX).
- **Qué hace:** hay tres formatos distintos, uno con segundos. El ticket se descarga como «1bc8029a-2463-410b-88b9-828d925f68e8.pdf».
- **Evidencia:** `shots/ventas/118-hold-80.png`, `shots/ventas/46-cartA-success.png`, `shots/ventas/14-after-ticket.png`
- **Responsable probable:** Frontend.

### VENTAS-25 · El selector de caja del cobro es demasiado angosto
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** Cobrar venta → «Sesión de caja»
- **Pasos para reproducir:**
  1. Abre el selector con una caja abierta.
- **Qué debería hacer:** que se lea el nombre de la caja (criterio UX).
- **Qué hace:** el campo mide 98 px y la opción se corta en «Audit Caj…». El texto completo «Audit Caja Ventas · abierta 8:55» solo se lee después de elegirla.
- **Evidencia:** `shots/ventas/45-session-options.png`
- **Responsable probable:** Frontend.

### VENTAS-26 · La columna «Productos» del historial muestra el estado de entrega
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas` → columna «Productos»
- **Pasos para reproducir:**
  1. Mira la columna «Productos».
- **Qué debería hacer:** el título debería describir el contenido, por ejemplo «Entrega» (criterio UX).
- **Qué hace:** bajo «Productos» aparecen «Entregada / No entregada». El filtro se llama «Entrega».
- **Evidencia:** `shots/ventas/01-list-desktop.png`
- **Responsable probable:** Frontend.

### VENTAS-27 · La columna «Desc.» del detalle muestra el descuento por pieza y el conteo dice «artículos»
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas/:id` → tabla Productos
- **Pasos para reproducir:**
  1. Abre A-202612-000014.
- **Qué debería hacer:** que quede claro si el descuento es por pieza o por línea. Usar «productos / unidades» como en la venta (design/pos-sale-ux-redesign/BRIEF.md S10).
- **Qué hace:** la línea «× 2 · $116.10 · Desc. −$12.90 · $232.20» no deja ver que el descuento de la línea fue $25.80. El encabezado dice «2 artículos» (son 2 productos y 3 unidades).
- **Evidencia:** `shots/ventas/95-seller-detail-14.png`
- **Responsable probable:** Frontend.

### VENTAS-28 · El calendario de vencimiento no marca los días pasados
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** Cobrar venta → «Agregar fecha de vencimiento» → «Elegir fecha»
- **Pasos para reproducir:**
  1. Abre el calendario y pulsa el 1 de diciembre.
- **Qué debería hacer:** los días pasados deberían verse desactivados (criterio UX).
- **Qué hace:** del 1 al 4 de diciembre se ven igual que los demás días. Al pulsarlos no pasa nada y no hay ningún mensaje.
- **Evidencia:** `shots/ventas/86-date-picker.png`, `shots/ventas/87-past-due.png`
- **Responsable probable:** Frontend.

### VENTAS-29 · La búsqueda del historial no dice qué busca y no encuentra productos
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/ventas` → «Buscar ventas…»
- **Pasos para reproducir:**
  1. Busca «Paola»: aparecen 4 resultados.
  2. Busca «Ibuprofeno», que está en la venta #9.
- **Qué debería hacer:** que el texto de ayuda diga qué campos se buscan (folio, cliente…) (criterio UX).
- **Qué hace:** con «Ibuprofeno» sale «Ningún resultado para «Ibuprofeno»». La ayuda solo dice «Buscar ventas…».
- **Evidencia:** `shots/ventas/07-search-empty.png`
- **Responsable probable:** Frontend.

## No probado

- **Cambiar el plazo de un apartado y «Vencer apartado ahora»:** No probado (envía WhatsApp; lo prueba el owner). Además, en la base no hay ningún apartado vigente: #80 está «Apartado vencido · revisar» (se revisó en solo lectura: insignia, tarjeta «Apartado» y «Registrar pago») y #77 y #78 están pagadas. Un apartado «pagar en tienda» solo nace de pedidos del bot, no desde el POS.
- **«Pasar a pedido» a fondo** (paquetería, reparto, ajuste del envío): pertenece a otra área. Solo se comprobó que abre con cliente y dirección («Pedido de Carmen Prueba Ubicación», 3 métodos de entrega, resumen $189.00).
- **Folio de cotización en el detalle de venta** y conversión cotización → venta: es del área de cotizaciones. La cotización C-202612-000006 quedó en borrador y no se convirtió (además, pide 3 «Acondicionador» con solo 1 en existencia).
- **Bloqueo del PIN tras 5 intentos:** solo se usó 1 intento fallido, para no bloquear 15 minutos el PIN del gerente.
- **Contenido del «Recibo A4»** (solo se descargó el ticket) y del corte de la caja «Audit Caja Ventas» (área caja).
- **Pantallas de 1366 px y ultrawide:** solo 1440 y 390.
- **Correo:** nada de lo probado envía correo a clientes.
- **Ventas con entrega a domicilio** después del cobro (estados Enviada/Entregada).

## Datos creados

| Tipo | Nombre / folio | Id | Notas |
|---|---|---|---|
| Usuario | Audit Vendedor Ventas (`nocheblanca92+audit-ventas-1@gmail.com`) | 956b499f-765f-42fb-8894-33ad53579782 | Rol Cashier, Sucursal Centro. Nombre distinto a «Audit Vendedor» porque el área roles ya creó uno con ese nombre. |
| Usuario | Audit Gerente Ventas (`nocheblanca92+audit-ventas-2@gmail.com`) | a2e95145-a5e3-458c-b157-589974442d26 | Rol Manager. Tiene PIN de autorización desde el 5 dic. |
| Caja | Audit Caja Ventas | 3cdf81a4-092a-4562-b379-ca3db228d8fe | Creada por Audit Gerente Ventas |
| Sesión de caja | Audit Caja Ventas, fondo $500.00 | 4d059a43-a28a-438d-bd42-538152685a6b | Abierta por Audit Vendedor Ventas a las 08:55. **Quedó abierta.** |
| Venta | A-202612-000014 ($321.20, efectivo, cambio $178.80) | 7714e14f-6bf2-4bd6-8bbc-613b88cdece9 | El intento de cancelarla falló (VENTAS-03) |
| Venta | A-202612-000015 ($1,649.00, tarjeta + efectivo, precio manual autorizado) | 345a4be7-6c21-4823-b86d-f7aa873c245a | Comentario de Super Admin «Audit comentario ventas (admin)» |
| Venta | A-202612-000016 ($189.00, $100 + $89 de deuda pagada) | cb7132f6-b5f0-4d41-8550-0ae13eb5626e | |
| Venta | A-202612-000017 ($378.00, entrega a domicilio) | 19d5ed7f-65ba-4980-9543-b902d718f2b7 | Cancelada. Reembolso cmxajyn0p0000r9jf7uc2yna9 liquidado: $100 en efectivo + $278 por transferencia «AUDIT-SPEI-1» |
| Cotización | C-202612-000006 ($1,615.00, Mayoreo, nota «Audit nota cotización ventas») | 90d6d309-29d6-4107-bfdb-dcf16a94aec1 | Creada desde la venta |
| Borradores abiertos | Audit Vendedor Ventas: «Alimento para Cachorro Raza Mediana 3 kg» | e174fa1a-153d-4213-8f46-5ea9ee28e169 | No se pudo descartar (VENTAS-02) |
| Borradores abiertos | Audit Gerente Ventas: «Arena Sanitaria» + Carmen Prueba Ubicación + dirección; y uno vacío | efc2b387-7e5f-4a90-a4b7-fb5167502d70 | |
| Ajuste temporal | `/sistema/punto-de-venta` «Pedir gerente si el precio baja más de 10 %» | — | Activo de 08:57 a 09:20 (CDMX); **vuelto a «Nunca»** (`null`) a las 09:20 |
