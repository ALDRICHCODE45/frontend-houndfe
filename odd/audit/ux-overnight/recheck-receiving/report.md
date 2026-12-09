# Re-verificación en navegador: arreglos de la auditoría de recepción (sección 7)

Fecha: 2026-12-09. Rama `feat/po-receiving`. HEAD `ba7f7129`: es `77ed3ab7` más un commit que solo toca `odd/tasks/po-receiving.md`, así que el código es el de `77ed3ab7`.
Preview: `:4174` → dev `:3003`. El `dist/` se construyó a las 05:01:51, después del commit (05:00:49), e incluye `receipt-payment-state` con «sin adeudo».
Herramientas: Playwright con Chromium headless, desde los `node_modules` del worktree. Scripts en `scripts/` (`server.mjs` en el puerto 9361, `do.mjs`, `quad.js` para las 4 variantes, `dlginfo.js` para medir diálogos). Capturas en `shots/`.
Matriz: 1440×900 (`-d`) y 390×844 (`-m`), en claro y en oscuro (`emulateMedia` más la clase `.dark`). En cada pantalla medí controles (tamaño y deshabilitado), desborde, errores de consola y HTTP ≥400, y las peticiones que no son GET.
Estándar: `design/system.md`.

Consola y red: no salió ningún `pageerror`, `console.error` ni HTTP ≥400 en todo el recorrido.

## Conteo

| Veredicto | Hallazgos |
|---|---|
| CONFIRMED | 11 (7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.10, 7.11, 7.15) |
| NOT FIXED, parcial ya declarado en L10 | 5 (7.9, 7.12, 7.13, 7.16, 7.17) |
| NOT FIXED, fuera del alcance de L10 | 1 (X.1) |
| NOT FIXED, que L10 daba por arreglado | 1 (7.14, solo el mensaje duplicado) |
| REGRESSION | 0 |

Verificaciones extra que pidió el dueño, todas OK: el panel de éxito en 390, los diálogos de pago y reversa en 390, la configuración en oscuro y el picker de la orden de compra.

---

## Veredicto por hallazgo

**7.1 · CONFIRMED · Una recepción revertida ya no aparece «Por pagar»**
- Lista: C2, C4 y ahora C5 muestran el badge neutral «Revertida · sin adeudo» y no hay badge «Por pagar». La fila de totales excluye las revertidas ($1,092.72 = C1 + C3).
- Detalle de C4: «Pago · Sin adeudo (revertida)». El ⋮ no aparece, así que «Cambiar pago…» tampoco.
- Orden «juguetes de temporada»: C4 y C2 dicen «Revertida · sin adeudo».
- Filtro de pago: «Todos | Pagadas | Por pagar | Sin adeudo (revertida)». «Sin adeudo» devuelve C2 y C4. «Por pagar» queda vacío. «Pagadas» devuelve C1 y C3.
- Capturas: `shots/71-receipts-list-{light,dark}-{d,m}.png`, `shots/71-receipt-c4-{light,dark}-{d,m}.png`, `shots/71-payment-filter-light-d.png`, `shots/71-filter-reversed-light-d.png`, `shots/72-order-partial-light-d.png`.

**7.2 · CONFIRMED · Celda de cantidad**
- «48 unidades» y «18 unidades» van en la columna Cantidad.
- «Recibido 20 · Pendiente 28» va en su propia línea de 12px muted, debajo del nombre del producto (no debajo de la cantidad). Se ve igual en claro y en oscuro.
- En teléfono: «Recibido 20 · Pendiente 28» y luego «48 unidades × $39.90».
- Capturas: `shots/72-order-partial-{light,dark}-{d,m}.png`.

**7.3 · CONFIRMED · Barra de «Recibir mercancía» en teléfono**
- En la orden «juguetes de temporada» a 390, «Recibir mercancía» está en una barra sticky inferior de 358×44.
- El encabezado (badge, meta y título) ya no se encima con nada.
- La orden confirmada «croquetas» se comporta igual.
- Capturas: `shots/72-order-partial-{light,dark}-m.png`, `shots/73-order-confirmed-light-m.png`.

**7.4 · CONFIRMED · Acciones del encabezado del detalle**
- Recepción pagada (C1): no hay primario. El ⋮ trae «Cambiar pago…» y, después de un separador, «Revertir recepción…» en `--hf-danger`. Los ítems miden 44px.
- Recepción por pagar (C5 de prueba): el único primario es «Registrar pago…» (164×44). En teléfono pasa a la barra inferior (358×44).
- Capturas: `shots/74-receipt-c1-{light,dark}-{d,m}.png`, `shots/74-receipt-menu-{light,dark}-d.png`, `shots/74-receipt-owed-primary-light-{d,m}.png`.

