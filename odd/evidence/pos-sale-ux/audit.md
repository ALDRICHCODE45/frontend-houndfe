# T1 — Hands-on audit: POS sale + «Pasar a pedido» (2026-12-03)

Method: Playwright (headless Chromium 1.63) against the production build http://127.0.0.1:4174 (API :3000), dev audit account, tenant Sucursal Centro, locale es-MX. Viewports 1366×768, 1920×1080, 3440×1440, 390×844 (mobile also with `isMobile/hasTouch`). Scripts: `odd/evidence/pos-sale-ux/scripts/` (`lib.mjs` + `01…17`, `99-cleanup.mjs`); screenshots: `odd/evidence/pos-sale-ux/shots/`. Every number below was measured with `getBoundingClientRect`/computed styles unless marked **(inferencia)**. Nothing was charged; no guide was bought; «Cobrar pedido» was never pressed. One shipping-charge adjustment was saved and then restored (see S9).

Test cart: 10 lines / 12 units (PUBLICO), then customer «Carmen Prueba Ubicación» (pet Bruno, the customer the owner meant) with address «Av. Álvaro Obregón #120» (con ubicación). Quotable order cart: 2 lines (the only catalog items found with dimensions: «Arena Sanitaria Aglomerante 10 kg», «Alimento para Cachorro Raza Mediana 3 kg»).

## Top 10 (priority order)

| # | Sev. | Spec | Finding (one line) | Evidence |
|---|---|---|---|---|
| 1 | alto | S2/S1 | At **1366×768 the cart lines area is 0 px high**: with 10 lines no line, stepper, trash or ⋮ is visible or reachable; only header (186 px) and totals (340 px) fit. | `shots/A-cart-full-1366x768.png`, `S8-price-dialog-fail-1366x768.png` |
| 2 | alto | Otros | **Closing a sale tab discards it instantly, no confirmation**, even with 10 lines + customer + order setup. Tab names are positional: after a reload «Venta 1 (10)» became «Venta 2 (10)» and the 2-line sale became «Venta 1» — I emptied the wrong sale because of it. | `99-cleanup` output, `A-cart-empty-after-vaciar-1920x1080.png` |
| 3 | alto | S10/B | **«Pasar a pedido» is unusable at 390×844**: the Resumen card covers the workspace; Entrega/Dirección/tarifas sit in a 372 px inner scroller behind it, page height = 844 (no page scroll), «Paquetería» cannot be tapped (30 s timeout). Same after resizing from desktop, with overlapping text. | `B-mobile-order-top-390x844.png`, `B-mobile-order-scrolled-390x844.png`, `B-order-mobile-full-390x844.png` |
| 4 | alto | S6 | **The automatic discount never says why**: «Descuentos −$202.45» is a plain `<span>` (no button, no tooltip, cursor auto); no line badge, no order-promotion row, no toast on assigning the customer. In the order summary the discount disappears entirely: lines add to $678.00, «Productos $644.10», no discount row. | `S6-customer-assigned-footer-1920x1080.png`, `B-rate-selected-1920x1080.png` |
| 5 | alto | S6 | **Removing the customer keeps the 5 % «clientes registrados» discount** (−$202.45 still there after 1 s, 5 s and a page reload); it only goes away when something recalculates the cart (price-list change). Probably backend (inferencia). | `S6-after-remove-customer-reload-1920x1080.png` |
| 6 | alto | Otros/S8 | **Switching «Lista» to Mayoreo sets lines with no Mayoreo price to $0.00 c/u** silently (Peces Tropicales $89 → $0.00) and Cobrar stays enabled. The price dialog offers «Empleados $0.00 / Veterinarias $0.00 / Mayoreo $0.00» as normal choices. | `A-lista-mayoreo-1920x1080.png`, `S8-price-dialog-1920x1080.png` |
| 7 | alto | S6 | **Phantom «Descuentos −$1.00»** on every cart without customer (10-line and 2-line carts). Draft payload: `discountCents: 100`, every line `priceSource: price_list`, no promotion fields, no `appliedOrderPromotion` → not explainable even from the API. Source unknown (ask backend). | `S6-descuentos-no-customer-1920x1080.png`, script `05b` |
| 8 | medio | S7 | **Ctrl K does not focus the product search**: in all four viewports it opens the global «Buscar páginas, acciones…» palette (also from inside the product input). Two different «CTRL K» hints compete (sidebar and catalog). The palette's accessible name/description are raw keys «dashboardSearch.title / dashboardSearch.description». Esc returns focus to `<body>`. | `A-ctrlk-1366x768.png` (and 1920/3440/390) |
| 9 | medio | S9 | After saving «Envío gratis» the summary contradicts itself: «Apoyo: Sin apoyo», «Cobro al cliente $147.18», «Cobro ajustado por gerente · Envío gratis $0.00» and still «Te faltan $855.90 para envío gratis». «Aplicar ajuste» is enabled before any change; Esc does not close the inline panel; at 1366 the panel lives in a ~258 px scroller; trigger is a 12 px text button 119×28. | `S9-adjust-applied-1366x768.png`, `S9-adjust-panel-1366x768.png` |
| 10 | medio | C | Keyboard: focus is **not returned** after closing Ver detalles / Agregar descuento / Cambiar precio / Cobrar (lands on `<body>`); ~3 Tab stops per product card (≈309 before the cart); sale tabs are not focusable (only their ×); unnamed controls (trash, qty input, close tab, Lista combobox); close-tab 18×18 (< 24 px, fails 2.5.8); no `role=status` for totals; no `<main>`. | script `16-a11y` output, `C-focus-after-45-tabs-1920x1080.png` |

