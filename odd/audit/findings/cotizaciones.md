# Auditoría · Área `cotizaciones` (Cotizaciones, Promociones, Pedidos por reposición)

- **Fecha**: 2026-12-05 (zona de la sucursal: America/Mexico_City)
- **Entorno**: preview http://localhost:4173 (build `--mode development`) → API http://localhost:3003, base de dev, Sucursal Centro.
- **Pantallas cubiertas**: `/pos/cotizaciones` (lista, pestañas, búsqueda, filtros, acciones por fila), `/pos/cotizaciones/nueva`, `/pos/cotizaciones/:id` (borrador, enviada, expirada, cancelada, convertida, venta descartada), PDF de la cotización, «Enviar por email», «Marcar como enviado», «Convertir en venta», «Pasar a cotización» desde el punto de venta; `/pos/promociones` (lista, filtros, columnas, Editar/Finalizar/Eliminar), `/pos/promociones/crear/:type` para los 4 tipos (+ uno manual), `/pos/promociones/:id` (edición, cupo, fechas); aplicación de cada tipo en `/pos/ventas/nueva`; `/pos/pedidos-reposicion` (5 pestañas, búsqueda, detalle de cada estado, diálogo de cancelación, id inexistente).
- **Usuarios usados**: Super Admin (admin@…), **Audit Cajero Cotizaciones** (rol Cashier), **Audit Gerente Cotizaciones** (rol Manager).
- **Tamaños**: 1440×900 en todo; 390×844 en listas y detalles principales; modo oscuro revisado en detalle de cotización, lista de promociones y lista de pedidos.
- **Fuentes de «qué debería hacer»**: `odd/tasks/quotation-sale-conversion.md`, `odd/tasks/quotations-visual-adaptation.md`, `odd/tasks/restock-backorder.md`, `odd/tasks/promotion-capacity-alerts.md`, `odd/handoff/26-restock-backorder.md`, `odd/handoff/46-quotation-folio.md`, código/contratos del frontend y criterio UX. Los documentos del backend (`houndfe-backend/docs/quotations-frontend.md`, `promotions-frontend.md`) **no se pudieron leer**: la política de seguridad del agente bloqueó el acceso a esa ruta.
- **Scripts**: `odd/audit/scripts/cotizaciones/` · **Capturas**: `odd/audit/shots/cotizaciones/`.

## Resumen

| Severidad | Cantidad |
| --- | --- |
| Crítico | 0 |
| Alto | 4 |
| Medio | 11 |
| Bajo | 11 |
| **Total** | **26** |

**Lo que funciona bien**
- Crear una cotización completa: cliente nuevo desde la misma pantalla, productos, cantidades, precio manual, promoción manual, vencimiento y notas. Todo queda guardado al recargar. El total cuadra al centavo: $1,055.00 − $77.60 = $977.40.
- El folio `C-AAAAMM-NNNNNN` aparece en la lista, en el detalle y en el PDF. El PDF se llama `cotizacion-C-202612-000001.pdf`. La búsqueda por folio completo, por prefijo (`c-202612`) y por número (`3` → todos los `…-000003`) sigue el handoff 46.
- «Enviar por email» salió hacia el alias de auditoría (respuesta 200, `sentTo` correcto, aviso «Cotización enviada»). «Marcar como enviado» funciona sin cliente, y el botón de email se desactiva con un aviso claro.
- Cotización → venta y venta → cotización conservan productos, precios y descuentos al centavo: $227.95 → $227.95, $218.30 → $218.30 y vuelta. La venta lleva `quotationFolio`. La cotización convertida queda en solo lectura con «Ver venta». Si la venta se descarta, muestra «Venta descartada» y «Convertir de nuevo».
- En el punto de venta los 4 tipos de promoción aplican con el descuento exacto. Prueba con el cliente de auditoría:
  - 20 % en Peine: −$13.80.
  - 2x1 en Hueso: −$139.00.
  - Avanzada Plato → Premios 50 %: −$39.50.
  - $50 sobre el pedido desde $300.
  - Total: $575.00 → $332.70.
- Las promociones dejan de aplicar cuando corresponde: al quitar el cliente, al reprogramarlas para mañana y al finalizarlas, en cuanto el carrito cambia.
- Permisos de la lista y las rutas: el cajero no ve Cotizaciones (403 por URL directa) ni «Pasar a cotización». En promociones solo puede leer: no ve «Nueva promoción» ni acciones por fila. En pedidos por reposición lee pero no tiene «Cancelar pedido». El gerente ve y puede usar todo.
- Pedidos por reposición: las pestañas y conteos coinciden con la API. Cada estado muestra su información (lugar en la fila, apartado, venta, vencido, motivo de cancelación). Un id inexistente muestra un estado vacío claro. A 390 px no hay desbordes horizontales en ninguna pantalla del área.