**7.5 · CONFIRMED · Cerrar con faltante muestra lo que se cancela**
- Contenido del diálogo: «Se cancela · Arena aglutinante… · 28 unidades · ≈ $1,117.20 sin imp.», luego «Total cancelado ≈ $1,117.20 sin imp.» y la nota del importe aproximado.
- En «Solo algunos renglones» pide elegir los renglones antes de mostrar el resumen.
- «Sí, cerrar orden» es rojo (`#b42318`) y se habilita al escribir el motivo.
- Lo cancelé las dos veces y no hubo ninguna petición que no fuera GET.
- Capturas: `shots/75-close-shortfall-{light,dark}-{d,m}.png`, `shots/75-close-some-lines-light-d.png`, `shots/75-close-enabled-light-d.png`.

**7.6 · CONFIRMED · Panel de éxito y recarga sin reenvío**
- Registré la compra directa C5. Hubo exactamente un `POST /procurement/goods-receipts` y la URL quedó en `/procurement/receipts/nueva?recepcion=a60281ed…`.
- Recargué y luego volví a entrar 3 veces más (oscuro en escritorio, claro y oscuro en 390). En todos los casos se ve el mismo panel de éxito y hubo **0 peticiones que no fueran GET**.
- Los botones ya están dentro de la columna de 32rem.
- Capturas: `shots/76-success-light-d.png`, `shots/76-success-reloaded-{light,dark}-{d,m}.png`.

**7.7 · CONFIRMED · La validación señala lo que bloquea**
- Probé sin Pago y con un faltante de 1 pieza. El banner rojo solo dice «Indica si la compra está pagada o por pagar.».
- El faltante sale en el banner informativo: «Se registra tal cual: lo que falte sigue pendiente».
- El error de Pago aparece bajo el control.
- El pie dice «0 de 1 producto completo», sin palomita, y la advertencia «Faltan piezas en 1».
- El segmentado mantiene 256×44.
- No hubo POST.
- Captura: `shots/77-submit-nopay-light-d.png`.

**7.8 · CONFIRMED · Base de impuestos rotulada**
- Éxito: «$83.52 con imp. · pagada».
- Formulario: «$72.00 sin imp.».
- Detalle: «Subtotal sin imp.» y «Total con imp.».
- Captura: `shots/76-success-light-d.png`.

**7.9 · NOT FIXED, parcial ya declarado · Configuración de recepciones**
- Arreglado:
  - Prefijo y Siguiente número miden 44px y quedan alineados.
  - Los títulos van en 16px/600.
  - Los selects miden 44px.
  - El oscuro se lee bien.
- Pendiente:
  - No se usa `HfSaveBar`.
  - «Guardar configuración» está habilitado sin cambios.
  - En 390 el botón queda en línea, a la derecha y con 182px de ancho, en vez de columnas de 44px.
- Capturas: `shots/79-settings-{light,dark}-{d,m}.png`.

**7.10 · CONFIRMED · Pies de diálogo**
- Pago, reversa y cerrar con faltante alinean el pie a la derecha: «Cancelar» outline y luego la confirmación.
- En 390 los botones se apilan a lo ancho, 326×44.
- «Guardar pago» está deshabilitado mientras no haya cambios.
- El título del diálogo coincide con la acción («Cambiar pago»).
- Capturas: `shots/710-payment-dialog-{light,dark}-{d,m}.png`, `shots/710-reverse-dialog-{light,dark}-{d,m}.png`, `shots/710-reverse-filled-dark-m.png`.

**7.11 · CONFIRMED · Segmentado de 44px**
- `.hf-segmented` mide 44px en Pago del formulario, en el diálogo de pago y en Impuestos y Política del renglón: 2px de padding, 1px de borde y segmentos de 38px.
- Capturas: `shots/710-payment-dialog-light-d.png`, `shots/76-direct-line-light-d.png`.

**7.12 · NOT FIXED, parcial ya declarado · Fecha nativa**
- La «Fecha de recepción» sigue siendo `datetime-local` nativo («dd / mm / aaaa , ––:––»).
- «+ Nota» flota a la derecha.
- Captura: `shots/77-receive-form-light-d.png`.

**7.13 · NOT FIXED, parcial ya declarado · Lista de recepciones**
- Arreglado: «Proveedor» ya no se trunca a 1440.
- Pendiente:
  - La búsqueda sigue siendo «Buscar en la página», sin búsqueda en el servidor.
  - No hay columna Acciones.
