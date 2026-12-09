# Branch transfers (handoff 71): browser audit of UX/UI and behavior

- **Date:** 2026-12-09.
- **Branch:** `feat/transfers` at `1c849663`, which includes `feat/po-receiving`.
- **Setup:** preview at `http://127.0.0.1:4175`, backed by dev at `http://localhost:3003`.
- **Browser:** headless Chromium from the worktree's Playwright. The driver is in `odd/audit/ux-transfers/scripts/` (`server.mjs`, `do.mjs`, `quad.js`, `branch.js`, `api.js`).
- **Viewports:** 1440×900 and 390×844, each in light and dark.
- **User:** manager@houndfe.com, a manager in Sucursal Centro and Sucursal Norte.
- **Screenshots:** `odd/audit/ux-transfers/shots/`. A file name with `MOCK` means the shot used an in-browser response override and nothing was written to the backend. These overrides were needed only where the dev data could not produce the state (see the Notes).
- **Visual spec:** the artboards `design/branch-transfers/01-bandeja-y-checklist.html` and `04-movil-y-estados.html`, captured as `shots/art01-1…5.png` and `shots/art04.png`.

## Summary

**Functionally, every flow works.** Each command sends the contract body, the stock moves correctly, and the list and counts refresh. The leave guard behaves correctly. No checkbox appears anywhere.

**The UX and visual polish do not yet match artboards 01 and 04 or system.md.** Found:

| Severity | Count |
|---|---|
| Bloqueante | 0 |
| Alto | 7 |
| Medio | 16 |
| Bajo | 13 |

## Flows

| # | Flow | Functional | UX/UI | Evidence |
|---|---|---|---|---|
| 1 | Transfers list in both branches | **PASS** | **FAIL** (A1, A2, M15) | `01-list-centro-*`, `01b-toolbar-zoom`, `01c-status-menu`, `01d-filter-enviado`, `01e-atorados-on`, `02-norte-enviados-empty-*`, `25-centro-list-sent-*`, `36-MOCK-stale-*` |
| 2 | New transfer Centro → Norte, then send | **PASS** | **FAIL** (A4, M1–M5, M7, M8) | `03-new-*`, `04-search-*`, `05-draft-*`, `06-send-confirm`, `06-send-409`, `07-qty-0`, `07-qty-decimal`, `08-draft-saved-2`, `09-leave-guard`, `10-sent-detail`, `11-list-after-send` |
| 3 | Receive in Norte | **PASS** | **FAIL** (A3, M6, M9, M12) | `12-norte-incoming-detail`, `13-MOCK-match-link-barcode`, `13-MOCK-match-diffs`, `14-receive-zero-line`, `14-receive-surplus-nonote`, `15-receive-pick-search`, `16-receive-ready`, `17-received-*`, `18-norte-t2-detail-*`, `26-norte-t4-receive-*` |
| 4 | Resolve the shortage in Centro with «Dar de baja» | **PASS** | PASS with Medio issues (M10) | `19-centro-resolve-detail`, `20-resolve-writeoff-ready`, `21-closed-detail-centro` |
| 5 | Delete a draft; recover a sent transfer with «Cancelar envío» | **PASS** | PASS with Medio issues (M1, M11, M16) | `22-draft-menu`, `23-delete-confirm`, `24-centro-t4-sent-*`, `27-cancel-sent-confirm-m`, `28-cancelled-detail-m` |
| 6 | Transfer settings in dark mode | **PASS** | **FAIL** (A5, M14) | `29-settings-dark-d*`, `30-settings-invalid-dark`, `31-settings-folio-in-use`, `31b-*`, `32-settings-dark-m*`, `33-after-descartar` |
| 7 | Kardex rows and «Ver traspaso» | **PASS** | PASS with Medio issues (M13) | `34-kardex-centro-hojuelas`, `35-kardex-norte-hojuelas-d/m` |

### Flow 1: transfers list

**Tab counts** match `counts` in both branches:

| Moment | Centro | Norte |
|---|---|---|
| At the end of the audit | Enviados 3 · Por recibir 0 · Todos 3 | Enviados 0 · Por recibir 3 · Todos 3 |

**Status filter** sends `status=SENT`. It shows an empty «Ningún traspaso con estos filtros» with «Limpiar filtros».

**«Atorados» chip:**
- It sends `stale=true` and sets `aria-pressed`.
- The strip appears whenever `staleCount > 0` (MOCK). Its copy uses the plural correctly: «1 traspaso lleva más de 3 días…».
- On desktop the stale row is not tinted, and its «Qué sigue» text is truncated (A2).
- The mobile card is tinted correctly.

**Empty state** («Esta sucursal no ha enviado traspasos») is correct in both themes.

**T1** shows as Recibido · Cerrado in both branches.

### Flow 2: new transfer from Centro to Norte

**Product search** worked by name. Enter adds the product and keeps focus; a click adds it but loses focus (M7).

**«Disponible en Sucursal Centro»** appears after saving:
- `POST /inventory/transfers` returned `201`. Folio **T2**.
- «Acondicionador de Agua 250 ml» showed `0` and «No alcanza».

**Send with insufficient stock:**
- The confirmation warned about it, but only inside the prose (M2).
- `POST …/send {"expectedVersion":1}` returned `409 TRANSFER_INSUFFICIENT_STOCK`.
- The line was marked «Disponible: 0».

**Quantity validation:**

| Input | Message |
|---|---|
| `0` | «Escribe una cantidad mayor que cero.» |
| `abc` | «Escribe una cantidad mayor que cero.» |
| `1.5` | «Por ahora solo se envían cantidades enteras.» |
| `99` | «Envías 99 y hay 9 disponibles: no alcanzará al enviar.» |

**Final draft:** «Alimento en hojuelas Tetra TetraMin 200 g» ×1 and «Croqueta Diamond Naturals Cordero y Arroz 13.6 kg» ×1, with a note.

**Leave guard while editing:** closing a dirty draft asked «¿Salir sin guardar?».

**Sending a dirty draft:** «Seguir editando» and then Enviar sent, in order:
- `PUT …/draft {…, "notes":"Auditoría UX: prueba de 2 piezas!", "expectedVersion":2}` → `200`.
- `POST …/send {"expectedVersion":3}` → `200`.

Both bodies are correct, and the version chain is right.

**After sending:** the detail shows «Traspaso T2 enviado. El stock ya salió de Sucursal Centro.» The list refreshes to «Enviado · Por recibir en Sucursal Norte».

### Flow 3: receive in Norte

**Matching column:**
- The two lines of T2 had no usable match in Norte, so both showed «No existe en Sucursal Norte» (see the Notes).
- «Vinculado en T2» was verified **live** on T4: the hojuelas link was saved by the T2 copy (`26-norte-t4-receive-*`).
- «Vinculado en T1» and «Mismo código de barras» were verified only with a MOCK preview (`13-MOCK-match-link-barcode`).

**Line received as 0:**
- Diamond, «Llega ahora» `0`, shows «No llegó: queda como faltante». No destination is asked for.
- The body omits `destination` for that line.

**Surplus line:**
- Hojuelas, «Llega ahora» `2`, shows «Sobra 1 · falta nota».
- «Recibir» stays disabled, and the footer checklist links «Escribe la nota del sobrante de …».
- After the note and «Crear copia», it sent `POST …/receive {"expectedVersion":4,"lines":[{"lineId":"e2006735…","receivedQuantity":2,"surplusNote":"Auditoría UX: venía una pieza extra","destination":{"mode":"COPY"}},{"lineId":"7127d811…","receivedQuantity":0}]}` → `200`.

**Result:**
- Status `RECEIVED_WITH_DIFFERENCES`.
- The Diamond line carries the warning `NOT_RECEIVED`.
- The copy `23a69a9c` was created in Norte with stock 2.
- No product was created for the line received as 0.
- After receiving, no beforeunload prompt appeared.