## Hallazgos

### COT-01 · Editar una promoción alarga su vigencia un día cada vez que se guarda
- **Severidad**: Alto
- **Tipo**: Datos
- **Dónde**: `/pos/promociones/:id` → campo «Fecha de fin» y botón «Guardar cambios»
- **Pasos para reproducir**:
  1. Crear una promoción con vigencia del 5 al **31 de diciembre de 2026**. Se guarda como `endDate 2027-01-01T05:59:59.999Z`, es decir, 31 dic a las 23:59 hora local.
  2. Abrir la promoción. El formulario muestra «Fecha de fin: **1 de enero de 2027**».
  3. Sin tocar nada, pulsar «Guardar cambios».
- **Qué debería hacer**: mostrar la fecha guardada (31 dic) y no cambiar ningún dato si el usuario no tocó nada (criterio UX/datos; en `promotion-capacity-alerts.md` un PATCH «omite para conservar»).
- **Qué hace**: el PATCH envía la fecha corrida y la API devuelve `endDate 2027-01-02T05:59:59.999Z`. La promoción ahora termina el 1 de enero a las 23:59. Cada guardado suma otro día. Afecta a todas las promociones existentes, porque todas guardan el fin a las 05:59:59Z. Por ejemplo, «$100 de descuento en compras mayores a $1,000» termina el 24 dic local, el formulario mostraría 25 y al guardar quedaría hasta el 25. Resultado: descuentos aplicados días de más, o sea dinero perdido.
- **Evidencia**: `shots/cotizaciones/p1-detail-0.png`, `p1-detail-1.png` (formulario con «1 de enero de 2027»), `p1-after-nochange-save.png`; respuesta de la API registrada por el script `26-p-edit-dates.mjs nochange`.
- **Responsable probable**: Frontend. La fecha de fin se lee en UTC al cargar el formulario; la de inicio, a las 06:00Z, cae en el mismo día y por eso no se nota.

### COT-02 · Las cotizaciones no aplican promociones avanzadas ni de pedido que el punto de venta sí aplica
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/pos/cotizaciones/:id` (borrador), sección «Promociones» y «Resumen»
- **Pasos para reproducir**:
  1. Cotizar «Premios Pedigree Dentastix» + «Ratón con catnip». La promoción activa automática «Compra tu alimento y lleva un complemento a mitad de precio» es avanzada (compra Dentastix, obtén Ratón al 50 %).
  2. Ver la línea del Ratón: $69.00 sin descuento.
  3. Convertir en venta (C-202612-000003). En el punto de venta aparece «Compra tu alimento… · No aplicada por venir de una cotización» y «Volver a aplicar». Al reactivarla, el Ratón baja a $34.50 y el total de $227.95 a $193.45.
  4. Lo mismo con «Audit Promo Avanzada Plato y Premios 50%» y «Audit Promo Pedido $50 desde $300» (cotización C-202612-000009, cliente asignado, subtotal neto $315.60 ≥ $300): ninguna aplica en la cotización. En el carrito con los mismos productos y cliente sí aplican: −$39.50 y −$50.
- **Qué debería hacer**: la cotización debería mostrar al cliente el mismo precio que pagaría en mostrador, o avisar claramente que esas promociones no se cotizan (criterio UX). `quotation-sale-conversion.md` S3 solo menciona que no se trasladan al pasar de **venta → cotización** («order-level o lleva X paga Y»), y en ese caso se le muestra al cajero.
- **Qué hace**: se cotiza un precio más alto que el de mostrador sin ningún aviso. Al convertir, la regla «exacto por defecto» conserva el precio alto y suprime la promoción; el cajero tiene que reactivarla a mano.
- **Evidencia**: `q-filled-2.png` (Ratón sin descuento), `q2-pos-0.png` (promoción suprimida en el punto de venta), `q2-pos-advanced-applied.png`, `q6-with-manual-1.png`, `pos-promos-cart.png` (mismos tipos aplicados en el carrito).
- **Responsable probable**: Backend (motor de promociones de cotizaciones) / Por definir: decidir si se soportan o se avisa en la cotización y en el PDF.

### COT-03 · Las cotizaciones vencidas aparecen como «Borrador» o «Enviada» y la pestaña «Expiradas» siempre sale vacía
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/pos/cotizaciones` (pestañas «Borradores», «Enviadas», «Expiradas») y detalle de un borrador vencido
- **Pasos para reproducir**:
  1. Abrir la pestaña «Expiradas». Resultado: «Ningún resultado · Limpiar filtros», aunque no hay filtros.
  2. Abrir «Enviadas». Aparecen C-202611-000006, -000003, -000002 y C-202610-000002 con la etiqueta «Expirada».
  3. Abrir «Borradores». C-202611-000004 (venció el 20 nov) y C-202611-000005 (venció el 26 nov) aparecen como «Borrador». La API devuelve para ellas `effectiveStatus: "EXPIRED"`.
  4. Abrir C-202611-000004. Aparece la etiqueta «Borrador», el campo «Expira 20 de noviembre de 2026» se puede editar y el botón «Enviar cotización» está activo.