- Captura: `shots/71-receipts-list-light-d.png`.

**7.14 · NOT FIXED (parcial) · Detalle de recepción**
- Arreglado:
  - Los badges van en la meta del encabezado.
  - Los totales van en filas alineadas a la derecha.
- Sigue mal: justo después de revertir aparecen dos avisos seguidos. Primero un banner info de 16px, «Recepción revertida.», y debajo el panel warning con el mismo hecho. Al recargar queda solo el panel.
- Captura: `shots/76-c5-reversed-light-d.png`.

**7.15 · CONFIRMED · Compra directa sin tres entradas**
- Vacío: el campo de escaneo y «Buscar producto».
- Con renglones: el campo de escaneo y «+ Agregar producto».
- Captura: `shots/715-direct-empty-{light,dark}-{d,m}.png`.

**7.16 · NOT FIXED, parcial ya declarado · Deshabilitado y copy**
- Arreglado: «Todo llegó completo» deshabilitado ya no parece seleccionado, ni en oscuro.
- Copy pendiente: «La de la sucursal (Último costo)» y «Puedes cambiarla en cada producto».
- Captura: `shots/77-receive-form-dark-d.png`.

**7.17 · NOT FIXED, parcial ya declarado · Lista de recepciones en teléfono**
- Arreglado:
  - Ya no hay hueco a la izquierda.
  - «Revertida · sin adeudo» es un solo badge.
- Pendiente:
  - Las acciones van arriba y la búsqueda abajo, al revés de lo que pide el sistema.
  - El placeholder se corta («Buscar en la págin»).
- Captura: `shots/71-receipts-list-dark-m.png`.

**X.1 · NOT FIXED · Pies de diálogo de 32px**
- Fuera del alcance de L10, pero se ve dentro del flujo de recepción: el guard compartido «¿Salir sin guardar?» (`useLeaveGuard.ts`) usa botones de 32px en escritorio. En teléfono sí miden 44px.
- Capturas: `shots/77-cancel-confirm-light-d.png`, `shots/80-discard-confirm-light-d.png`.

### Verificaciones extra

- **Panel de éxito en 390:** OK. Columna completa, botones apilados de 358×44 y nota con icono. Capturas: `shots/76-success-reloaded-{light,dark}-m.png`.
- **Diálogos de pago y reversa en 390:** OK. Pie apilado de 44px, ✕ de 44px y segmentado de 44px. Con «Por pagar» aparece «Vence el (opcional)» con fecha temada. Capturas: `shots/710-*-m.png`, `shots/710-payment-owed-light-m.png`.
- **Configuración en oscuro:** OK en contraste. Siguen los pendientes de 7.9.
- **Picker de la orden de compra:** OK. En un borrador nuevo busqué «Acondicionador» y elegí «Acondicionador de Agua 250 ml». Luego busqué «Alimento en hojuelas» y se agregó exactamente «Alimento en hojuelas Tetra TetraMin 200 g».
  - Prueba de estrés: escribí «Acondicionador», a los 150 ms Ctrl+A, «Alimento en hojuelas» y Enter inmediato. Se agregó otra vez exactamente «Alimento en hojuelas…».
  - Descarté el borrador con «Salir sin guardar». Nunca se guardó: 0 peticiones que no fueran GET, y la lista sigue en 15 órdenes.
  - Capturas: `shots/80-search-acond-light-d.png`, `shots/80-picked-acond-light-d.png`, `shots/80-search-hojuelas-light-d.png`, `shots/80-picked-hojuelas-light-d.png`, `shots/80-fast-enter-light-d.png`, `shots/80-discard-confirm-light-d.png`.

---

## Problemas nuevos frente a `design/system.md`

### Medio

**N1 · «Fuera de la orden» en una compra directa**
- Capturas: `shots/76-direct-ready-light-d.png`, `shots/74-receipt-owed-primary-light-d.png`, `shots/76-c5-reversed-light-d.png`
- Qué pasa: una compra directa no tiene orden. Aun así, el renglón muestra el resultado «Fuera de la orden» en el formulario y el badge «Fuera de la orden» en el detalle. Además, las columnas «Pedido» y «Ya recibido» quedan siempre en «—».
- Arreglo:
  - Cuando `purchaseOrderId` es nulo, mostrar el resultado «Listo» (o «Completo») y no pintar el badge `outsideOrder`.
  - En compra directa, ocultar las columnas Pedido y Ya recibido.

