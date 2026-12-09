# Auditoría UX/UI y funcional en navegador real: barcodes, $0 y regalos, ejes, catálogo y recepción de compras

Fecha: 2026-12-09. Auditor: agente con Playwright (Chromium headless) desde los `node_modules` del repo.
Estándar: `design/system.md` (sync 2026-12-01). Referencias: gentle-ui-design (composition-and-feedback, adaptive-interfaces) e impeccable (audit/critique).

## Alcance y método

- **:4173** (main local): pantallas 1 a 6. **:4174** (`feat/po-receiving`), reconstruido con `VITE_API_BASE_URL=http://localhost:3003 pnpm build --mode development` en HEAD `cd8cdfe6` antes de auditar: pantalla 7.
- Login `manager@houndfe.com`. Viewports 1440×900 (`-d`) y 390×844 (`-m`). Tema claro y oscuro con `emulateMedia` más la clase `.dark`.
- En cada pantalla medí los controles interactivos (tamaño, rol, deshabilitado, checkboxes), el desborde horizontal y el foco activo, y revisé la consola y los HTTP ≥400.
- Capturas: `odd/audit/ux-overnight/shots/`. Scripts: `odd/audit/ux-overnight/scripts/` (`server.mjs` es un driver de larga vida y `do.mjs` su cliente).
- Ningún checkbox clásico en las 7 pantallas: la regla «Selección sin checkboxes» se cumple.
- Artefacto conocido: `05-variantes-axes-d`, `05-new-variants-off-d`, `05-new-variants-on-d` y `05-new-add-axis-modal-d` muestran una franja gris abajo. La causó mi `scrollIntoView` sobre el shell `overflow-hidden`. Lo verifiqué con 70 Tabs y el teclado no lo reproduce, así que no es un bug.
- Sin verificar: el panel de éxito de recepción en 390, los diálogos de pago y reversa en 390, la configuración de recepciones en oscuro y `prefers-reduced-motion`.

## Conteo

| Severidad | Hallazgos |
|---|---|
| Bloqueante | 0 |
| Alto | 11 |
| Medio | 35 |
| Bajo | 12 |
| **Total** | **58** |

---

## 1. Carga rápida de códigos de barras (`/pos/products/barcodes` y botón en Productos)

**1.1 · Alto · El campo de captura no tiene el foco al entrar**
- Captura: `shots/01-barcodes-light-d.png`
- Qué pasa: al entrar desde el botón «Cargar códigos de barras» y al recargar, `document.activeElement` es `BODY`. `focusCapture()` corre en `onMounted`, pero el input sigue `disabled` mientras carga la cola, y `focus()` sobre un input deshabilitado no hace nada.
- Por qué importa: la pantalla existe para escanear en ráfaga. La primera lectura de la pistola se pierde o cae en el documento, donde puede disparar atajos globales.
- Arreglo: enfocar cuando la cola esté lista, con un `watch` sobre `highlightKey` o sobre el `disabled` del input. Código en `src/features/POS/products/views/ProductBarcodeQueueView.vue:69-76`.

**1.2 · Medio · «Faltan 0 sin código» con un filtro activo**
- Captura: `shots/01-barcodes-nomatch-d.png`
- Qué pasa: el contador refleja el filtro, no el total. Con la búsqueda «zzzqqq» dice «Faltan 0 sin código».
- Por qué importa: parece que ya terminaste.
- Arreglo: «0 coinciden con la búsqueda · faltan 132 en total».

**1.3 · Medio · La lista se corta en 50 sin decirlo**
- Captura: `shots/01-barcodes-bottom-d.png`
- Qué pasa: `BARCODE_QUEUE_LIMIT = 50` y no hay «Mostrando 50 de 132», paginador ni «Cargar más». Los productos después de «Croqueta Nupec…» solo se alcanzan buscando.
- Arreglo: una línea de resultado («50 de 132 · se cargan más al terminar») o un paginador compacto, como en las listas de teléfono.

**1.4 · Medio · Campo deshabilitado sin motivo y que se va con el scroll**
- Captura: `shots/01-barcodes-nomatch-d.png`
- Qué pasa: sin coincidencias, el campo queda `disabled` sin explicar por qué. Al bajar la lista, el campo sale de la vista porque no es sticky.
- Arreglo: un campo de captura sticky en la parte superior de la superficie, y una nota «No hay producto resaltado: limpia la búsqueda» cuando no hay destino.

**1.5 · Medio · Feedback de escaneo débil e inestable**
- Capturas: `shots/01-barcodes-after-scan-d.png`, `shots/01-barcodes-saved-d.png`
- Qué pasa:
  - El error es texto rojo plano bajo el contador, no bajo el campo.
  - El campo no se marca como inválido.
  - El mensaje empuja la lista 36px.
  - El éxito es texto gris, sin tono ni icono.
  - El mensaje anterior sigue visible después de «Saltar».