- **Qué debería hacer**: usar el estado efectivo, como ya hace `canConvertQuotation`, que no ofrece convertir. «Expiradas» debería listar las vencidas y un borrador vencido debería verse vencido (`quotation.types.ts:152`, `useConvertQuotationToSale.ts:58-66`).
- **Qué hace**: la pestaña filtra por el estado guardado, que nunca es EXPIRED porque la expiración se calcula al vuelo. Las vencidas se mezclan con las vigentes, y el cajero puede enviar por email un borrador vencido a un cliente real. No se pulsó: el email del cliente de prueba no es un alias de auditoría.
- **Evidencia**: `q-list-expiradas.png`, `q-list-borradores.png`, `q-draft-past-expiry.png`.
- **Responsable probable**: Frontend (etiqueta y botones con `status` en lugar de `effectiveStatus`) + Backend (el filtro `status=EXPIRED` de la lista no considera la expiración calculada).

### COT-04 · «15 días» guarda el vencimiento a medianoche UTC: el sistema la vence un día antes de lo que dicen el editor y el PDF
- **Severidad**: Alto
- **Tipo**: Datos
- **Dónde**: `/pos/cotizaciones/:id` → «Expira», botones «7 días / 15 días / 30 días» y selector de fecha; PDF
- **Pasos para reproducir**:
  1. El 5 dic, en el borrador C-202612-000001, pulsar «15 días».
  2. El editor muestra «20 de diciembre de 2026» y la API guarda `expiresAt 2026-12-20T00:00:00.000Z`.
  3. Enviar la cotización. El encabezado dice «Expira **19 dic 2026, 6:00 p.m.**» y la lista dice «19 dic, 18:00».
  4. El PDF enviado al cliente dice «Válido hasta **20 dic 2026**».
- **Qué debería hacer**: la fecha que ve el cliente, la del editor y el momento real de vencimiento deberían coincidir en la zona de la sucursal; por ejemplo, vencer el 20 dic a las 23:59 hora local (criterio de fechas/zona horaria).
- **Qué hace**: el 19 dic a las 18:00 la cotización ya está vencida, aunque el cliente tiene un PDF que dice válida hasta el 20. Convertirla esa noche o el día 20 la rechazaría con «La cotización venció».
- **Evidencia**: `q-pdf-preview.png` (editor «20 de diciembre»), `q-sent-0.png` (encabezado «19 dic 2026, 6:00 p.m.»), `q-pdf-page-1.png` (PDF «Válido hasta 20 dic 2026»).
- **Responsable probable**: Frontend (envía medianoche UTC) + Backend (el PDF formatea la fecha en UTC).

### COT-05 · El diálogo «Enviar cotización» queda abierto después de enviar y la vista lanza errores
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/pos/cotizaciones/:id` → «Enviar cotización» → «Enviar por email» / «Marcar como enviado»
- **Pasos para reproducir**:
  1. En un borrador con productos pulsar «Enviar cotización» y luego «Enviar por email». También se probó «Marcar como enviado».
  2. Esperar 4-5 segundos.
- **Qué debería hacer**: cerrar el diálogo al terminar, como hace `@sent` en `QuotationDetailView.vue:1495`, y mostrar la cotización enviada.
- **Qué hace**: aparece el aviso «Cotización enviada», pero el diálogo sigue abierto con «Enviar por email» activo y la consola registra dos veces `RangeError: Invalid time value`. La respuesta del envío solo trae `{id, status, effectiveStatus, sentTo}` y el frontend reemplaza con ella toda la cotización en caché. El cajero puede creer que falló y volver a pulsar. Un segundo clic no reenvía, porque la vista ya no está en borrador.
- **Evidencia**: `q-after-send.png`, `q4-after-mark-sent.png`.
- **Responsable probable**: Frontend (no fusionar o recargar tras el envío) + Backend (la respuesta de `/send` no es la cotización completa que espera `quotation.api.ts:338`).

### COT-06 · La tarjeta de promoción en la cotización muestra el descuento de una sola unidad, con «$$»
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones/:id` → «Promociones · Aplicadas»
- **Pasos para reproducir**:
  1. Cotizar 2 × «Paté Fancy Feast» con «Semana de la mascota: 15%» activa.
  2. Ver la tarjeta de la promoción.