**N2 · «Falta cantidad» en rojo antes de que el usuario haga algo**
- Captura: `shots/76-direct-line-light-d.png`
- Qué pasa: al agregar un producto a la compra directa, el resultado aparece de inmediato en tono peligro. El sistema reserva `--hf-danger` para lo que está mal y usa el tono warning para lo pendiente (el mismo patrón que 5.5).
- Arreglo: tono neutral o warning, «Escribe la cantidad», hasta que se intente registrar.

**N3 · «Cerrar con faltante…» no está marcado como destructivo en el ⋮ de la orden**
- Captura: `shots/75-order-menu-light-d.png`
- Qué pasa: la acción cancela lo pendiente y la orden deja de admitir recepciones, pero se ve igual que «Descargar PDF», sin separador ni color de peligro. El diálogo de confirmación sí es rojo.
- Arreglo: separador y `--hf-danger`, al final del menú (regla RowActionsMenu).

**N4 · «Agregar renglón de la orden» ofrece un renglón cerrado**
- Captura: `shots/77-add-order-line-options-light-d.png`
- Qué pasa: el selector ofrece «Arenero cubierto para gato Catit», que está «Cerrado 18 · Pendiente 0». Ya estaba anotado como pulido en L7 y sigue igual.
- Arreglo: excluir los renglones con `closedQuantity > 0` y pendiente 0. Si no queda ninguno, ocultar el campo.

**N5 · Guard «¿Salir sin guardar?» con pie de 32px en escritorio**
- Capturas: `shots/77-cancel-confirm-light-d.png`, `shots/80-discard-confirm-light-d.png`
- Qué pasa: los botones miden 126×32 y 130×32, junto a una ✕ de 44px. Es el mismo problema que X.1 y lo usan la recepción y la orden de compra.
- Arreglo: `size="lg"` (44px) en `useLeaveGuard`/`ConfirmModal`, como en los diálogos de recepción.

**N6 · Primarios deshabilitados sin explicar por qué, y motivo obligatorio sin marcar**
- Capturas: `shots/710-reverse-dialog-light-d.png`, `shots/75-close-shortfall-light-d.png`
- Qué pasa: «Sí, revertir» y «Sí, cerrar orden» siguen deshabilitados hasta escribir el motivo, pero «Motivo» no dice que es obligatorio y no hay texto que explique el bloqueo. El sistema pide que un primario deshabilitado siempre se explique.
- Arreglo: etiqueta «Motivo (obligatorio)», o dejar el botón habilitado y mostrar el error bajo el campo al confirmar.

### Bajo

**N7 · Dos avisos después de revertir (residuo de 7.14)**
- Captura: `shots/76-c5-reversed-light-d.png`
- Qué pasa: «Recepción revertida.» va en 16px sobre `--hf-active-soft`, encima del panel warning. «Estado de pago actualizado.» usa el mismo banner de 16px (`shots/74-receipt-owed-primary-light-d.png`).
- Arreglo: un toast para el resultado de la acción y dejar solo el panel persistente. Si se queda como banner, que sea de 13px.

**N8 · Totales que no cuadran con el filtro**
- Captura: `shots/71-filter-reversed-light-d.png`
- Qué pasa: con «Sin adeudo (revertida)», la fila de totales dice «2 recepciones · $0.00» mientras las filas suman $3,847.83.
- Arreglo: rotular «Revertidas, no suman», como en Órdenes («3 canceladas, no suman»).

**N9 · Esquinas del recuadro de renglones de la orden abiertas**
- Captura: `shots/72-lines-crop-light-m.png`
- Qué pasa: el borde de 12px de `.order-lines` se corta en las esquinas, en escritorio y en teléfono. No es regresión: ya pasaba en `07-order-slideover-light-m`.
- Arreglo: `overflow: hidden` en `.order-lines`, o el mismo radio en la primera y la última fila.

**N10 · Anillo de foco visible al abrir con el ratón**
- Capturas: `shots/72-order-partial-light-d.png`, `shots/71-receipt-c4-dark-m.png`
- Qué pasa: al abrir la orden, «Recibir mercancía» (escritorio) y la flecha atrás (teléfono) muestran el anillo de 2px sin que se haya usado el teclado.
- Arreglo: enfocar el título o el contenedor (`tabindex=-1`), o usar `focus({ focusVisible: false })`.

**N11 · ✕ y flecha atrás de 28×44 en los slideovers de detalle**
- Captura: `shots/74-receipt-c1-light-m.png`
- Qué pasa: el sistema pide 44px de hit area. Pasa en el detalle de recepción y en el de orden, en escritorio y en teléfono.
- Arreglo: `min-width: 44px` en el botón de cerrar del header.