- Por qué importa: quien escanea mira la mercancía, no la pantalla. El feedback tiene que ser inequívoco y tiene que ocupar un lugar fijo.
- Arreglo: una región fija de feedback (`aria-live`) bajo el campo, con tono éxito o peligro e icono. Borrarla al saltar o al elegir otra fila.

**1.6 · Medio · Alturas inconsistentes**
- Capturas: `shots/01-barcodes-light-d.png`, `shots/01-productos-header-light-d.png`
- Qué pasa: «Saltar» y «Deshacer» miden 36px junto a un campo de 44px; los topes quedan en 266 y 258. En teléfono quedan bajo 44px. El enlace «Cargar códigos de barras» del encabezado de Productos mide 32px, junto a controles de 44px.
- Arreglo: 44px (`--hf-control-height`).

**1.7 · Bajo · Una tarjeta con borde por fila, dentro de la tarjeta superficie**
- Captura: `shots/01-barcodes-light-m.png`
- Qué pasa: hay tarjetas anidadas. En teléfono, la píldora «Siguiente escaneo» corta el nombre del producto resaltado («Acondicionador de…»). El placeholder largo («Escanea aquí el código del producto re…») también se corta.
- Arreglo: una sola lista con separadores (`.hf-mrow` en teléfono). El destino se marca con `--hf-active-soft` y la etiqueta va en una segunda línea.

**1.8 · Bajo · Copy**
- Captura: `shots/01-barcodes-dup-d.png`
- Qué pasa: «Este código ya es de «…»» no lleva punto final, a diferencia de los demás mensajes. «Faltan 132 sin código» es redundante.
- Arreglo: «132 productos sin código».

## 2. Venta: código desconocido y diálogo «Asignar a un producto»

**2.1 · Medio · Doble mensaje contradictorio, y la acción es lo más débil**
- Captura: `shots/02-unknown-code-d.png`
- Qué pasa: arriba aparece «No encontramos ese código» en rojo y abajo el vacío genérico «Ningún resultado… Prueba con otra palabra». La acción «Asignar a un producto» es un chip de 28px.
- Arreglo: un solo estado vacío propio para códigos: «El código 750… no está en ningún producto», con «Asignar a un producto» como botón de 44px.

**2.2 · Medio · El buscador del diálogo no tiene etiqueta visible**
- Captura: `shots/02-assign-dialog-d.png`
- Qué pasa: solo tiene el placeholder «Nombre o SKU». El estado inicial está vacío. El pie usa botones de 32px y «Cancelar» es ghost.
- Arreglo: etiqueta «Producto» y botones de 44px, con «Cancelar» outline como en `ConfirmModal`. Mostrar sugerencias o recientes al abrir.

**2.3 · Bajo · El paso de variantes no se distingue del de productos**
- Captura: `shots/02-assign-variants-d.png`
- Qué pasa: la tarjeta de producto y las de variante pesan lo mismo, y con muchas variantes el pie se va abajo.
- Arreglo: sangría o grupo para las variantes, y un pie sticky.

**2.4 · Medio · Pestañas que saltan, y la activa queda fuera de vista**
- Captura: `shots/02-assign-done-d.png`
- Qué pasa: la venta nueva se inserta en la posición 2 y, al agregar el primer renglón, salta al final. Ahí queda en x=1457, fuera de 1440, sin `scrollIntoView`.
- Arreglo: posición estable al crear y desplazar la tira hasta la pestaña activa.

## 3. Renglón sin precio, autorización, regalo y total $0

**3.1 · Alto · Total $0: tercera autorización, con copy equivocado**
- Captura: `shots/03-zero-total-charge-d.png`
- Qué pasa: el gerente ya autorizó con PIN el regalo y el renglón sin precio, y «Cobrar» vuelve a pedir autorización. El placeholder dice «Por qué se cambia el precio» y el botón dice «Autorizar y aplicar».
- Por qué importa: tres PIN para una venta, y un texto que no corresponde a lo que pasa. El cajero no sabe qué está autorizando.
- Arreglo:
  - Si toda la venta es $0 por renglones ya autorizados, no pedir otro PIN, o reutilizar esa autorización.
  - Si se pide, usar «Por qué se cobra en $0.00» y «Autorizar y cobrar».
  - Código en `src/features/POS/sales/components/approval/ManagerApprovalDialog.vue:91,96`.

**3.2 · Alto · El PIN se valida distinto según el modo**
- Capturas: `shots/03-approval-dialog-d.png`, `shots/03-approved-held-d.png`, `shots/03-gift-wrong-pin-d.png`
- Qué pasa: en «sin precio» el diálogo acepta cualquier PIN de 4 dígitos («El PIN se revisa al cobrar»). En «Regalar» lo valida en el momento. El estado retenido se ve igual que uno confirmado.
- Por qué importa: un PIN mal tecleado aparece hasta el cobro, cuando el gerente quizá ya se fue.
- Arreglo: validar el PIN al autorizar en ambos modos y, si conviene, retener el token. Si se mantiene la validación diferida, marcar el renglón «Autorización pendiente de cobro» con tono warning.