- **Qué debería hacer**: mostrar el ahorro real de la línea, −$8.70, con un solo signo de pesos.
- **Qué hace**: muestra «−$$4.35», el descuento de una unidad. Lo mismo pasa con «Audit Promo Manual 10% Whiskas»: «−$$1.80» para 2 unidades, cuando el ahorro real es $3.60. La API devuelve `appliedPromotions[].discountCents: 435` (por unidad) y `title` igual al UUID de la promoción.
- **Evidencia**: `q-edited-2.png`, `q6-with-manual-1.png`, `q-filled-2.png`.
- **Responsable probable**: Backend (`appliedPromotions` por unidad y sin título) + Frontend (doble «$»).

### COT-07 · Se puede cotizar un precio manual >10 % más bajo sin aviso; al convertir pide un gerente con PIN y casi nadie lo tiene
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/pos/cotizaciones/:id` → ⋮ de la línea → «Cambiar precio…»; luego «Convertir en venta»
- **Pasos para reproducir**:
  1. En un borrador cambiar «Pelota de Goma Resistente» de $169.00 a $150.00, una baja del 11.24 %. Se acepta sin aviso.
  2. Enviar la cotización por email al cliente.
  3. Pulsar «Convertir en venta».
- **Qué debería hacer**: avisar al cotizar que ese precio necesitará autorización, o pedirla en ese momento, para no prometer al cliente un precio que luego no se puede cobrar (criterio UX).
- **Qué hace**: aparece «Autorización de gerente: … Baja 11.24 % · Sin autorización se permite hasta 10 %». Solo «Audit Gerente Ventas», usuario de otro auditor, tiene PIN; «Audit Manager», «Manager Centro» y «Super Admin (tú)» figuran «Sin PIN». La cotización C-202612-000001 no se pudo convertir y queda «Enviada».
- **Evidencia**: `q-price-override.png`, `q-converted-pos-0.png`.
- **Responsable probable**: Por definir (regla de negocio entre Cotizaciones y Ventas).

### COT-08 · En una cotización de solo lectura no se ve la cantidad de cada producto
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones/:id` en estado Enviada, Cancelada o Convertida → «Productos»
- **Pasos para reproducir**:
  1. Abrir C-202612-000001 (enviada; 2 × Paté Fancy Feast).
- **Qué debería hacer**: mostrar «2 × $24.65 = $49.30», como el borrador y el PDF.
- **Qué hace**: muestra «$24.65 c/u · −$4.35» dos veces (a la izquierda y a la derecha) y el importe $49.30, pero nunca la cantidad. Hay que deducirla dividiendo.
- **Evidencia**: `q-sent-0.png`, `q2-converted-view-0.png`.
- **Responsable probable**: Frontend.

### COT-09 · El PDF no incluye las notas para el cliente y sus líneas no explican el descuento
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: PDF de la cotización («Previsualizar PDF» y adjunto del email)
- **Pasos para reproducir**:
  1. En C-202612-000001 escribir en «Notas»: «Audit nota: entrega en tienda, pago contra entrega.» Se guarda: `customerNotes` en la API.
  2. Previsualizar el PDF.
- **Qué debería hacer**: imprimir la nota, porque el diálogo «Pasar a cotización» dice «Nota para el cliente … Opcional. Aparece en la cotización». Las líneas y el subtotal deberían cuadrar a simple vista.
- **Qué hace**: la nota no aparece en el PDF. Las líneas usan precios ya descontados ($24.65, $620.10) que suman $977.40, pero debajo dice «Subtotal $1,055.00 · Descuentos −$77.60». El cliente ve que el subtotal no coincide con la suma de importes.
- **Evidencia**: `q-pdf-page-1.png`, `pos-to-quote-dialog.png`.
- **Responsable probable**: Backend (generación del PDF).

### COT-10 · «Agregar promoción» ofrece promociones automáticas que no se pueden agregar, y elegirlas no hace nada
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones/:id` → «Agregar promoción» (lista desplegable)
- **Pasos para reproducir**:
  1. En C-202612-000009 abrir la lista. Aparecen «Audit Promo Pedido $50 desde $300 · Descuento en el pedido · Automática», «Audit Promo Avanzada… · Promoción avanzada · Automática» y otras.
  2. Elegir cualquiera de las dos.
- **Qué debería hacer**: listar solo lo que se puede aplicar, o explicar por qué una promoción no aplica (criterio UX).
- **Qué hace**: el frontend llama a «quitar veto» (`DELETE …/veto`, 200), el total no cambia y no aparece ningún mensaje. La lista se cierra como si se hubiera aplicado.
- **Evidencia**: `q6-promo-options.png`, `q6-select-order.png`, `q6-select-advanced.png`.
- **Responsable probable**: Frontend (opciones de la lista) / Backend (si debería informar que no aplica).

### COT-11 · El formulario de promoción muestra el cliente elegido como un código interno
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/promociones/crear/:type` y `/pos/promociones/:id` → «Limitar a ciertos clientes» → «Específicos»
- **Pasos para reproducir**:
  1. Activar «Limitar a ciertos clientes», elegir «Específicos» y buscar «Audit Cliente».
  2. Elegir «Audit Cliente Cotizaciones 1».