### Flow 4: resolve the shortage in Centro

- The list shows «Falta resolver 1 pieza».
- I picked «Dar de baja» with a reason, which sent `POST …/resolve-shortage {"expectedVersion":5,"lineId":"7127d811…","action":"WRITE_OFF","reason":"Auditoría UX: se dañó en el camino"}` → `200`.
- The closed detail shows:
  - the status «Recibido»;
  - all four steps done;
  - «Faltante resuelto. El traspaso T2 quedó cerrado.»;
  - «Faltó 1 · dado de baja» with the reason and who resolved it;
  - the «Se guardó en Sucursal Norte» column with «Alimento en hojuelas…» (truncated, with a `title`) and «No llegó».

### Flow 5: delete a draft and recover a sent transfer

**Delete a draft (T3):**
- The menu offered «Cancelar borrador…» and «Eliminar borrador…» (in `--hf-danger`), both 44px.
- `DELETE …/c013bd56… {"expectedVersion":1}` → `204`. The list refreshed.

**Recover a sent transfer (T4):**
- T4 had hojuelas ×1. Sending it took Centro's hojuelas stock from 8 to 7.
- «Cancelar envío…» asks for a reason, and the confirm button stays disabled until there is one.
- `POST …/cancel {"expectedVersion":2,"reason":"Auditoría UX: prueba de recuperación"}` → `200`.
- **The stock came back from 7 to 8.**
- The detail shows «Envío cancelado. El stock regresó a Sucursal Centro.»
- Norte sees T4 as `CANCELLED`, as the contract says.

### Flow 6: transfer settings in dark mode

**Client validation** catches a prefix that ends in a number and days outside 1 to 365.

**Next number already used:** saving `nextFolioNumber: 2` returned `409 FOLIO_NUMBER_IN_USE`. The message is clear, but it renders out of view (A5).

**Nothing was saved.** At the end the server still had `{"folioPrefix":"T","nextFolioNumber":5,"staleDays":3,"copyPolicy":"ASK","copyPrices":true,"costPolicy":"LAST_COST","version":1}`.

### Flow 7: kardex

| Branch | Product | Rows |
|---|---|---|
| Centro | hojuelas | «Reversa de traspaso» T4 +1; «Salida por traspaso» T4 −1 and T2 −1; «Devolución de faltante» T1 +1; «Salida por traspaso» T1 −1 |
| Norte | the copy | «Entrada por traspaso» T2 +2 |

«Ver traspaso» opens `/inventory/transfers?traspaso=<id>` on the right transfer. The notification «Traspaso recibido con diferencias» also opens T2.

## Findings

### Alto

**A1. The toolbar overlaps at 1440px.**
- **Problem:** «Estado · Todos» spans x 754 to 962 and «Columnas» starts at 938.6, so 23px of the select, including its chevron, sits under «Columnas». It gets worse when the chip is pressed and grows a check icon. In «Recepciones», which has no chip, the same select ends at 929 and does not overlap.
- **Evidence:** `01b-toolbar-zoom`, `01c-status-menu`, `01e-atorados-on`.
- **Fix:** move «Configuración» to the page header as in artboard 01, and make the toolbar search shrink first, as system.md says (search shrinks to `min-w-48`; filters and actions keep their width).

**A2. The stale signal is cut on desktop, and stale rows are not tinted.**
- **Problem:** «Qué sigue» has no `size`, so it takes the 128px default while «Folio» absorbs all the free width (398px). «Lleva 6 días sin recibirse» renders as «Lleva 6 días sin», and «Envío cancelado · el stock regresó» is cut too, with no `title`. `.is-stale` exists only on mobile cards (`TransferList.vue:64`), so desktop stale rows have no warning-soft tint, unlike artboard 01.
- **Evidence:** `36-MOCK-stale-light-d`, `29-settings-dark-d` (background list).
- **Fix:** give `next` about 240px and cap «Folio»; add a stale `row-class` on `--hf-warning-soft`; add a `title` to `.tr-next`.

