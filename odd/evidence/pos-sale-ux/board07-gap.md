# Board 07 vs live app — gap list (T4k, S9, S10, owner L22)

Board: `design/pos-sale-ux-redesign/07-pedido-ajuste-envio.html` (frames 1–2 + «Estados») and the order frames 3–4 of `08-movil-y-estados.html`.
App: branch `design/pos-sale-ux-redesign` at `c7a16a77`, `pnpm build` (API `localhost:3000`), `pnpm preview` on :4177, dev audit account. One sale tab with 3 products and a customer with an address («Carmen Prueba Ubicación», picked by the search «Bruno», which matches her pet). «Pasar a pedido» → Paquetería → quote said products were missing measures → «Cambiar paquete» by hand (40×30×25 cm, 12 kg) → 14 rates → first rate (Imile · Express $142.47). Then the adjust modal at 1366×768 and 390×844: saved «Envío gratis» (reason chip «Cliente frecuente»), then «Volver al predeterminado». Both tabs were discarded (`discarded: true`). Nothing was charged and no label was bought.

Scripts: `scripts/T4k-board07.mjs`, `scripts/T4k-board08.mjs`, `scripts/T4k-live.mjs`. Shots: `shots/T4k-board07-*.png`, `shots/T4k-board08-frame{3,4}.png`, `shots/T4k-live-*.png`.

**Data vs design.** These come from dev data and are **not** gaps: customer and product names, 3 vs 2 products, prices, $142.47 vs $147.18, 14 vs 12 rates, «Política v4» vs «v3», no «Descuentos» row (no order promotion applied to this customer in dev), the hand-captured package, and «Seguro no disponible con esta paquetería». Rows marked **D** are data. Rows marked **G** are real design gaps.

Severity: **H** = the owner will notice it at a glance (layout, structure, a broken state). **M** = visible copy, order, or style difference. **L** = small spacing, size, or token detail.

## 1 · Summary panel at 1366 (board frame 1 vs `T4k-live-order-1366x768.png`, `T4k-live-summary-1366x768.png`)