- **Qué debería hacer**: mostrar el nombre del cliente.
- **Qué hace**: el selector muestra `0be1101b-8358-4ca6-8bac-629957111f9f` al crear y al editar. Con varios clientes es imposible saber quién está incluido.
- **Evidencia**: `p1-calendar.png` (selector con el código bajo el calendario), `p1-detail-1.png`.
- **Responsable probable**: Frontend.

### COT-12 · El cajero (solo lectura) ve el formulario de edición con «Guardar cambios»
- **Severidad**: Medio
- **Tipo**: Permisos
- **Dónde**: `/pos/promociones/:id` con el rol Cashier, que solo tiene `read:Promotion`
- **Pasos para reproducir**:
  1. Entrar como Audit Cajero Cotizaciones y abrir una promoción desde la lista (el título es un enlace).
  2. Pulsar «Guardar cambios».
- **Qué debería hacer**: mostrar la promoción en solo lectura, sin botón de guardar (criterio de permisos: botón oculto o desactivado).
- **Qué hace**: el título dice «Editar promoción» y todos los campos son editables. Al guardar, la API responde 403 y aparece «Error al actualizar · **Insufficient permissions**», en inglés. Los datos no cambian.
- **Evidencia**: `perm-cashier-p-detail.png`, `perm-cashier-promo-save.png`.
- **Responsable probable**: Frontend.

### COT-13 · Si la cantidad supera el cupo restante, la promoción desaparece de toda la línea sin avisar
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/pos/ventas/nueva`, línea con una promoción con cupo
- **Pasos para reproducir**:
  1. «Audit Promo Producto 20%» con cupo de 3 unidades (quedan 3), cliente Audit asignado.
  2. Peine × 3: −$13.80 c/u (−$41.40). Correcto.
  3. Subir a Peine × 5.
- **Qué debería hacer**: aplicar el descuento a las 3 unidades disponibles, o avisar al cajero que el cupo no alcanza (criterio UX; `promotion-capacity-alerts.md` exige mensajes accionables).
- **Qué hace**: la línea queda en 5 × $69.00 sin descuento y sin mensaje. El cliente pierde $41.40 que sí le correspondían por 3 unidades.
- **Evidencia**: `pos-cap-peine-x5.png`.
- **Responsable probable**: Por definir (regla del motor: todo o nada vs. parcial) + Frontend (mensaje).

### COT-14 · El carrito sigue mostrando una promoción finalizada o reprogramada hasta que alguien lo modifica
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/pos/ventas/nueva` (venta abierta)
- **Pasos para reproducir**:
  1. Venta abierta del gerente con cliente Audit y Peine: «Audit Promo Producto 20%» aplicada, −$13.80.
  2. En otra sesión cambiar el inicio de esa promoción a mañana (queda «Programada»).
  3. Recargar el punto de venta.
- **Qué debería hacer**: al abrir la venta, recalcular o al menos marcar que la promoción ya no está vigente (criterio UX).
- **Qué hace**: el carrito sigue mostrando −$13.80 y el total $273.50 hasta que se toca algo (agregar, quitar, cambiar el cliente). En ese momento desaparece. Lo mismo pasó al «Finalizar» la promoción 2x1. No se probó el cobro: según el contrato, el cobro recalcula («re-quote»).
- **Evidencia**: `stale-cart-setup.png`, `stale-cart-after.png`.
- **Responsable probable**: Backend (la lectura del borrador no reevalúa) / Frontend.

### COT-15 · La lista de promociones no deja ver cuándo termina cada una
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/promociones` → tabla y «Columnas»
- **Pasos para reproducir**:
  1. Abrir la lista y luego «Columnas».
- **Qué debería hacer**: poder ver la fecha de fin, clave para saber qué vence (criterio UX).
- **Qué hace**: las columnas son Promoción, Estado, Método, Cupo, Inicio y Creada, y «Columnas» no ofrece «Fin». A 1440 los títulos se cortan («Compra tu alimento y lleva un co…»).
- **Evidencia**: `p-list.png`, `p-list-audit.png`.
- **Responsable probable**: Frontend.

### COT-16 · El avance marca «Enviada» como hecha en cotizaciones que nunca se enviaron
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones/:id`, barra de avance
- **Pasos para reproducir**:
  1. Cancelar un borrador (C-202612-000004) o convertir un borrador directamente (C-202612-000003).