**A3. The «Traspaso T2 recibido» summary is broken.**
- **Problem:** the item titles are centered and offset from their left-aligned descriptions. The icon column (check, alert, copy) is missing, and the card spans 1100px. The «Se creó Alimento en hojuelas… con precios de Sucursal Centro» item from artboard 04 #6 is missing, even though a copy was created.
- **Evidence:** `17-received-summary-d` vs `art04.png` #6.
- **Fix:** an icon-plus-text grid with `items-start` and left-aligned text, a max width of about 32rem, and an item for each COPY destination.

**A4. A stale shortage message stays after its line is removed.**
- **Problem:** after the 409, I removed the Acondicionador line. The banner «No alcanza el stock disponible…» and the footer «Acondicionador de Agua 250 ml: envías 1 y hay 0 disponibles» stayed. A red «No se guardó nada todavía» also appeared on a draft that the header says is saved.
- **Evidence:** `07-qty-0`.
- **Fix:** drop the shortages whose `lineId` or `productId` is no longer in the draft, and clear them on any line edit. For an existing draft, say «Tus cambios no se han guardado».

**A5. The settings save bar is not pinned, and server errors render out of view.**
- **Problem:** at 1440×900, «Guardar» sits at y 890 (bottom 934) inside the scroller. The `FOLIO_NUMBER_IN_USE` message renders at the top of the scroller while the user is at the bottom, and the bar still reads «Cambios sin guardar».
- **Evidence:** `29-settings-dark-d`, `31-settings-folio-in-use`, `31b-settings-folio-in-use-top`.
- **Fix:** put `HfSaveBar` in the slideover footer slot. Map the 409 to the «Siguiente número» field and to the save bar's error state, as system.md describes.

**A6. Leave-guard footer buttons are 32px on desktop.**
- **Problem:** in «¿Salir sin guardar?», «Seguir editando» is 126×32 and «Salir sin guardar» is 130×32. They are 44px on phones. The audit asks for 44px dialog footers.
- **Evidence:** `09-leave-guard`, `33-after-descartar` (phone: `40-leave-guard-mobile`).
- **Fix:** make the shared `useConfirm()` dialog use 44px buttons at every width.

**A7. The phone detail header breaks.**
- **Problem:** «Sucursal Centro → Sucursal Norte» wraps into two columns, the meta is cut («por Mana…»), «Cancelar envío» squeezes the title, and the step label «Cerrar · 1 faltante» wraps. None of this follows the system.md phone header bar or artboard 04 (✕, meta plus title, ⋮; compact «3 de 4 sin pendientes»).
- **Evidence:** `24-centro-t4-sent-light-m`, `18-norte-t2-detail-dark-m`.
- **Fix:** the phone header bar from system.md: ✕, the meta on one line, the title, and ⋮ holding «Cancelar envío».

### Medio

**M1. The send and delete confirmations have an empty body band and left-aligned buttons.**
- **Problem:** the `#body` slot always renders, even when only cancel needs it (`TransferPanel.vue:153`), so the dialog shows an empty band between two dividers. The footer is left-aligned, ✕ is 28×44, and focus opens on ✕. On phones the buttons are inline, not full-width (`27`).
- **Evidence:** `06-send-confirm`, `23-delete-confirm`, `27-cancel-sent-confirm-m`.
- **Fix:** render the body only for cancel; right-align the footer and stack it full-width on phones; make ✕ 44px; focus «Volver», or the reason textarea for cancel.

**M2. The send confirmation buries a known rejection.**
- **Problem:** «1 producto no alcanza…; el envío se rechazará» sits inside a paragraph, and «Sí, enviar» stays enabled.
- **Evidence:** `06-send-confirm`.
- **Fix:** show it as a warning line with an icon and block sending through the footer checklist (artboard 01 «4 de 4 productos listos»).