## S1 — Layout / space

- **alto · 3440×1440 · empty gutters.** Content is capped near 1,880 px and centered: ~650 px empty on each side of the work area (sidebar 256 px), catalog still 3 columns, cart still 420 px. The only gain on ultrawide is cart body height (664 px). `A-cart-full-3440x1440.png`. Fix: let the work area fill the width; spend extra width on catalog columns or a third pane (customer/line detail), never on gutters (research §1).
- **alto · 1366×768 · chrome eats the screen.** Page title «Nueva venta» + tabs strip take 0–192 px; catalog card header (title, count, search, chips) 208–388 px; cart = heading 80 + header 106 + footer 340 px → lines 0 px (see S2). `A-empty-1366x768.png`. Fix: drop the page title/subtitle copy at POS, one-row cart header, full-height cart with totals+Cobrar pinned (research §1).
- **medio · 1920×1080.** Catalog 3 columns of 368 px cards with ~260 px tall images; cart 420 px. Catalog cards show ~1.5 rows above the fold. `A-cart-full-1920x1080.png`. Fix: denser catalog tiles (smaller image, 4–5 columns) (inferencia).

## S2 — Cart density (lines per viewport)

Measured with 10 lines. Row height 147 px without customer; **193 px** once the customer has pets (adds the «Sin mascota» 160×44 combobox row).

| Viewport | Cart body | Lines fully visible (no customer) | With customer/pets |
|---|---|---|---|
| 1366×768 | **0 px** | **0** | 0 |
| 1920×1080 | 304 px (28 % of height) | 2 | **1** |
| 3440×1440 | 664 px (46 %) | 4 | ~3 (inferencia: 664/193) |
| 390×844 sheet | 103 px of a 760 px sheet | 0 (row 171 px) | 0 |