- **Qué debería hacer**: no dar por hecho el paso «Enviada».
- **Qué hace**: los tres pasos aparecen con palomita, incluido «Enviada».
- **Evidencia**: `q3-cancelled-0.png`, `q2-converted-view-0.png`.
- **Responsable probable**: Frontend.

### COT-17 · Abrir «Nueva cotización» ya crea un borrador numerado, aunque se abandone
- **Severidad**: Bajo
- **Tipo**: Datos
- **Dónde**: `/pos/cotizaciones/nueva`
- **Pasos para reproducir**:
  1. Pulsar «Nueva cotización» y salir sin agregar nada.
- **Qué debería hacer**: no consumir un folio ni ensuciar la lista con borradores vacíos (criterio UX).
- **Qué hace**: queda un borrador de $0.00 con folio. En la lista hay varios: C-202610-000001, C-202611-000007, C-202612-000002 y C-202612-000007.
- **Evidencia**: `q-list-borradores.png`.
- **Responsable probable**: Por definir.

### COT-18 · Una cotización cancelada solo se puede eliminar desde la lista
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones/:id` (Cancelada)
- **Pasos para reproducir**:
  1. Cancelar un borrador. El detalle queda sin menú ⋮.
- **Qué debería hacer**: ofrecer «Eliminar…» también en el detalle, como en el borrador (`isDeletable` acepta CANCELLED).
- **Qué hace**: solo se elimina desde el menú de la fila en la lista. Funcionó: 204, y luego 404 al abrirla.
- **Evidencia**: `q3-cancelled-0.png`, `q-list-row-menu-cancelled.png`.
- **Responsable probable**: Frontend.

### COT-19 · Los diálogos de confirmación repiten su texto dos veces
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: eliminar cotización (lista); finalizar y eliminar promoción; cerrar una pestaña del punto de venta
- **Pasos para reproducir**:
  1. Abrir cualquiera de esos diálogos.
- **Qué debería hacer**: mostrar el texto una vez.
- **Qué hace**: por ejemplo, «¿Eliminar la cotización de Sin cliente? Esta acción no se puede deshacer.» aparece dos veces, con el giro «de Sin cliente». «Eliminar» promoción no advierte que no se puede deshacer y «Finalizar» sí.
- **Evidencia**: `q-list-delete-dialog.png`, `p-finalizar-dialog.png`, `p-eliminar-dialog.png`, `pos-close-tab-dialog.png`.
- **Responsable probable**: Frontend (diálogo de confirmación compartido).

### COT-20 · Textos técnicos o confusos
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: cotización, promociones y catálogo
- **Pasos para reproducir**:
  1. Ver la sección «Promociones» de una cotización.
  2. Abrir «Agregar productos» en una promoción.
  3. Abrir «Agregar producto» en una cotización.
  4. Ver un producto agotado en el punto de venta.
- **Qué debería hacer**: usar lenguaje de tienda (criterio de copy).
- **Qué hace**:
  - «Vetar», «Vetadas», «Re-activar».
  - Subtítulo visible «Modal de selección de targets para promociones».
  - Existencia mostrada como «#3».
  - «Solo 0 disponibles» con «Agregar» activo; luego «Stock insuficiente. Disponible: 0».
  - Tipo «2x1, 3x2...» cortado en la lista; «Avanzada» frente a «Promoción avanzada».
- **Evidencia**: `q-filled-2.png`, `q6-after-veto-1.png`, `p1-target-modal-selected.png`, `q-product-sheet.png`, `oos-card.png`, `oos-after-add.png`.
- **Responsable probable**: Frontend.

### COT-21 · Tarjeta de cliente de la cotización: «Cambiar cliente» sin cliente y nombre recortado
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones/:id` → «Cliente»
- **Pasos para reproducir**:
  1. Abrir un borrador sin cliente.
  2. Asignar «Audit Cliente Cotizaciones 1».
- **Qué debería hacer**: decir «Asignar cliente» cuando no hay cliente y mostrar el nombre completo a 1440.
- **Qué hace**: sin cliente el botón dice «Cambiar cliente». Con cliente se ve «Audit Cliente …» y «nocheblanca92+audit-…», aunque sobra espacio en pantalla.
- **Evidencia**: `q-empty-draft.png`, `q-sent-0.png`.
- **Responsable probable**: Frontend.

### COT-22 · El buscador de productos de la cotización se cierra tras cada producto
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones/:id` → «Agregar producto»
- **Pasos para reproducir**:
  1. Agregar 5 productos distintos.
- **Qué debería hacer**: permitir agregar varios seguidos, como el catálogo del punto de venta.
- **Qué hace**: la hoja se cierra en cada clic; hay que abrirla y buscar 5 veces.
- **Evidencia**: `q-product-sheet.png`, `q-product-after-add1.png`.
- **Responsable probable**: Frontend.

### COT-23 · A 390 px: folio partido, fila de cantidad apilada y buscador cortado
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/cotizaciones` y `/pos/cotizaciones/:id` a 390×844; `/pos/promociones` a 390
- **Pasos para reproducir**:
  1. Ver la lista de cotizaciones a 390.
  2. Abrir un borrador a 390.
  3. Ver la lista de promociones a 390.