**3.3 · Medio · «Aprobó» en el carrito y «Autorizó» en el detalle**
- Capturas: `shots/03-approved-held-d.png`, `shots/04-sale34-light-d.png`
- Qué pasa: el carrito dice «Sin precio · Aprobó», mientras el diálogo («Se guarda quién autorizó») y el detalle dicen «Autorizó».
- Arreglo: un solo verbo, «Autorizó». Código en `src/features/POS/sales/components/SaleItemRow.vue:144`.

**3.4 · Medio · El renglón regalado dice lo mismo dos veces**
- Captura: `shots/03-gifted-line-d.png`
- Qué pasa: hay un chip truncado «Manual · R… −$389.00» además de «Regalo · Aprobó: Manager Centro». «Manual» es jerga. El renglón regalado sigue ofreciendo «Cambiar precio».
- Arreglo: una sola línea de atribución («Regalo · Autorizó: …») con el monto. Ocultar «Cambiar precio» mientras sea regalo, o pedir quitar el regalo primero.

**3.5 · Medio · Acciones de renglón de 24px que se reparten en dos filas**
- Capturas: `shots/03-unpriced-line-d.png`, `shots/03-cart-line-expanded-light-m.png`
- Qué pasa: «Pedir autorización», «Cambiar precio», «Quitar autorización» y «Quitar regalo» miden 24px de alto. En el carrito de teléfono también se quedan en 24px.
- Por qué importa: es un POS táctil.
- Arreglo: 44px en touch y las dos acciones en una sola fila (patrón propuesto «acciones de renglón»).

**3.6 · Medio · Diálogo de autorización de gerente**
- Capturas: `shots/03-approval-dialog-d.png`, `shots/03-gift-wrong-pin-d.png`, `shots/03-gift-dialog-dark-m.png`
- Qué pasa:
  - El foco inicial cae en ✕, no en el PIN.
  - «Quién autoriza» es una elección única dibujada como filas seleccionables con una palomita al final. El sistema pide tarjetas radio con marca redonda, y el diálogo de asignar sí las usa.
  - El error de PIN queda lejos del campo y el campo no se pone rojo.
  - El pie mide 32px en escritorio y la ✕ mide 28px en teléfono.
- Arreglo: enfocar el PIN, usar `HfRadioCards` compactas, mostrar el error bajo el campo con `aria-invalid`, y botones de 44px.

**3.7 · Medio · Toasts sobre «Cobrar» y bloqueo tardío por existencias**
- Capturas: `shots/03-gifted-line-d.png`, `shots/03-variant-picker-d.png`
- Qué pasa: los toasts de abajo a la derecha tapan el total y «Cobrar» unos 5 s. El selector de variantes deja elegir variantes con «0 unidades» (tono warning) y luego llega un toast «Error / Stock insuficiente. Disponible: 0».
- Arreglo: en POS, toasts arriba o desplazados sobre el pie. Bloquear la variante agotada en el selector con «Agotado» en tono peligro, como hace la tarjeta del catálogo.

**3.8 · Bajo · Copy de la tarjeta de producto**
- Captura: `shots/03-card-unpriced-d.png`
- Qué pasa: «2 variantes» y «2 presentaciones» en la misma tarjeta. «Solo 0 disponibles». El selector dice «Añadir» y el resto de la app «Agregar».
- Arreglo: un solo término, «Agotado», y «Agregar». Código en `src/features/POS/sales/components/ProductSearchResultItem.vue:88`.

**3.9 · Bajo · Aviso del pie largo con «Cobrar» habilitado**
- Captura: `shots/03-unpriced-line-d.png`
- Qué pasa: un párrafo de 3 líneas repite el nombre del producto mientras «Cobrar» sigue habilitado.
- Arreglo: patrón «Issue checklist» corto: «1 producto sin precio · Resolver».

## 4. Detalle de venta confirmada (A-202612-000034 y 000035)

**4.1 · Alto · La aritmética del regalo no cuadra**
- Capturas: `shots/04-sale35-light-d.png`, `shots/04-sale35-dark-m.png`
- Qué pasa: «Precio unit. $0.00 · Desc. −$149.00 · Subtotal $0.00 (tachado $149.00)». Un precio de $0 menos $149 no da $0. En teléfono se lee «1 × $0.00 · -$149.00».
- Arreglo: precio unitario $149.00, descuento «Regalo −$149.00», subtotal $0.00.

**4.2 · Medio · «Regalo» dos veces y en tono éxito**
- Captura: `shots/04-sale35-light-d.png`
- Qué pasa: un badge verde «Regalo» más la línea «Regalo · Autorizó». Un regalo no es un éxito.
- Arreglo: dejar solo la línea de atribución. Si se quiere badge, que sea neutral o info.

**4.3 · Medio · El historial no registra autorizaciones y mezcla formatos de fecha**
- Captura: `shots/04-sale34-light-d.png`
- Qué pasa: el historial no muestra quién autorizó el $0 o el regalo ni cuándo; solo aparece en el renglón. Las fechas mezclan «Ayer a las 15:34» con «04/12/2026 21:39».
- Arreglo: agregar al historial el evento «Autorizó regalo · Manager Centro · motivo», y usar un solo formato (`3 nov, 20:43`).