**M3. The draft table wastes and hides information.**
- **Problem:** «Variante» is always «—» (160px wasted). The SKU is not shown, although the sent detail shows it. The header «Disponible en Sucursal Centro» wraps to 3 lines (about 60px instead of 40px). New lines show «—» until saved, even though the picker already has `availableToSell`.
- **Evidence:** `05-draft-saved`, `07-qty-0`.
- **Fix:** follow artboard 01: put the variant and SKU on the secondary line, use a «Disponible» header with the branch in a tooltip, and seed availability from the picker.

**M4. Validation mixes tones.**
- **Problem:** the field has a red border, but its message sits in an amber tile («Elige la sucursal a la que envías.», «Agrega al menos un producto.»), above a red banner.
- **Evidence:** `03-new-send-empty`.
- **Fix:** put the error under the field in `--hf-danger`, as system.md (Inputs) says. Keep the banner as the count.

**M5. Label hints break onto their own line.**
- **Problem:** «(opcional)» and «(obligatorio/a)» render on a second line. This pushes the Nota input 24px below the «Envías a» select. The artboards show the hint inline.
- **Evidence:** `03-new-empty-light-desk`, `14-*`, `19-*`, `27-*`.
- **Fix:** make the hint an inline `<span>`.

**M6. Copy and plurals.**
- **Problem:**
  - «No llegó · faltan 1» should be «falta 1».
  - The footer reads «Faltan piezas en 1» and «Sobran piezas en 1»; the artboard has «Falta 1 pieza» and «Sobra 1».
  - «0 de 2 productos completos» appears while both rows read «Completo»; the artboard says «listos».
  - The notification body reads «Faltan 1 unidades». That text comes from the backend (§10.4), so it needs a backend fix.
- **Evidence:** `13-MOCK-match-diffs`, `14-*`, `38-notifications-centro`.
- **Fix:** route these strings through `plural.ts` and use the artboard wording.

**M7. Focus management.**
- **Problem:** adding a product by click sends focus to the dialog `DIV` (Enter keeps it in the search), which breaks the scan-and-add loop. After an invalid submit, focus stays on «Enviar». Every panel and dialog opens with focus on ✕.
- **Fix:** return focus to the search after adding; move it to the first invalid field or the banner; give the panel an initial focus on its first field or title.

**M8. Search results show only the name.**
- **Problem:** the draft picker and the PICK search show neither SKU nor availability. The results are inline buttons that push the layout down.
- **Evidence:** `04-search-acond`, `15-receive-pick-search`.
- **Fix:** a listbox with two-line options: the name, then `SKU · Disponible N`.

**M9. The receive form drifts from artboard 01 and from purchase receiving.**
- **Problem:** it lacks the «Escanea o busca para sumar 1» scan field, the «Todos / Revisar» segmented control and the «costo: último costo · Cambiar» summary. Purchase receiving has the scan field and the cost control (`37-ref-purchase-receiving-new`). The destination radio cards are stacked full-width instead of in 3 columns.
- **Evidence:** `12-*` vs `art01-3`.

**M10. Resolve shortage: unexplained disabled button, nested card, wrong copy.**
- **Problem:** «Resolver faltante» is disabled with no checklist explaining why. The resolver is a bordered card nested in the tinted panel, giving a double border. The copy says «al mismo lote de donde salió» for a product without lots; the cancel dialog says the same.
- **Evidence:** `19-centro-resolve-detail`, `27-*`.
- **Fix:** add the pending item («Elige qué pasa · Escribe el motivo»), flatten the card, and say «a tu stock» when `sentLots` is empty.

**M11. The cancelled step looks like a success.**
- **Problem:** «Cancelado» is drawn as a green done step with a check.
- **Evidence:** `28-cancelled-detail-m`.
- **Fix:** a terminal neutral or x-circle state.