- **Qué debería hacer**: el folio en una sola línea y la cuenta de la línea legible.
- **Qué hace**:
  - El folio se parte: «C-202612- / 000003».
  - «× $18.00 = $36.00» se apila en tres renglones.
  - El buscador muestra «Buscar promocione».
  - Sin desborde horizontal: 0 px en todas.
- **Evidencia**: `m-q-list-0.png`, `m-q-list-1.png`, `m-q-detail-draft-1.png`, `m-p-list-0.png`.
- **Responsable probable**: Frontend.

### COT-24 · Formulario de promoción: el resumen omite el monto mínimo y los campos de cantidad no tienen etiqueta
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/promociones/crear/ORDER_DISCOUNT` y `/crear/ADVANCED`
- **Pasos para reproducir**:
  1. En un descuento al pedido activar «Añadir monto mínimo de compra» con $300.
  2. Ver el «Resumen».
  3. En una avanzada revisar los campos «Cantidad».
- **Qué debería hacer**: el resumen debería decir «en compras desde $300» y cada campo debería tener una etiqueta accesible.
- **Qué hace**:
  - El resumen solo dice «$50 de descuento».
  - En la avanzada, los dos campos de cantidad no tienen `aria-label` ni etiqueta asociada.
  - Arrancan en 0 aunque el ejemplo dice 2 y 1.
- **Evidencia**: `p-ORDER_DISCOUNT-filled-0.png`, `p-ADVANCED-filled-1.png`.
- **Responsable probable**: Frontend.

### COT-25 · La venta abierta desde una cotización no dice de qué cotización viene
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/ventas/nueva` tras «Convertir en venta»
- **Pasos para reproducir**:
  1. Convertir C-202612-000003.
- **Qué debería hacer**: mostrar «Desde cotización C-202612-000003» en la venta abierta. El dato existe: `quotationFolio` en el borrador.
- **Qué hace**: la pestaña se llama «Venta 1» y después «Venta 4» (el número cambia). El origen solo aparece en el detalle de la venta ya cobrada (`SaleDetailSalesDataCard.vue:64`).
- **Evidencia**: `q2-pos-0.png`, `pos-peek.png`.
- **Responsable probable**: Frontend.