**4.4 · Bajo · Detalles de composición**
- Captura: `shots/04-sale34-light-d.png`
- Qué pasa: una franja vacía de 64px entre el encabezado y el contenido. La tarjeta de pago va dentro de otra tarjeta. Aquí se usa el guion «-$149.00» y en POS el signo «−». Se registra un pago «$0.00 Efectivo».

## 5. Presentaciones con ejes y producto nuevo

**5.1 · Alto · El precio de variante muestra «0.00» cuando hereda**
- Captura: `shots/05-variantes-axes-d.png`
- Qué pasa: en «Arnés Acolchado», el input tiene el valor literal `0.00` (no es placeholder) y debajo dice «Usa el precio del producto ($389.00)». En el producto nuevo es placeholder gris, así que el mismo campo se comporta distinto.
- Por qué importa: se lee como una variante a $0.
- Arreglo: input vacío con el placeholder del precio heredado («389.00») y la nota «Hereda del producto».

**5.2 · Alto · La tabla de variantes se desborda y recorta Acciones**
- Captura: `shots/05-new-two-axes-d.png`
- Qué pasa: a 1440, con dos ejes, el ⋮ queda en x≈1061 y la tarjeta termina en 1031. La revisión de desborde también encontró recortados los encabezados «Foto» y «Acciones». No hay desvanecido ni aviso de scroll lateral.
- Arreglo: aplicar la regla «Table side scroll» o compactar las columnas de eje.

**5.3 · Medio · Botones de eje de 24px de ancho, también en teléfono**
- Captura: `shots/05-presentaciones-dark-m.png`
- Qué pasa: renombrar, subir, bajar y quitar miden 24px de ancho, y el bote rojo va en línea.
- Arreglo: 44px de hit area. En teléfono, un menú ⋮ con lo destructivo al final.

**5.4 · Medio · Dos modelos de guardado en la misma página**
- Captura: `shots/05-reorder-confirm-d.png`
- Qué pasa: reordenar crea un segundo primario sólido, «Guardar orden», además de «Deshacer orden», mientras arriba está «Guardar cambios». Agregar o quitar un eje guarda en el acto.
- Por qué importa: no se sabe qué está guardado.
- Arreglo: que las operaciones de eje sean siempre inmediatas con confirmación (como agregar y quitar), o que todas entren al «Guardar cambios».

**5.5 · Medio · Campos en rojo antes de que el usuario haga algo**
- Captura: `shots/05-new-two-axes-d.png`
- Qué pasa: al agregar un eje con variantes sin guardar, los valores nuevos aparecen en rojo de inmediato y sin texto.
- Arreglo: un estado pendiente neutral con «Escribe el Color de cada variante», y rojo solo al intentar crear.

**5.6 · Medio · Separador de nombre de variante inconsistente**
- Capturas: `shots/05-axis-added-saved-d.png`, `shots/01-barcodes-light-d.png`
- Qué pasa: el producto arma «Chico / Azul» y el resto de la app usa «·» («Collar ajustable · Chico · Azul», «Arnés · Chico»).
- Arreglo: un solo separador para todo el sistema.

**5.7 · Medio · Confirmaciones de eje con pie de 32px**
- Capturas: `shots/05-remove-confirm-d.png`, `shots/05-reorder-save-confirm-d.png`
- Qué pasa: las confirmaciones de quitar eje y cambiar orden tienen pie de 32px, mientras los modales de agregar eje y de variante usan 44px. La ✕ mide 44px aquí y 28px en otros diálogos. El ejemplo del orden es genérico («Chico / Azul» pasa a «Azul / Chico»), no la variante real.
- Arreglo: `ConfirmModal` con 44px y ejemplo con la primera variante real.

**5.8 · Medio · Encabezado de detalle en teléfono y guardar deshabilitado**
- Captura: `shots/05-presentaciones-light-m.png`
- Qué pasa: el título mide unos 28px en dos líneas y el encabezado ocupa 190px; el sistema pide 17px en teléfono. El «Guardar cambios» deshabilitado es azul con opacidad en claro, no el deshabilitado del sistema (`--hf-page` con texto muted).

**5.9 · Bajo · Copy**
- Captura: `shots/05-new-variant-form-d.png`
- Qué pasa:
  - «Talles, colores u otras opciones» usa «Talles», que es rioplatense; en México es «Tallas». Código en `src/features/POS/products/views/ProductDetailView.vue:3063`.
  - «Nombre de la variante: — · se arma solo con los valores» suena raro.
  - El placeholder «0.00 (hereda del producto si está vacío)» carga una instrucción.
  - «El stock se gestiona por variante» aparece con el inventario apagado.
  - Los chips de valores no siguen el orden de los ejes después de reordenar.