| # | Board 07 says | App shows | Gap | Sev |
|---|---|---|---|---|
| 1.1 | Summary is a flush right column 400 px wide with a `border-left` and no card. Header is 56 px: «Resumen del pedido» (15 px) plus a method badge **«Paquetería»** | A floating card 419 px wide (radius 12, 1 px border, gap from the workspace). Header is 68 px: «Resumen del pedido» (~20 px), subtitle with the customer name, and a generic **«Pedido»** badge | G | M |
| 1.2 | «2 productos · 2 unidades» disclosure is **open** (chevron down) and lists each product with its line total | Disclosure is **closed** (chevron right) and the products are hidden | G | M |
| 1.3 | Row order: Productos → Descuentos (with promo name) → divider → **Envío $147.18** (small: «Afimex · Standard · 2 días») → Apoyo de envío → charge row → «Te faltan…» → «Por qué este cobro» | Productos → (Descuentos) → divider → block title **«Envío · Imile Express»** → **«Costo del envío $142.47»** → «Apoyo» → **«Por qué este apoyo»** → charge row → «Te faltan…» → **«Asegurar el envío» block** → method note | G | H |
| 1.4 | Shipping is one row, «Envío», with the service and delivery time on a small line | A heading «Envío · {carrier service}» plus a muted «Costo del envío» row. No delivery time | G | M |
| 1.5 | «Apoyo de envío **$0.00**», small line «Política v3 · no aplica a este pedido» | «Apoyo **Sin apoyo**» (muted text, no amount, no policy line) | G | M |
| 1.6 | Disclosure «**Por qué este cobro**» sits **after** the charge row and the notice. Content is sentences: «$120 por pieza de más de $500 — no aplica: ninguna pieza pasa de $500.» / «Envío gratis desde $1,500 — no aplica: te faltan $855.90.» / «Política v3 · se da el apoyo más alto, no se suman.» | «**Por qué este apoyo**» sits **before** the charge row. When open (`T4k-live-summary-why-1366x768.png`) it shows a grey box with two-line rules plus a «—» amount column: «$120 por pieza de más de $500 / No aplica: ninguna pieza de más de $500 —», «… · se da la más alta, no se suman» | G | M |
| 1.7 | Charge row: 60 px, radius 8, `--hf-field` background, `--hf-border` border (field border on hover). Grid is text \| amount \| 36 px pen. Amount is 16 px/600, **vertically centred** with the pen. Small line «**Toca para ajustar (gerente)**» | 69 px, radius 6, border `--hf-border` (active on hover). Amount is **18 px**, aligned to the label's baseline (top line, not centred). Pen is **32 px**, radius 8. Small line «**Toca para ajustar**» (no «(gerente)») | G | L |
| 1.8 | Tooltip «Ajustar cobro de envío» above the row. Accessible name **includes the amount** | Tooltip «Ajustar cobro de envío» (shows below, `T4k-live-after-free-1366x768.png`). `aria-label` is «Ajustar cobro de envío» with no amount; the amount only appears through `aria-describedby` | G | L |
| 1.9 | Free-shipping notice is **gold** (`--hf-gold-soft` / `--hf-gold-ink`, 12 px/600, gift icon). Copy: «Te faltan $855.90 **en productos** para envío gratis **(desde $1,500.00)**», wrapping to 2 lines | Notice is **blue** (`--hf-active-soft`, blue border, 13 px/600). Copy: «Te faltan $633.00 para envío gratis», with no «en productos» and no threshold. It wraps (no cut-off) | G | M |
| 1.10 | No insurance block in the summary | «Asegurar el envío / Con el valor de la mercancía / Seguro no disponible con esta paquetería / Desactivado» block inside the summary (switch, lock note) | G (the block's existence; its text is D) | M |
| 1.11 | «Puede quedar saldo; la guía se genera cuando el pedido esté pagado completo.» lives in the **footer**, under the total | «Puede quedar saldo, pero la guía se genera solo con el pedido pagado completo.» is a note at the end of the **scrolling body**. At 1366 it is cut off under the fold | G | M |
| 1.12 | «A 1366 el resumen cabe completo» without scrolling | Summary body scrolls: `scrollHeight 561 > clientHeight 524` (the insurance block and the note push past the fold) | G | M |
| 1.13 | Footer: «Total del pedido» plus a big amount (~26 px), the note, and a **~48 px** «Cobrar pedido · $791.28» button | Footer: total row plus a **36 px** button «Cobrar pedido · $1,009.47». No note | G | L |
| 1.14 | «Descuentos / Regalo de bienvenida · 5 % −$33.90» in green | Row exists in code (`order-discount`). Not shown here: no order promotion applied in dev | D | — |

## 2 · Summary after saving «Envío gratis» (board «Estados» vs `T4k-live-after-free-1366x768.png`)

| # | Board 07 says | App shows | Gap | Sev |
|---|---|---|---|---|
| 2.1 | Charge row shows **who and when**, «Patricia Gómez · 13:58», plus a tag «● Cobro ajustado por gerente». Amount $0.00 | No who or when. Pill «Cobro ajustado por gerente **· Envío gratis**» (adds the preset name, no dot) and $0.00. Row border turns active ✓ | G | M |
| 2.2 | «Apoyo de envío −$147.18», small line «Ajuste de gerente · Cliente frecuente» | «Apoyo de envío **· Ajuste de gerente** −$142.47», small line «**Reemplaza la política** · Cliente frecuente» | G | L |
| 2.3 | «Por qué este cobro» stays and explains: «**Ajuste de gerente** · el cliente no paga envío. Reemplaza la política de apoyo en este pedido.» + «Política v3 · se da el apoyo más alto, no se suman.» | The «Por qué» disclosure **disappears** when the charge is adjusted (`v-if="support && !adjusted"`) | G | M |
| 2.4 | «Te faltan…» notice hidden when the charge is $0.00 | Hidden ✓ | no | — |
| 2.5 | Total and button match the preview ($644.10) | $867.00 matches the preview ✓. After «Volver al predeterminado» the summary goes back to policy text, the notice, and $1,009.47 ✓ (`T4k-live-after-default-1366x768.png`) | no | — |

## 3 · «Ajustar cobro de envío» modal at 1366 (board frame 2 + «Sin cambio» vs `T4k-live-modal-*-1366x768.png`)

| # | Board 07 says | App shows | Gap | Sev |
|---|---|---|---|---|
| 3.1 | 620 px wide. Fits 768 px with no inner scroll (cards, preview, reason and footer all visible) | 576 × 704 px. **Body scrolls** (`scrollHeight 782–868 / clientHeight ~561`). Reason chips, textarea and helper are below the fold (`T4k-live-modal-bottom-1366x768.png`) | G | H |
| 3.2 | Cards in a **2-column grid**: [Envío gratis \| Apoyo en porcentaje] [Apoyo en monto \| Cobrar un monto fijo] [Volver al predeterminado], each ~285 × 68 px | **One column** of 5 full-width cards, 526 × 71 px each (~400 px of height) | G | H |
| 3.3 | Card titles: «Envío gratis», «**Apoyo en porcentaje**», «**Apoyo en monto**», «**Cobrar un monto fijo**», «Volver al predeterminado» | «Envío gratis», «**% de apoyo**», «**Monto de apoyo**», «**Monto a cobrar**», «Volver al predeterminado» | G | M |
| 3.4 | Card descriptions show the **result**: «El cliente no paga envío», «50 % del envío → cobra $73.59», «$100.00 de apoyo → cobra $47.18», «Escribe cuánto paga el cliente», «No hay ajuste guardado» | Generic text: «El cliente no paga el envío.», «La tienda paga un porcentaje del envío.», «La tienda paga un monto del envío.», «Escribe cuánto paga el cliente.», «No hay ajuste guardado.» / «Regresa al cobro de la política ($142.47).» | G | M |
| 3.5 | «Cobrar un monto fijo»: field «**Monto que paga el cliente**» (`$ 147.18`, ~220 px) **below the card grid** | Field «**Cobro de envío al cliente**» **inside** the selected card, full card width (`T4k-live-modal-unchanged-1366x768.png`). % and amount also type their value inside the card (board implies preset 50 % / $100 values; open question: are they editable?) | G | M |
| 3.6 | Disabled «Volver al predeterminado» has a grey `--hf-page` background and muted title | Faded (opacity) white card | G | L |
| 3.7 | Subtitle: «Afimex · Standard cuesta $147.18 · hoy el cliente paga $147.18 · **solo gerentes**» | «Imile Express cuesta $142.47 · hoy el cliente paga $142.47 **de envío**». No «solo gerentes», and the service is written «Imile Express» while the rate table says «Imile · Express» | G | L |
| 3.8 | A card is always selected (frame 2: Envío gratis; «Sin cambio»: Cobrar un monto fijo), so «Después» always has values | Opens with **no card selected**: «Después» shows «—» and the footer hint says «Elige cómo ajustar el cobro.» (`T4k-live-modal-open-1366x768.png`) | G (minor; the app's choice is defensible) | L |
| 3.9 | Preview row order: **Cobro de envío al cliente → Apoyo de la tienda → Total del pedido**. Only «Total del pedido» label is bold, «Después» values bold. Background is light neutral | Order: **Apoyo de la tienda → Cobro de envío al cliente → Total del pedido**. «Cobro…» and «Total…» labels bold. Background is `--hf-surface-muted` (blue-grey) | G | M |
| 3.10 | Reason: «Motivo (obligatorio)» + **4 chips**: Cliente frecuente, Compensación por retraso, Error en la cotización, **Otro**. No text area | **3 chips** (no «Otro»), plus an always-visible textarea «Escribe el motivo o elige uno», plus helper «Queda en el historial del pedido.» | G | M |
| 3.11 | Footer: «ⓘ Este ajuste no cambia el cobro.» as plain muted text left, then «✕ Cancelar» and «✓ Guardar ajuste» (disabled) | Same copy and buttons. The message sits in a **blue soft pill**. Disabled logic matches: Guardar disabled with no card, unchanged amount, or a no-op preset; enabled for Envío gratis and 50 %; «Volver al predeterminado» enabled only with an adjustment and then saves ✓ | G (style only) | L |
| 3.12 | Esc closes and focus goes back to the row | ✓ (T4g verified; UModal) | no | — |

## 4 · Order workspace (left column) at 1366 (board frame 1 vs `T4k-live-order-top-1366x768.png`, `T4k-live-order-1366x768.png`)

| # | Board 07 says | App shows | Gap | Sev |
|---|---|---|---|---|
| 4.1 | Header bar (60 px, no card): «← Volver a la venta» + «**Pedido de Bruno Hernández**» / «2 productos · 2 unidades · **se guarda solo**». Body below it on the page background, in separate cards | The whole workspace is one white card (radius 12). Header: «← Volver **a venta**» + «**Pedido**» / «Carmen … · 3 productos · 3 unidades». No «se guarda solo» | G | M |
| 4.2 | «Entrega»: **3 method cards in one row** (~270 × 68). Descriptions are operational data: «Skydropx y Envíos Perros · 1–5 días», «Zona Roma Norte · hoy», «Sucursal Centro · sin costo» | **3 stacked full-width cards** (794 × 71, ~250 px tall). Descriptions are policy text: «Se paga completo antes de generar la guía.», «Cargo de la zona; puede quedar saldo al entregar.», «Se aparta para el cliente; paga el saldo al recoger.» | G | H |
| 4.3 | Address and package share **one card**: address (2 lines) + «✎ Cambiar dirección», divider, «Caja mediana · 13.9 kg · 45 × 35 × 30 cm» + «✎ Cambiar paquete» (outline buttons with a pencil) | Separate sections: «Dirección» heading + small «Cambiar», an info banner («El cliente no tiene correo…»), then «Paquete: **Capturado a mano** · …» + «Motivo del cambio…» + **text button «Usar caja automática»** + «Cambiar paquete» | G (banner and hand-captured package are D) | M |
| 4.4 | «**Tarifa** · 12 opciones de 2 proveedores · cotizado 13:50» + outline «⟳ Volver a cotizar» | «**Elige la tarifa**» + «14 opciones … · cotizado 03:43 a.m.» + ghost «Volver a cotizar» | G | L |
| 4.5 | Rate table: **3 columns, Servicio \| Entrega \| Precio**. Name «Afimex · Standard» + badge, small line «Skydropx · recolección hoy». **One price**, ✓ on the selected row, no radios (pin 4: «una sola columna de precio cuando costo y paga el cliente son iguales») | **6 columns**: radio \| Paquetería y servicio \| Proveedor (chip) \| Entrega \| Recolección \| **Costo \| Paga el cliente**. The selected row **repeats «$142.47 $142.47»**. Radio circles on every row | G | H |
| 4.6 | Whole order fits 1366 × 768: delivery, address, package and the first 5 rates visible without scrolling | Delivery + address take the first viewport. After a rate is picked the left body is scrolled down, and the rates start at y≈370 | G | M |

## 5 · Phone 390 × 844 (board 08 frames 3–4 vs `T4k-live-order-top-390x844.png`, `T4k-live-order-390x844.png`, `T4k-live-summary-sheet-390x844.png`, `T4k-live-modal-*-390x844.png`)

| # | Board 08 says | App shows | Gap | Sev |
|---|---|---|---|---|
| 5.1 | **Summary sheet** (frame 4): the full summary (products, discount, shipping, apoyo, charge row, notice, «Por qué», total, «Cobrar pedido · $791.28») in a sheet with a grab handle | **The sheet's body collapses to 16 px**: only the header «Resumen del pedido / Carmen … / Pedido / ⌄» and the footer (total + button) show. Every row, including the charge row (the only way to adjust), is squeezed into a 16 px scroller (`scrollHeight 561, clientHeight 16`). The same defect is already in `T4g-order-summary-390x844.png` (T4g live-check reported it as consistent) | **G (bug)** | **H** |
| 5.2 | Bottom bar: «Total $791.28 ⌄» \| «Cobrar pedido», equal columns, 48 px | «Total $1,009.47 ⌃» \| «Cobrar pedido» 48 px, equal columns ✓ (chevron points up) | no | — |
| 5.3 | Header: «← Venta» (small button) beside «Pedido / Bruno Hernández · 2 productos» on one row | «← Volver a venta» on its own row, then «Pedido», then «Carmen … · 3 productos · 3 unidades» (3 rows, ~110 px) | G | L |
| 5.4 | Method cards 56 px: «1–5 días · desde $147.18», «Hoy · zona Roma Norte», «Sucursal Centro · sin costo» | 71–91 px cards with 1–2 lines of policy text (same as 4.2) | G | M |
| 5.5 | Address row with a pencil icon button | «Dirección» heading + «Cambiar» button + an info banner. The address wraps to 4 lines | G | L |
| 5.6 | Rate list: name, «Skydropx · 2 días» small line, one price, ✓ | Rows with radio, «Recomendada» badge, «Skydropx · 2 días · Disponible», **two prices** «$142.47 $142.47» (90–110 px per row) | G | M |
| 5.7 | Adjust modal at 390 is full screen (pin 7) | Full screen ✓, but 5 stacked cards plus the preview fill the screen. Reason chips are cut at the fold and the textarea sits below; the footer buttons stay pinned ✓ | G (same as 3.1–3.2) | M |

## Five most visible differences

1. **390: the summary sheet is broken** (5.1). Its body is 16 px tall, so the summary rows and the charge-row control are effectively invisible on phones. This is a defect, not a style choice, and it was already in T4g.
2. **The adjust modal is one long column that scrolls at 1366** (3.1, 3.2, 3.4). The board has a compact 2-column grid whose cards show the result («50 % del envío → cobra $73.59»). The app stacks 5 generic 71 px cards, and the reason is pushed below the fold.
3. **The summary structure differs** (1.3–1.6, 1.10–1.12). The app has «Envío · X» plus «Costo del envío», «Apoyo · Sin apoyo», «Por qué este apoyo» *before* the charge row, an insurance block, and the note in the body, so it scrolls at 1366. The board has «Envío» (with service and days), «Apoyo de envío $0.00 · Política…», the charge row, the notice, «Por qué este cobro», and the note in the footer, and it fits.
4. **The rate table still has 6 columns with duplicated prices** (4.5, 5.6): «$142.47 $142.47» plus radios. The board has Servicio \| Entrega \| Precio and a ✓. The method cards are also stacked with policy text instead of 3 in a row with carrier/zone/time data (4.2).
5. **The adjusted state and the notice copy** (2.1, 2.3, 1.9). There is no «Patricia Gómez · 13:58» on the charge row, the «Por qué» explanation vanishes after an adjustment, and the free-shipping notice is blue «Te faltan $X para envío gratis» instead of gold «Te faltan $X en productos para envío gratis (desde $1,500.00)».

## How much of board 07 is implemented

The **behaviour** is mostly done. The charge row is the control (pencil, tooltip, opens a modal). The modal has the 5 choices, a live before → after, a required reason with chips, and «Guardar ajuste» disabled for no card, an unchanged amount or a no-op preset, with «Este ajuste no cambia el cobro.». «Volver al predeterminado» is enabled only with an adjustment and clears it. After saving, «Cobro ajustado por gerente» appears, the apoyo row shows «Ajuste de gerente · reason», the notice hides at $0.00, the totals match the preview, and Esc returns focus. The notice wraps. The 390 bottom bar matches. Roughly **80 % of the behaviour** is there.

The **visual redesign** (the canvas the owner remembers) is roughly **35–40 % done**: the bordered charge row with the pen, cards-as-choices, and the preview box exist. The modal's layout, copy and density, the summary's structure and order, the notice colour and copy, the adjusted-state attribution, the footer note, fitting 1366 without scrolling, the 3-column rate table and the horizontal method cards are not built. The 390 summary sheet is broken. The owner's impression («no se hizo el rediseño») matches what is visible.