- Row anatomy: 48 px thumbnail, name (1 line, ellipsis: «Alimento Gato Senior 7 kg (demo reposici…»), «$ c/u», then a separate row for pet, a separate row for stepper (120×44) + trash + line total. `A-cart-row-detail-1366x768.png`, `S2-row-with-pet-1920x1080.png`.
- Fix: two-line row (name + line total; «unit × qty · badges»), pet/notes/price in a row expansion or drawer, target ~8–10 lines at 768 px (research §2).

## S3 — Catalog filters (desktop)

- **medio · all desktop.** One row of 8 category chips (44 px high, 89–180 px wide); overflow at 1366 (row 316→592 px wide, last chips hidden) and even at 1920 (scrollWidth 1175 > 1114). Chips are `<button>` without `aria-pressed`, no group label → selection is color only (blue fill). `A-empty-1366x768.png`, `A-empty-1920x1080.png`. Fix: category dropdown or wrapped light toggle chips with `aria-pressed` (research §3; DS «HfToggleChips»).
- **bajo.** Search works for name («collar» 5), SKU («DEVSEED-ACU-001» 1), digits («7501» 3), multi-word («perro mediano» 4); no-match text «No hay productos habilitados para POS con ese término» but the header keeps saying «103 productos». `A-search-*-1366x768.png`. Fix: count reflects the filter; EmptyState kind `no-match`.

## S4 — Mobile category chips

- **alto · 390×844.** Row is `overflow-x:auto` with the scrollbar hidden (`scrollbar-width:none`), no edge fade/mask, no snap; scrollWidth 1175 vs 316 visible; third chip is cut at the card padding («Acc…»). Programmatic wheel-X scroll moves it (300 px), so it is technically scrollable, but nothing tells the user. Touch swipe could not be verified headless (CDP synthetic swipe also failed on a control element — inconclusive). `A-empty-390x844.png`, `S4-chips-after-swipe-390x844.png`. Fix: visible clipped last chip + edge fade + «Filtros» chip opening a bottom sheet with all categories (research §3).

## S5 — Cart header actions

- **medio · all.** Header = «Tu venta [10] · 10 unidades · Revisa los productos antes de cobrar» + ⋯ (80 px) and a grey band with «Pasar a cotización» 148×44, «Pasar a pedido» 126×44, «Lista: PUBLICO» combobox 150×44 (106 px). 186 px total before the first line. `S5-cart-header-1920x1080.png`.
- **medio.** ⋯ «Opciones de venta» contains a single item («Aplicar descuento global»), while Vaciar is in the totals and the two conversions are big buttons. `S5-sale-menu-1920x1080.png`.
- **medio.** «Pasar a cotización» / «Pasar a pedido» stay enabled with an empty cart (Vaciar is disabled). Without a customer «Pasar a pedido» renders grey like a disabled control (inferencia from screenshot; `disabled=false`). `A-cart-empty-after-vaciar-1920x1080.png`, `recon-1366x768.png`.
- **bajo.** «Lista:» is not associated to its combobox (no `aria-label`/`labelledby`); chevron button named «Show popup» (English). Changing the list asks «Esto va a recalcular los precios de todos los ítems» (good). 
- Mobile sheet repeats the header: «Carrito · 10 artículos · $4,666.00» + «Tu venta 10 · 12 unidades». `A-mobile-cart-sheet-390x844.png`.
- Fix: header = title + count + ⋯ (Cotización, Vaciar, Descuento global); «Venta | Pedido» segmented only if order changes the flow; list selector in the customer/context row (research §4).

## S6 — Unexplained discount

- **alto · Descuentos has no explanation** (see Top 4). Draft has `appliedOrderPromotion`-shaped data per L4, but the UI's `order-promotion-row` never rendered (count 0) and no `sale-item-promo-badge` appeared on any line. `S6-customer-assigned-1920x1080.png`.
- **alto · stale discount after «Quitar» cliente** (Top 5). «Quitar» acts immediately (no confirmation, no undo seen).
- **alto · phantom −$1.00** (Top 7).
- **medio · order summary hides the discount** (Top 4): «Artículos» lists gross line prices; «Productos» is net; no «Descuentos» row in the order Resumen.
- **bajo · customer picker.** Searching «Bruno» finds the owner «Carmen Prueba Ubicación» via the pet line (good). Selecting assigns immediately and then shows an address step with no explicit «Asignar»; the cart already shows the customer and discount behind the panel. Customer name/address truncated in the cart footer («Carmen Prueba Ubica…», «…#12»). `S6-after-pick-1920x1080.png`.
- Fix: «Descuentos» row expands to a per-promotion breakdown (title, scope «clientes registrados», amount, remove if allowed); line badge with source name + struck price; toast «Se aplicó Regalo de bienvenida (5 %)» when a customer triggers it; same breakdown in the order Resumen (research §5).

## S7 — Ctrl K

- **Verdict: does not work as advertised.** In headless Chromium (all viewports) Ctrl K opens the global page palette (Nuxt `UDashboardSearch`, `meta_k`) — the product input never keeps focus. The page code also registers a Ctrl/⌘K handler that focuses the product search (`SalesView.vue` `handleSearchShortcut`), so both fire and the palette wins. Real desktop Chrome lets pages intercept Ctrl K, so the same result is expected (inferencia; not run headed). `A-ctrlk-*.png`.
- Palette dialog accessible name «dashboardSearch.title» (untranslated key). Esc → focus on `<body>`.
- Fix: per owner rule, remove the catalog «CTRL K» hint and handler (keep the sidebar palette), or move product search to a working, hinted key such as «/» or F2 (research §7).

## S8 — «Cambiar precio» dialog

- **medio · DS violation.** 4 `role=radio` items with 16×16 marks in a list («Empleados - $0.00 … PUBLICO - $89.00 · Precio actual»), inside three nested bordered cards («Contexto del precio», «Selecciona el origen del precio» with Desde lista/Personalizado, the list). 576×535 px at 1920; 358×551 px at 390. `S8-price-dialog-1920x1080.png`, `S8-price-dialog-390x844.png`.
- **alto · zero prices offered as normal choices** (Top 6); no difference shown («$89.00 → $0.00, −100 %»), no reason, no manager step.
- **medio.** Esc closes, focus goes to `<body>` (not back to ⋮).
- Fix: segmented «Lista | Manual»; full-row selectable list «Nombre … $precio» + «actual» tag on `--hf-border`, no radios; $0.00 rows flagged/disabled («sin precio en esta lista»); manual = big currency input with live difference + reason (research §6, DS «Selección sin checkboxes»).

## S9 — Shipping charge adjust

- **medio · placement/shape.** «Ajustar cobro» is a 12 px ghost text button (119×28) under the upsell chip in the Resumen; disabled-looking link before a rate exists. `S9-adjust-button-context-1920x1080.png`, `B-method-Paquetera-1920x1080.png`.
- **medio · inline, not modal.** It expands inside the Resumen scroller: 5 preset tiles («Envío gratis», «% de apoyo», «Monto de apoyo», «Volver al predeterminado» (disabled until an adjust exists), «Monto a cobrar»), preview «Apoyo $0.00 → $147.18 · Cobro al cliente $147.18 → $0.00», «Motivo (obligatorio)», Cancelar / Aplicar ajuste. At 1366 only ~258 px of the Resumen is visible, so preview and buttons are below the fold. `S9-adjust-panel-1366x768.png`, `S9-adjust-preset-envio-gratis-1366x768.png`.
- **medio · Guardar not gated.** «Aplicar ajuste» `disabled=false` before choosing anything and after choosing «Volver al predeterminado» on an un-adjusted order. Esc does not close the panel (focus stays on «Envío gratis»).
- **medio · contradictory result** (Top 9). «Cobro ajustado por gerente · Envío gratis» label does appear. Restore with «Volver al predeterminado» worked (total back to $791.28). `S9-adjust-applied-1366x768.png`, `S9-adjust-restored-1366x768.png`.
- **bajo · upsell chip.** «Te faltan $855.90 para envío gratis» fit at 1920 and 1366 (Resumen 388–420 px); not cut in this run. Not verifiable at 390 because the order view is broken (Top 3).
- Fix: shipping row = rate + price + one icon button opening a modal (presets, amount, reason, preview); Guardar disabled when `unchanged`; keep the «Cobro ajustado por gerente» badge; hide the free-shipping chip once the charge is $0; wrap chip text (research §8).

## S10 / B — «Pasar a pedido»

- **alto · mobile broken** (Top 3).
- **medio · delivery method choice cards** use a round check mark on a full card (DS radio card ✔). Method is not remembered: re-entering the order asks «Elige cómo se entrega el pedido» again. `B-order-initial-1920x1080.png`.
- **medio · cannot quote most of the catalog.** With the 10-line cart, Paquetería and Reparto propio both fail «Faltan medidas o peso en productos» listing 9 products; in a 20-product probe 18 lacked dimensions, including services («Baño y Corte Higiénico», «Consulta Veterinaria General»). The fix lives in Productos; «Reintentar» cannot help. While the error shows, the Resumen says «Calculando el cargo del reparto…» forever. `B-method-Reparto-1920x1080.png`. Fix: exclude services from the package; one actionable message with a link per product (inferencia).
- **bajo · counts disagree.** Header «Carmen Prueba Ubicación · 12 artículos» vs Resumen «Artículos 10» (lines vs units both called artículos).
- **Rate table (12 options, 2 providers), `role=radiogroup`, rows are `button role=radio`.**

| Viewport | Table width | Layout | «Paga el cliente» |
|---|---|---|---|
| 1920×1080 | 1,114 px | 6 columns (servicio, proveedor, entrega, recolección, costo, paga) | visible at x 1313–1410 |
| 1366×768 | 592 px | collapses to 2-line rows (service / provider · días · recolección) + Costo + Paga, 56 px rows | header hidden, two equal amounts side by side |
| 3440×1440 | 1,398 px | 6 columns, wide gaps | visible |
| 390×844 | 316 px | 94 px rows | not reachable (order view broken) |

  No horizontal scroll at any size (good). With no support, «Costo» and «Paga el cliente» repeat the same number in every row ($147.18 $147.18). `B-paqueteria-1366x768.png`, `B-rate-table-1920x1080.png`. Fix: show one amount when equal; show support as a delta only when it applies (inferencia).
- **bajo · «Por qué este apoyo»** expands inline: «$120 por pieza de más de $500 — No aplica…», «Envío gratis desde $1,500 — No aplica: te faltan $855.90», «Política v3 · se da la más alta, no se suman». Clear. `S9-adjust-open-1920x1080.png`.
- «Cambiar paquete» did not open a dialog or any panel I could detect in two attempts (no visible change) — unverified, may need a real interaction I missed. `B-cambiar-paquete-1366x768.png`.
- «Volver a venta» returns with customer, address and totals intact. `B-back-to-sale-1920x1080.png`.

## C — Accessibility

- **Language:** `<html lang="es-MX">` ✔. One `<h1>` «Nueva venta». **No `<main>` landmark** (2 `<nav>`).
- **Live regions:** none on the page (`aria-live`/`role=status` count 0); total amount not announced on change. Fix: one persistent `role="status"` for the totals (research §9).
- **Keyboard order (1920):** close-tab ×, close-tab ×, «Nueva venta» (+), product search, 8 chips, then 3 stops per product (image «Ver detalle de…», name button, Agregar) → the cart is ~300+ Tab stops away. Sale tab labels are not focusable, so switching sales by keyboard is impossible. Focus ring present on all 45 stops checked (`ring=yes`). ⋮ opens with Enter and arrows work.
- **Focus return:** after Esc on Ver detalles, Agregar descuento, Cambiar precio, Cobrar venta → `<body>`. Menu ⋮ Esc returns to the trigger ✔.
- **Accessible names missing:** trash (`sale-item-remove`, 24×44) on every line, qty input (120×44), close-tab × (18×18), Lista combobox; «Show popup» in English. Mobile cart button: `aria-label="Abrir carrito de venta"` hides the visible «Ver carrito» and the total (WCAG 2.5.3).
- **Target sizes (1920 and 1366 identical):** stepper −/+ 24×44, trash 24×44, line ⋮ **24×24**, close tab **18×18 (fails 2.5.8)**, new tab + 28×28, Lista chevron 30×44, sidebar collapse 28×28; chips 44 high ✔, sale ⋯ 44×44 ✔. On 390 the ⋮ becomes 44×44 and stepper 28×44. DS asks 44 px for row actions.
- **Contrast (computed, alpha-blended):** muted text 5.97:1 (12–14 px), «Solo N disponibles» 6.51:1, «Descuentos» 6.59:1, kbd 5.97:1, disabled «Cobrar pedido» 5.52:1 — all ≥ 4.5:1 ✔. Size issues: chip counts 10 px, badge «Pedido» 10 px, kbd 11 px (DS badge minimum 12 px). Order-screen chips «Recomendada»/«Skydropx» not measured (selector timing).

## Otros

- **alto · tab close without confirm + positional names** (Top 2). After closing the last tab a new empty «Venta 1» is created automatically.
- **medio · qty over stock leaves a stale input.** Typing 999 (stock 30): toast «Error · Stock insuficiente. Disponible: 30», but the input keeps «999» while the line total stays $89.00; the toast covers Cobrar. `A-qty-999-1920x1080.png`. Fix: revert the input to the last valid qty and say it inline under the stepper.
- **medio · out-of-stock product** («Solo 0 disponibles») keeps an active «Agregar»; tapping it gives a generic «Error · Stock insuficiente. Disponible: 0» toast. Fix: disabled/secondary «Sin stock» state on the card, or backorder flow if supported.
- **medio · Cobrar (F8) dialog**: duplicated payment methods («Efectivo» + «Efectivo en mostrador», «Tarjeta crédito/débito» + «Tarjeta de débito y crédito», «Transferencia» + «Transferencia SPEI»); notice title and body are the same sentence («Asigna un cliente para registrar una venta con deuda» ×2); Esc closes, focus → `<body>`. `A-f8-charge-dialog-1920x1080.png`.
- **bajo · F8 hint on mobile** (Cobrar button shows «F8» at 390). `A-mobile-cart-sheet-390x844.png`.
- **bajo · trash removes immediately** (no confirm; no undo seen) — acceptable for a POS if an undo toast exists (inferencia: none observed).
- **bajo · Vaciar** confirms «Quitar todos los productos» with a danger button ✔. «Pasar a cotización» modal is clear and cancellable ✔. `A-vaciar-confirm-1920x1080.png`, `S5-pasar-a-cotizacion-1920x1080.png`.
- **bajo · mobile ⋯ of the hidden desktop cart** opened a floating «Aplicar descuento global» menu at the top-left of the 390 screen when targeted by `:visible` (the desktop cart controls stay in the DOM) — inferencia, low impact. `S8-price-dialog-fail-390x844.png`.
- **bajo · Ver detalles** «Ir al producto» leaves the sale (navigation) without warning (not clicked; inferencia from label).

## Screenshots

All under `odd/evidence/pos-sale-ux/shots/` (89 PNG): `A-*` sale screen, `S2…S9-*` per spec, `B-*` order flow, `C-*` keyboard, `Z-after-cleanup-1920x1080.png`. Files named `*-fail-*` are kept as evidence: the 1366 one shows the cart without lines, the 390 one the stray menu.

## State left on dev

- All audit sale tabs closed; drafts list now holds one **empty** auto-created draft (`e8f37871…`), created by the app when the last tab closed (same behavior as on first login).
- No quotation created (modal cancelled). No charge. No guide. The shipping adjustment «Envío gratis» was saved once on the 2-line draft and restored with «Volver al predeterminado»; that draft was then closed.
- Storage state with the session token is in `/tmp/houndfe-ux-audit-state.json` (outside the repo); credentials were never written.