**5.10 · Bajo · Rejilla irregular en el formulario de variante**
- Captura: `shots/05-new-variant-form-d.png`
- Qué pasa: «Tamaño» ocupa media columna, SKU y Código 208px, y Costo el ancho completo.

**5.11 · Bajo · Las sugerencias de eje parecen texto**
- Captura: `shots/05-new-axis-added-d.png`
- Qué pasa: «Color», «Material» y «Estilo» son texto plano, aunque son botones de 44px.
- Arreglo: chips ghost.

## 6. Catálogo público con ejes (`/catalogo/centro/p/3dc07955…`)

**6.1 · Medio · La opción elegida se distingue poco**
- Captura: `shots/06-catalog-light-d.png`
- Qué pasa: la opción seleccionada solo tiene borde y texto azul sobre blanco, y se confunde con el anillo de foco.
- Arreglo: `--hf-active-soft` más borde `--hf-active` y marca, igual que las tarjetas radio.

**6.2 · Medio · La URL no refleja la variante elegida**
- Captura: `shots/06-catalog-keyboard-d.png`
- Qué pasa: al elegir «Mediano» o «Grande» la URL no cambia.
- Por qué importa: con «Compartir» al lado, probablemente se comparte la variante por defecto. No lo verifiqué en el portapapeles.
- Arreglo: `?v=<variante>` o `?tamano=mediano`.

**6.3 · Medio · El selector queda lejos del precio**
- Captura: `shots/06-catalog-light-m-full.png`
- Qué pasa: el selector va después del precio, la disponibilidad y «Compartir», con la frase explicativa antes. En teléfono queda bajo el pliegue (y≈940).
- Arreglo: el selector justo bajo el título, antes del precio que depende de él.

**6.4 · Bajo · Detalles del encabezado y del tema**
- Captura: `shots/06-catalog-dark-d.png`
- Qué pasa: «Precios: Precio regu…» se trunca a 1440 aunque sobra espacio. El catálogo público no cambia a oscuro; confirmar si es intencional.

## 7. Recepción de compras (:4174)

**7.1 · Alto · Una recepción revertida sigue «Por pagar»**
- Capturas: `shots/07-receipt-reversed-d.png`, `shots/07-receipts-list-light-d.png`, `shots/07-order-slideover-dark-d.png`
- Qué pasa: C2 y C4 muestran «Revertida» junto a «Por pagar · Adeudo $46.28» en el detalle, en la lista y en la orden.
- Por qué importa: alguien puede pagar mercancía que ya salió del inventario.
- Arreglo: al revertir, cancelar el adeudo o mostrar «Sin adeudo · revertida», y quitar el badge de pago. Si es tema del backend, la UI debe al menos no presentarlo como pendiente.

**7.2 · Alto · Celda de cantidad rota en la orden**
- Captura: `shots/07-order-slideover-partial-d.png`
- Qué pasa: se lee «48 / UnidadRecibido / 20 · Pendiente 28»: el texto se pega y se parte en tres líneas, en claro y en oscuro.
- Arreglo: cantidad con unidad en plural («48 unidades») en la línea 1 y «Recibido 20 · Pendiente 28» en la línea 2, 12px muted. Código en `PurchaseOrderLine.vue`.

**7.3 · Alto · Encabezado de la orden roto en teléfono**
- Captura: `shots/07-order-slideover-light-m.png`
- Qué pasa: «Recibir mercancía» se encima al badge de estado y a la meta, y el título queda en «Accesorios…». En teléfono los renglones pierden recibido y pendiente.
- Arreglo: según «Detail header» del sistema, el primario pasa a la barra sticky inferior en teléfono, y la línea secundaria muestra «Recibido 20 · Pendiente 28».

**7.4 · Alto · El primario del detalle es destructivo**
- Captura: `shots/07-receipt-detail-d.png`
- Qué pasa: «Revertir recepción…» es un botón sólido rojo en el encabezado y es la acción más visible.
- Arreglo: un solo primario («Registrar pago» si está por pagar) y «Revertir…» al final del ⋮, en `--hf-danger`.

**7.5 · Alto · Cerrar con faltante no muestra lo que se cancela**
- Captura: `shots/07-close-shortfall-d.png`
- Qué pasa: el diálogo lista la orden completa y su total ($4,075.20), pero no dice qué se va a cancelar (28 pendientes de Arena, unos $1,117.20). Los renglones van en prosa («— 48 Unidad × $39.90 sin imp. = $1,915.20»).
- Arreglo: una tabla simple «Se cancela: 28 unidades · $1,117.20 sin imp.» y el total cancelado, con la unidad en plural.

**7.6 · Medio · Panel de éxito desalineado**
- Captura: `shots/07-receipt-success-d.png`
- Qué pasa: el contenido es una columna centrada de unos 640px, pero los botones se alinean a la orilla derecha de la página y la nota «¿Algo salió mal?» se sale de la columna. La URL sigue en `/nueva?orden=…`; revisar que recargar no reabra un formulario que duplique la recepción.
- Arreglo: botones dentro de la columna y `router.replace` al detalle o a un estado de éxito.