**M12. The phone receive form wraps awkwardly.**
- **Problem:** the disabled «Todo llegó completo» wraps to 2 lines with its icon apart. «Se guarda en» splits into 3 lines, leaving «· Vinculado en T2» alone with a leading dot.
- **Evidence:** `26-norte-t4-receive-light-m`.

**M13. The kardex «Ver traspaso» link is too small on phones.**
- **Problem:** it measures 75×24.
- **Evidence:** `35-kardex-norte-hojuelas-m`.
- **Fix:** a 44px hit area.

**M14. Settings: «Descartar» and section rhythm.**
- **Problem:**
  - «Descartar» closes the panel and then asks «¿Salir sin guardar?», a double confirmation. For `HfSaveBar`, «Descartar» should revert.
  - «Descartar» stays enabled with «Sin cambios».
  - There are no hairlines between sections, and a hint touches the next heading (about 4px).
  - On phones the segmented control cuts «Promedio pond…», and the save bar does not use equal 44px columns.
- **Evidence:** `29-*`, `32-settings-dark-m-bottom`, `33-after-descartar`.

**M15. The phone list toolbar is out of order.**
- **Problem:** the actions row sits above the search, with an empty left gap. «Columnas» is icon-only. The «Atorados» chip is hidden inside Filtros. The search placeholder is cut («Buscar en esta pág»). system.md calls for the search first, then Filtros and the actions, always with labels.
- **Evidence:** `01-list-centro-dark-m`, `02-…-light-m`.

**M16. The phone «Cancelar envío» dialog is a centered modal.**
- **Problem:** it has inline buttons, while artboard 04 #2 uses a bottom sheet with equal 44px columns.
- **Evidence:** `27-cancel-sent-confirm-m`.

### Bajo

- **B1.** The breadcrumb and sidebar read «Compras › Traspasos», but handoff §11 and the artboards put Traspasos under Inventario.
- **B2.** The page subtitle and the stale-strip advice are identical for the sender and the receiver. The artboard tailors them («Lo que te envían aparece en «Por recibir»»; «Si ya llegaron, recíbelos…»).
- **B3.** The list has no ⋮ row-actions column. Its footer reads «1 traspaso · Esta página» instead of «3 de 3 traspasos · Más recientes primero».
- **B4.** The toolbar filter select uses 12px text. This is shared with Recepciones (see the system.md gaps).
- **B5.** The draft search is 266px, so its placeholder is cut («Escanea o busca para agre»). On phones the search is indented 16px further than the other fields (`39-draft-mobile-light`).
- **B6.** Leftover refetches log errors: `GET …/receive-preview` returns 409 after receiving, and `GET` of the deleted draft returns 404. Gate the preview on `status === 'SENT'`, and remove the query on delete.
- **B7.** Reopening a receive panel seeds the form from the cached preview before the refetch lands, so a changed link would not show.
- **B8.** `now` is set once when the page mounts, so «hoy …» and «Lleva N días» never advance in a long-open tab.
- **B9.** «Cancelar borrador…» and «Eliminar borrador…» sit side by side without explaining the difference: cancelling keeps a record, deleting leaves a gap in the folios.
- **B10.** The closed detail keeps «Sobró 1» in the warning tone and the meta «recibido …» with no time of closing. Its info banner uses a triangle icon.
- **B11.** The «Seleccionado» word in the radio cards repeats the round mark.
- **B12.** The kardex shows the folio and a separate «Ver traspaso». «Ver T4» would be one target.
- **B13.** On phones, the draft's «Quitar» ✕ is 38×44.

## system.md gaps

These are proposals only: this task cannot edit system.md.