**N12 · Diálogo de faltante: orden y espaciado**
- Captura: `shots/75-close-some-lines-light-d.png`
- Qué pasa:
  - El resumen «Se cancela» va antes de los controles que lo determinan.
  - Entre un campo y la etiqueta siguiente hay unos 8px, cuando el resto usa 16px.
  - «Lo que ya se recibió se conserva» aparece dos veces.
  - A 1440 el nombre del producto se parte en 3 líneas mientras sobra ancho en la columna de cantidad.
- Arreglo: «Qué cerrar» y los renglones primero, luego el resumen y luego el motivo, con `gap` de 16px, y la frase una sola vez.

**N13 · Copy menor**
- Capturas: `shots/72-order-partial-light-d.png`, `shots/710-payment-owed-light-m.png`, `shots/73-order-confirmed-light-m.png`
- Qué pasa:
  - «Recibido 0 · Pendiente 0 · Cerrado 18» es ruido; basta «Cerrado sin recibir 18».
  - El diálogo de pago dice «El adeudo es el total de la recepción» sin dar el monto ($83.52).
  - En teléfono el título de la orden se trunca («Alimentos Premium para Mascotas…»); conviene permitir 2 líneas.
  - En configuración, el valor de los selects va en 600 y el de los inputs en 400.

**N14 · Stepper de cantidad de 40px**
- Captura: `shots/76-direct-line-light-d.png`
- Qué pasa: los botones «Restar 1» y «Sumar 1» miden 40×40. La expansión 7 del reporte propone 44px. No es regresión.

## Expansión del sistema de diseño (sigue pendiente)

L10 deja pendientes para `system.md` cinco entradas: la celda de cantidad con progreso en plural, el panel de éxito, el pie de diálogo, el segmentado de 44px y que el picker solo acepte resultados del texto escrito. En navegador, las cinco ya se comportan como dice la propuesta, así que se pueden documentar tal cual. Además propongo:

- **Compra directa sin orden:** no mostrar marcadores de «orden» (`Fuera de la orden`, Pedido, Ya recibido).
- **Acción destructiva en un ⋮ de detalle:** también aplica a «Cerrar con faltante…», no solo a «Revertir…».
- **Resultado de una acción en el detalle:** toast; el panel persistente es solo para el estado.

## Datos de prueba creados y limpiados

| Dato | Acción | Estado final |
|---|---|---|
| Recepción **C5** (`a60281ed-bd29-4518-a8e8-dd8481b01119`): compra directa, proveedor «Accesorios y Juguetes Patitas», 1 × «Acondicionador de Agua 250 ml» a $72.00 sin imp. ($83.52 con imp.), PAGADA, factura `RECHECK-UX-01` | `POST /procurement/goods-receipts`, un solo POST. Recargué el éxito 4 veces sin reenvío | Primero `PATCH …/payment` a Por pagar, para ver el primario «Registrar pago…». Luego **revertida** (`POST …/reverse`) con el motivo «Limpieza de la re-verificación UX (recepción de prueba)». Queda como registro revertido, «Revertida · sin adeudo»; no se puede borrar. El inventario se restó. El costo del producto no cambió ($72.00 → $72.00). El folio siguiente pasa a **C6** |
| Borrador de orden de compra con 3 renglones (Acondicionador y 2 × Alimento en hojuelas) | Prueba del picker | Nunca se guardó: «Salir sin guardar», 0 peticiones que no fueran GET, la lista sigue en 15 órdenes |
| Diálogos de cerrar con faltante (2 veces), cambiar pago (C1) y revertir (C1) | Abiertos y cancelados | Sin peticiones que no fueran GET. C1 sigue Pagada y activa; la orden «juguetes» sigue Recibida parcialmente |
| Formulario «Recibir mercancía» de la orden «juguetes» (27 de 28, sin pago) | Intento de registro bloqueado por la validación | Sin POST; salí con «Salir sin guardar» |

No toqué la configuración de recepciones, los precios ni otras órdenes.

## Notas de método

- El driver usa el puerto 9361 porque el 9345 estaba ocupado por otro proceso. Ya lo detuve.
- Un clic de prueba sobre «Configuración» expandió el grupo «Configuración» de la barra lateral en `79-settings-light-d`. Es un artefacto del recorrido, no de la app.
- Borré con `rm` una captura de prueba mía (`79-settings-try.png`) dentro de `shots/`. No toqué nada más.
- Sin verificar: `prefers-reduced-motion`.