**7.7 · Medio · La validación señala lo que no es**
- Captura: `shots/07-receipt-submit-nopay-d.png`
- Qué pasa: «Pago» no tiene valor por defecto. Al intentar registrar, el banner dice «1 producto con cantidad distinta a lo pendiente. Están resaltados.», como si eso fuera el problema. El bloqueo real (Pago) solo aparece como enlace en el pie. El pie dice «0 de 1 producto completo» con una palomita verde. El segmentado de Pago cambia de 155 a 305px.
- Arreglo: un faltante parcial no es error. El checklist debe listar solo lo que bloquea, con el error de Pago bajo su control, sin palomita verde en 0 de N y con un ancho estable.

**7.8 · Medio · Base de impuestos que cambia sin aviso**
- Captura: `shots/07-receipt-success-d.png`
- Qué pasa: el formulario totaliza «$1,117.20 sin imp.» y el éxito dice «$46.28 · por pagar», que ya incluye IVA, sin decirlo.
- Arreglo: rotular siempre «con imp.» o «sin imp.».

**7.9 · Medio · Configuración de recepciones**
- Captura: `shots/07-settings-d.png`
- Qué pasa: el input «Prefijo» mide 65px y queda 20px más abajo que «Siguiente número» (44px). Los títulos de sección van en 16px/400; el sistema pide 600. Los selects miden 40px. El guardado va en línea y no usa `HfSaveBar`. Código en `ReceivingSettingsForm.vue`.

**7.10 · Medio · Pies de diálogo distintos al resto de la app**
- Captura: `shots/07-payment-dialog-d.png`
- Qué pasa: los diálogos de pago, reversa y faltante alinean el pie a la izquierda con «Volver». El resto de la app alinea a la derecha «Cancelar» y luego la confirmación. «Guardar pago» está habilitado sin cambios. El título dice «Cambiar estado de pago» y el botón «Cambiar pago…».

**7.11 · Medio · Control segmentado con alturas distintas**
- Capturas: `shots/07-receipt-from-order-light-d.png`, `shots/07-payment-dialog-d.png`
- Qué pasa: mide 34px en Pago del formulario (y en Producto/Servicio y Neto/Bruto del producto) y 48px en el diálogo de pago. El sistema lo quiere tan alto como un control.

**7.12 · Medio · Fecha nativa sin tema**
- Captura: `shots/07-receipt-from-order-light-d.png`
- Qué pasa: el campo `datetime-local` muestra «dd / mm / aaaa ,––:––» sin el tema de la app, y «+ Nota» flota desalineado.

**7.13 · Medio · Lista de recepciones**
- Captura: `shots/07-receipts-list-light-d.png`
- Qué pasa: «Folio» se lleva el espacio libre (234px) y «Proveedor» se trunca en «Accesorios y J…». La búsqueda es «Buscar en esta página…». No hay columna Acciones, a diferencia de Órdenes. La fila de totales no suma.
- Arreglo: «Proveedor» como columna nombre (`meta.primary`) y búsqueda en el servidor.

**7.14 · Medio · Detalle de recepción fuera del patrón**
- Captura: `shots/07-receipt-reversed-d.png`
- Qué pasa: los badges van en el cuerpo, no en la meta del encabezado. Los totales van en una rejilla de dos columnas («Subtotal | Impuestos», luego «Total») en vez de filas alineadas a la derecha como en Ventas. Al revertir, el mismo mensaje sale dos veces: un banner info de 16px y un panel warning.

**7.15 · Medio · Compra directa con tres entradas para lo mismo**
- Capturas: `shots/07-direct-purchase-light-d.png`, `shots/07-direct-empty-submit-d.png`
- Qué pasa: para agregar un producto hay campo de escaneo, «Buscar producto» en el vacío y «+ Agregar producto». El error dice «Tus cantidades siguen aquí» cuando no hay ninguna.

**7.16 · Bajo · Deshabilitado ambiguo y copy**
- Captura: `shots/07-receipt-from-order-dark-d.png`
- Qué pasa: el «Todo llegó completo» deshabilitado parece seleccionado, sobre todo en oscuro. Copy: «Cada producto puede usar otra», «La de la sucursal (Último costo)», «20 Unidad».

**7.17 · Bajo · Lista de recepciones en teléfono**
- Captura: `shots/07-receipts-list-dark-m.png`
- Qué pasa: la fila de «Configuración» y «Compra directa» deja hueco a la izquierda. El placeholder se trunca. «Por pagar» va antes que «Revertida».

## Transversal

**X.1 · Medio · Pies de diálogo de 32px y ✕ de 28px en POS**
- Capturas: `shots/02-assign-dialog-d.png`, `shots/03-close-tab-confirm-d.png`
- Qué pasa: en POS y productos, los diálogos de asignar, autorización, quitar eje, cerrar pestaña y cambiar orden usan el tamaño por defecto de Nuxt (32px), y la ✕ mide 28px también en teléfono. Los diálogos nuevos de recepción usan 44px.
- Arreglo: fijar el tamaño en el slot de `UModal`.