1. **Toolbar overflow with a chip.** The order in which things shrink and wrap when a toolbar has search, a toggle chip, a filter select, «Columnas», a secondary action and the primary. Also the select's text size (12px measured; body is 14px).
2. **ConfirmModal on desktop.** The phone spec exists; the desktop one should say: 44px buttons, right-aligned footer, no empty body, and initial focus on the safe action (or on the required field).
3. **Field error vs. notice tile.** Field errors go under the field in `--hf-danger`. The amber `order-warning` tile is for state notices only, never field validation.
4. **Label hint.** «(opcional)» and «(obligatorio)» stay inline after the label in muted text.
5. **Slideover save bar.** `HfSaveBar` always sits in the footer slot. A server validation error maps to its field and to the bar's error state.
6. **Result summary list.** The artboard 04 #6 pattern: a 20px icon in the status tone, a 14px/600 title, a 13px muted description, max width of about 32rem.
7. **Step strip terminal states.** Add a cancelled or ended step, which today can only look «done».
8. **Pending row tint in desktop tables.** The cards rule exists; tables need a `row-class` warning-soft equivalent, and the «Qué sigue» width should never truncate.
9. **Link buttons in table cells.** «Ver traspaso», «Ver recepción» and «Ver venta» need a 44px hit area on touch.
10. **Picker result row.** Name plus a secondary line with `SKU · Disponible N`, as a listbox, never inline buttons.

## Test data

### Transfers

| Folio | Created as | Final state |
|---|---|---|
| T2 `daac1070-16ff-4556-bff9-6f515bb180b4` | Centro → Norte, «Alimento en hojuelas Tetra TetraMin 200 g» ×1 and «Croqueta Diamond Naturals Cordero y Arroz 13.6 kg» ×1 | **RECEIVED (closed).** Hojuelas: 2 arrived, surplus 1 with a note, into a new COPY in Norte. Diamond: 0 arrived (`NOT_RECEIVED`), shortage written off («Dar de baja») with a reason |
| T3 `c013bd56-6759-48fe-8a99-b48bfe38ba03` | Centro draft, Diamond ×1 | **Deleted** (`204`). The folio gap stays |
| T4 `34402fd3-a81c-4241-8275-cd823888bdca` | Centro → Norte, hojuelas ×1 | **CANCELLED** after sending, reason «Auditoría UX: prueba de recuperación». Stock returned |

T1 was not touched. The next folio in Centro is T5, and the settings are unchanged at version 1.

### Product created

In Norte: «Alimento en hojuelas Tetra TetraMin 200 g» `23a69a9c-dfa5-460c-8359-865c1e2ff116`, SKU DEVSEED-ACU-001, copied with price $249 and cost $149.40. Its kardex has «Entrada por traspaso» T2 +2.

### Final stock (read from the API after the audit)

| Product | Centro before | Centro after | Norte after |
|---|---|---|---|
| Alimento en hojuelas Tetra TetraMin 200 g | 9 | **8** (T2 −1; T4 −1 then +1) | **2** (new copy) |
| Croqueta Diamond Naturals Cordero y Arroz 13.6 kg | 12 | **11** (written off) | — (does not exist; no copy, because 0 arrived) |
| Acondicionador de Agua 250 ml | 0 | **0** | **2** (unchanged) |
| Croquetas (Norte only) | — | — | **8** (unchanged) |

## Notes and limits

**«Vinculado en T1» and «Mismo código» could not be produced with real data:**
- The only product linked in T1 that still exists, «Acondicionador», had **0** stock in Centro. Its send was used to test `TRANSFER_INSUFFICIENT_STOCK`.
- The hojuelas copy from T1 (`b30c977a…`) no longer appears in Norte's product search, so the preview proposed COPY.
- No product in Centro shares a barcode or SKU with Norte's only other product («Croquetas», `NUP-CROQUETAS`).

What I verified instead:
- «Vinculado en T2» **live** on T4.
- «Vinculado en T1» and «Mismo código de barras» through a MOCK preview, which was removed before the real receive.

**Stale rows cannot occur on dev today,** since every transfer is from today. The chip and its request were verified live; the strip, the row and the card visuals use MOCK list responses.

**No source files were changed and nothing was committed.** The only new files are under `odd/audit/ux-transfers/`.