### COT-26 · Pedido por reposición con llegada estimada vencida hace 13 días, sin ninguna alerta
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/pedidos-reposicion` y `/:id` (BO-000001, «En espera»)
- **Pasos para reproducir**:
  1. Abrir BO-000001.
- **Qué debería hacer**: resaltar que la llegada estimada ya pasó, o pedir reestimar (criterio UX). El contrato solo marca «Atrasado» cuando `etaOverdue` es verdadero tras una reestimación.
- **Qué hace**: «Llegada estimada 22 nov, 15:38» se muestra normal el 5 dic. El teléfono aparece sin formato: «+525500000911».
- **Evidencia**: `b-detail-BO-000001-0.png`, `b-tab-en-espera.png`.
- **Responsable probable**: Por definir (regla de negocio) / Frontend (formato del teléfono).

## No probado

- **Cancelar un pedido por reposición**: se abrió el diálogo y se cerró sin confirmar (`b-cancel-dialog.png`). Confirmar envía `backorder.cancelled_by_staff` al bot del cliente, o sea un mensaje de WhatsApp. **No probado (envía WhatsApp; lo prueba el owner).**
- **Crear un pedido por reposición**: en la v1 no lo puede crear el personal; solo el chatbot (contrato §9). Al agregar un producto agotado en el punto de venta se recibe «Stock insuficiente. Disponible: 0» y no se ofrece crear un pedido (`oos-after-add.png`). Tampoco se probaron los avisos «Pedido apartado / vencido / Avisar al cliente», que nacen de eventos del bot.
- **Cobrar una venta**: ni la convertida desde cotización ni una con promociones con cupo. Por eso no se verificaron:
  - el consumo real del cupo;
  - el mensaje de recotización por cupo (`PROMO_CAPACITY_RE_QUOTE`);
  - «Desde cotización» en el detalle de la venta cobrada.
  Motivo: requiere una caja abierta, que es del área de caja y es compartida.
- **Convertir C-202612-000001**: queda bloqueada por la autorización con PIN (COT-07). No se configuró un PIN para no modificar usuarios ajenos ni el del dueño.
- **Que el email llegue**: no es verificable desde aquí. La interfaz respondió «Cotización enviada · Se envió el PDF al cliente» con `sentTo: nocheblanca92+audit-cotizaciones-1@gmail.com`.
- **Filtros avanzados de cotizaciones** (cliente, fechas de creación y expiración, total): solo se abrió el panel (`q-list-filters.png`). Las pestañas y la búsqueda sí se probaron.
- **Lista de precios y vendedor de la cotización**: no se cambiaron.
- **«Disponible para el chatbot (WhatsApp)»**: no se activó en ninguna promoción, tampoco en las «Audit».
- **Alertas por email de promociones** (por vencer o cerca del cupo): se configuran en otra área (Notificaciones). No se tocaron.
- **Documentos del backend** (`quotations-frontend.md`, `promotions-frontend.md`): bloqueados por la política de seguridad del agente. Las comparaciones usan los documentos de tarea del frontend y el código.

## Datos creados

| Tipo | Nombre / folio | Id | Estado final |
| --- | --- | --- | --- |
| Cliente | Audit Cliente Cotizaciones 1 (`nocheblanca92+audit-cotizaciones-1@gmail.com`, +52 5599001101) | 0be1101b-8358-4ca6-8bac-629957111f9f | activo |
| Usuario | Audit Cajero Cotizaciones (`nocheblanca92+audit-cotizaciones-2@gmail.com`, rol Cashier) | a932a77e-64b7-474b-81a3-95d76560c968 | activo |
| Usuario | Audit Gerente Cotizaciones (`nocheblanca92+audit-cotizaciones-3@gmail.com`, rol Manager) | e706b134-1750-41e9-889b-b2fb391825a4 | activo |
| Cotización | C-202612-000001 (cliente Audit, $977.40, enviada por email al alias) | 92d2ed36-379c-4623-b752-edeb215595d0 | Enviada (expira 19 dic 18:00) |
| Cotización | C-202612-000003 ($227.95) | 8475890d-5e17-45e0-801c-7eeb402d5c60 | Convertida, venta descartada |
| Cotización | C-202612-000004 ($18.00) | 923ad0bf-1dab-4668-b4aa-0a2f69b9cc5a | Cancelada y **eliminada** |
| Cotización | C-202612-000005 ($18.00, marcada como enviada) | dfd909cd-d6ff-43de-8622-afe2a7b25f6d | Enviada |
| Cotización | C-202612-000008 (del gerente, desde el punto de venta, $218.30) | 7bf25f61-839b-4b25-a9b5-a8c9c05977b4 | Convertida en venta |
| Cotización | C-202612-000009 (cliente Audit, promo manual, $329.40) | b3d5724b-d47b-4692-b592-da5ef0420128 | Borrador |
| Promoción | Audit Promo Producto 20% (Peine, cupo 3, solo cliente Audit, 5–31 dic) | 1ac3a0ef-4896-4437-b745-fe8bf4fc5e85 | Activa |
| Promoción | Audit Promo Pedido $50 desde $300 (solo cliente Audit) | a2430d24-390c-4178-adb1-012d1eb3987a | Activa |
| Promoción | Audit Promo 2x1 Hueso | c47fe35d-d83a-4391-9835-0f665112daae | Finalizada y **eliminada** |
| Promoción | Audit Promo Avanzada Plato y Premios 50% (solo cliente Audit) | 9e624deb-6685-4e17-b139-b22e077413f7 | Activa |
| Promoción | Audit Promo Manual 10% Whiskas (manual, solo cliente Audit) | b161fdd1-0416-4d0c-ae41-a2d7bee43eda | Activa |
| Venta (borrador, Super Admin) | desde C-202612-000003 | 31eaa992-55b8-4fa4-ba1d-e2e8515cacd7 | descartada |
| Venta (borrador, Super Admin) | carrito de prueba de promociones | 79639c3e-c62e-4763-ba3d-d35ae2cab156 | descartada |
| Venta (borrador, cajero) | creada sola al abrir el punto de venta | 82f35d39-4f73-4d73-90eb-5f23425275eb | abierta, vacía |
| Venta (borrador, gerente) | pasada a cotización C-202612-000008 | b5034349-f8e8-4c5f-bed1-c116ef4aa5b3 | descartada por la conversión |
| Venta (borrador, gerente) | desde C-202612-000008 + cliente Audit + Peine | 64d2433e-80f8-4ba7-9771-4d8be806a9d8 | abierta |

Notas:
- C-202612-000002 (Audit Manager), -000006 (Audit Gerente Ventas) y -000007 (Super Admin, vacía, 15:07) no los creó esta auditoría.
- La promoción «Audit Promo Producto 20%» se reprogramó dos veces para la prueba de fechas y quedó restaurada: inicio 5 dic, fin 31 dic local (`endDate 2027-01-01T05:59:59.999Z`).
- Contraseñas de los usuarios: solo en `/tmp/houndfe-audit/cotizaciones/users.json`.