---

## Top 10

1. **3.1** Total $0: tercer PIN del gerente, con placeholder y botón equivocados.
2. **7.1** Recepción revertida sigue «Por pagar · Adeudo».
3. **4.1** Detalle de venta: el regalo muestra precio $0 y descuento −$149.
4. **3.2** El PIN de «sin precio» se valida hasta el cobro y el de regalo al momento.
5. **1.1** La carga de códigos no enfoca el campo de captura al entrar.
6. **5.1** El precio de variante muestra «0.00» cuando hereda $389.00.
7. **7.4** El primario del detalle de recepción es «Revertir», en rojo sólido.
8. **7.5** Cerrar con faltante no dice qué se cancela.
9. **7.2 / 7.3** La celda de cantidad de la orden está rota y el encabezado de la orden se rompe en teléfono.
10. **5.2** La tabla de variantes recorta la columna Acciones a 1440.

---

## Expansión del sistema de diseño

Son patrones que ya existen en el código pero que `system.md` no documenta, o que documenta a medias, y por eso cada feature los resolvió distinto. Propuesta de reglas:

1. **HfSegmented, regla completa.**
   - Alto de control: 44px, en teléfono también.
   - Estado sin selección explícito con la nota «Elige una opción», y el error bajo el control.
   - Ancho estable al cambiar de estado.
   - Casos actuales: Producto/Servicio, Neto/Bruto, Pagada/Por pagar. Hoy miden 34px o 48px según la pantalla.
2. **Diálogo de autorización de gerente (`ManagerApprovalDialog`).**
   - Anatomía: resumen del renglón o de la venta (panel `--hf-surface-muted`), luego «Quién autoriza» como tarjetas radio compactas (aprobador sin PIN deshabilitado con motivo), luego el PIN (autofoco, `inputmode=numeric`, error bajo el campo con intentos restantes), luego el motivo (opcional u obligatorio según el caso), y al final el pie de 44px.
   - Regla de validación única: el PIN se valida al autorizar.
   - Regla de no repetir: una autorización cubre las siguientes de la misma venta.
   - Verbo único: «Autorizó».
3. **Línea de atribución.** `«<Tipo> · Autorizó: <nombre>»` en 12px muted con icono escudo. Es la misma en el carrito, el detalle, el ticket y el historial. Sin badge duplicado y nunca en tono éxito.
4. **Acciones de renglón (carrito y tablas editables).** Chips outline de 44px en touch (36px con puntero fino), en una sola fila con wrap ordenado, y destructivo al final. Reemplaza los chips de 24px de hoy.
5. **Campo de captura por escáner.** Autofoco cuando hay destino. Sticky en la superficie. Región de feedback fija bajo el campo (`aria-live`, tonos éxito y peligro con icono), sin desplazar el contenido. Se limpia al escanear. Si está deshabilitado, dice por qué. Se usa en la carga de códigos, en recepción y en el POS.
6. **Pie de resumen sticky (`ReceiptChecklistSummary`, totales del POS).**
   - A la izquierda, el checklist de bloqueos.
   - Al centro, piezas, total y base de impuestos rotulada.
   - A la derecha, secundario y primario. En teléfono van en columnas iguales.
   - Regla: una palomita verde solo cuando de verdad está completo.
7. **Stepper de cantidad (`ReceiptQuantityStepper`, cantidad del carrito).** Botones de 44px (hoy 40px y 28px), input tabular centrado, «de N pendientes» debajo en 12px muted, y deshabilitado en el mínimo con `aria-disabled`.
8. **Marca redonda de fila (`HfRowMark`) y tarjetas radio en diálogos.** Toda elección única dentro de un diálogo usa tarjetas radio con marca redonda al inicio, incluido «Quién autoriza». La palomita al final queda solo para la selección múltiple (`HfSelectableRows`).
9. **Editor de ejes (lista reordenable).**
   - Fila de 52px con asa de arrastre y nombre.
   - Acciones de 44px; en teléfono, ⋮ con «Quitar…» al final en peligro.
   - Toda operación es inmediata y con confirmación, sin una barra «Guardar orden» paralela.
   - Chips de valores en el orden de los ejes.
   - Separador de nombre de variante único («·»).
10. **Campo heredado.** Vacío, con el placeholder del valor heredado y la nota «Hereda del producto ($389.00)». Nunca un valor literal `0.00`.
11. **Panel de éxito.** Columna centrada de 32rem: icono en mosaico, título 16px/600, resumen en filas, nota y luego los botones dentro de la columna (secundario y primario). Además, `router.replace` para que recargar no repita la acción.
12. **Pie de diálogo.** Alineado a la derecha: «Cancelar» outline y luego la confirmación (peligro si destruye). Botones de 44px y ✕ de 44px. En teléfono, apilado a ancho completo. «Volver» solo cuando de verdad regresa a un paso anterior.
13. **Selector de opciones de producto en el catálogo (`CatalogDetailAxisSelector`).** Chips de 44px con estado seleccionado `--hf-active-soft` más borde y marca. Va antes del precio. La selección se refleja en la URL.
14. **Línea monetaria con descuento o regalo.** Precio unitario original, columna Desc. con el tipo («Regalo», «Promoción», «Manual») y subtotal. El signo menos tipográfico «−» (U+2212) en toda la app.
15. **Toast en POS.** Arriba a la derecha, o desplazado sobre el pie, para no tapar nunca «Cobrar» ni el total. El título dice qué pasó, nunca «Error» genérico.
16. **Campo de fecha y hora.** Un componente con el tema de la app en lugar del `datetime-local` nativo.
17. **Celda de cantidad con progreso** (orden de compra, recepción). Línea 1 «48 unidades» y línea 2 «Recibido 20 · Pendiente 28 · Cerrado 0» en 12px muted, con unidades en plural.

## Lo que está bien y hay que conservar

- **Carga de códigos:**
  - Valida el dígito verificador con un mensaje humano («el último dígito no coincide. Revisa que se haya leído bien»).
  - El duplicado nombra al dueño del código.
  - «Deshacer» funciona y devuelve el foco al campo.
  - Al guardar, el resaltado pasa solo a la siguiente fila.
- **Asignar código desde la venta:**
  - Las tarjetas radio con marca redonda y el paso «¿A qué variante?» se entienden a la primera.
  - «Asignar y agregar» resuelve todo en un paso.
- **Autorización:**
  - Guarda quién autorizó y el motivo.
  - El mensaje de PIN incorrecto dice los intentos restantes y el bloqueo de 15 minutos, y limpia el campo.
  - Cerrar una pestaña con productos ofrece «Guardar como cotización».
- **Ejes:**
  - Los textos de consecuencia en agregar, quitar y reordenar son claros («Las ventas, cotizaciones y demás registros ya guardados conservan su texto»).
  - Agregar un eje valida valor por valor.
  - Quitar un eje pide confirmación en rojo.
- **Catálogo:** la disponibilidad cambia por variante («Pocas piezas en Sucursal Centro») y la navegación con flechas en las opciones funciona.
- **Recepción:**
  - El banner «Supusimos que llegó todo lo pendiente. Ajusta solo lo que llegó diferente.».
  - El renglón con faltante usa `--hf-warning-soft` y «Falta 1», como pide el sistema.
  - El pie sticky lleva piezas y total.
  - «No se registró nada todavía»: el error conserva lo capturado.
  - En compra directa, los errores van bajo cada campo.
  - La reversa exige motivo y explica que el costo no se revierte.
  - El formulario en 390 tiene un buen pie de columnas iguales.
- **General:** ningún checkbox clásico. Foco visible de 2px en campos y botones. El oscuro mantiene contraste legible en todas las pantallas revisadas.

## Datos de prueba creados y limpiados

| Dato | Acción | Estado final |
|---|---|---|
| Código `7509990001118` en «Acondicionador de Agua 250 ml» | Asignado con la carga rápida | Quitado con «Deshacer»; verificado `barcode=null` por API |
| Código `7509990002221` en «Arnés Acolchado para Paseo · Chico» (variante `e81fbf67…`) | Asignado desde «Asignar a un producto» en la venta | Quitado con `PATCH …/variants/e81fbf67…/barcode {barcode:null}`; las 3 variantes verificadas en `null` |
| Producto «Auditoría UX Collar sin precio» (`3e0220af-eaf6-4824-b839-a49cdc292533`), variantes Chico/Azul y Grande/Rojo, eje Material agregado y luego quitado, inventario apagado | Creado en `/pos/products/new` | Eliminado; `GET` devuelve 404 |
| Pestaña «Venta 11» (borrador `41f09a26-b364-44f6-96c2-eae0f15b1873`): Arnés Chico (regalo aplicado y quitado) más un renglón sin precio con autorización retenida | Creada con «Nueva venta» | Cerrada con «Cerrar y descartar». **No se cobró ninguna venta.** |
| Recepción **C4** (`e8ce670f-dc46-462a-afd9-f58105140e23`) de la orden `5e57bb1a…`: 1 × Arena aglutinante, por pagar, factura `AUD-UX-001` | Registrada para ver el panel de éxito, el detalle y los diálogos de pago y reversa | **Revertida** con el motivo «Recepción de prueba de la auditoría UX»; el inventario se restó. Queda como registro revertido (no se puede borrar), el folio siguiente pasó a C5 y sigue mostrando «Por pagar $46.28» (hallazgo 7.1) |
| PIN equivocado (`1111`) una vez en «Regalar» | Prueba de error | Después se usó el PIN correcto. Quedó el aviso «Quedan 4 intentos»; no se llegó al bloqueo |
| `dist/` de `frontend-houndfe-worktrees/po-receiving` | Reconstruido con el comando autorizado | Lo sirve :4174 |

No toqué las pestañas Venta 1 a 10 que ya existían, ni la configuración de recepciones, ni los precios.
