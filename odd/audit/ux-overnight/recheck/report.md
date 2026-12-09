# Browser re-check of the UX audit fixes (commit `9c86b100`)

Date: 2026-12-09. Branch `fix/ux-audit-overnight`. Preview at :4173 against dev :3003, logged in as `manager@houndfe.com` on «Sucursal Centro».
I used Playwright (headless Chromium) from the repo's `node_modules`, at 1440×900 (`-d`) and 390×844 (`-m`), in light and dark mode. I also opened a separate touch context (`hasTouch`, `isMobile`, `pointer: coarse`) to check the 44px touch sizes. Headless Chromium reports `pointer: fine` by default.
Screenshots are in `odd/audit/ux-overnight/recheck/shots/`. Scripts are in `recheck/scripts/`: `server.mjs` and `do.mjs` (a copy of the audit driver on port 9345), `mx.sh` with `matrix.js` (shoots light/dark × desktop/phone), `api.js` (an authenticated fetch helper, used only for verification and cleanup) and `varsec.js` (scrolls to the variants section).

Statuses: **CONFIRMED** means it is fixed in the browser. **NOT FIXED** means a stated part of the fix is missing in the browser (marked *partial* when the rest works). **REGRESSION** means the fix broke something that worked before.

## Counts

| Status | Items |
|---|---|
| CONFIRMED | 37 |
| NOT FIXED (partial) | 4: **2.4, 3.2, 3.6, 5.3** |
| REGRESSION | 1: **R1**, the attribution-note icon wraps onto its own line |
| New problems | 2 high, 6 medium, 11 low (listed below) |

---

## 1. Barcode quick load

| # | Status | Evidence | Notes |
|---|---|---|---|
| 1.1 | CONFIRMED | `01-barcodes-light-d.png` | Opening it from «Cargar códigos de barras» and reloading both put `document.activeElement` on the `INPUT «Código escaneado»`. |
| 1.2 | CONFIRMED | `01-barcodes-nomatch-d.png` | With a filter it reads «0 coinciden con los filtros · faltan 132 en total». |
| 1.3 | CONFIRMED | `01-barcodes-light-d.png` | It reads «Mostrando 50 de 132. Al terminar estos se cargan los siguientes.». |
| 1.4 | CONFIRMED | `01-barcodes-sticky-d.png`, `01-barcodes-nomatch-d.png` | The field stays at y=129 after scrolling 1500px. When disabled it says «No hay producto resaltado: limpia la búsqueda o elige otra categoría.». The 24px gap is a new problem (N9). |
| 1.5 | CONFIRMED | `01-barcodes-after-scan-d.png`, `01-barcodes-saved-d.png`, `01-barcodes-after-skip-d.png` | The error sits under the field with `role="alert"`, color `--hf-danger`, an icon, and the input set to `aria-invalid="true"`. The first row stays at y=487.69 before the error, during it and after «Saltar», so the list does not jump. Success is green with a check icon. «Saltar» clears the message and returns focus to the field. |
| 1.6 | CONFIRMED | `01-barcodes-light-d.png` | «Saltar» and «Deshacer» are 44px tall. The Products header link is 211×44. |
| 1.7 | CONFIRMED | `01-barcodes-light-m.png`, `01-barcodes-dark-d.png` | It is one list with separators. On phones «Siguiente escaneo» gets its own line and the name is not truncated. |
| 1.8 | CONFIRMED | — | The copy reads «132 productos sin código» and «Este código ya es de «…».» (with the final period). |

## 2. Unknown code in a sale and the «Asignar a un producto» dialog

| # | Status | Evidence | Notes |
|---|---|---|---|
| 2.1 | CONFIRMED | `02-unknown-code-d.png` | A single empty state reads «El código «750…» no está en ningún producto.» with a 189×44 «Asignar a un producto» button. |
| 2.2 | CONFIRMED | `02-assign-dialog-d.png` | The search has the visible label «Producto» and the field takes focus. The footer is 44px with an outline «Cancelar». The dialog opens with a hint («Escribe el nombre o el SKU…») rather than recent products, which is acceptable. |
| 2.3 | CONFIRMED | `02-assign-variants-d.png`, `02-assign-variants-dark-m.png` | The variants sit in an indented group with a left rule. On phones the footer stays visible (sticky). |
| 2.4 | **NOT FIXED (partial)** | `02-unknown-code-d.png`, `02-assign-done-d.png`, `03-approved-held-d.png` | The new «Venta 11» tab appeared **before** «Venta 10» (x=1069, with Venta 10 pushed to 1216). It jumped to the end after the first line was added. It is scrolled into view on creation and on reload. After a phone→desktop resize, the active tab stays off the strip (x=1457 vs. list right edge 1211). See N3. |

## 3. Line without a price, approval, gift and $0 total

| # | Status | Evidence | Notes |
|---|---|---|---|
| 3.1 | CONFIRMED | `03-zero-total-charge-{light,dark}-{d,m}.png` | The copy reads «Total a cobrar $0.00 · Esto autoriza cobrar toda la venta en $0.00…». The placeholder is «Por qué se cobra en $0.00», the button is «Autorizar y cobrar», and the reason is required. The extra approval stays, as the owner decided (S5). I cancelled it without charging. |
| 3.2 | **NOT FIXED** | `03-approved-held-d.png`, `03-cart-sheet-dark-m.png` | The text «Autorización pendiente de cobro · Autorizó: Manager Centro» is correct and `data-tone="warning"` is set. In the browser it renders **muted gray `rgb(87,101,116)`**, which is the confirmed look, not `--hf-warning`. Cause: `.sales-pos-cart-composition .sales-pos-line-note { color: var(--hf-muted) }` (0,2,0, unlayered) overrides the `text-(--hf-warning)` utility. Separately, the hold is lost on reload (N8). |
| 3.3 | CONFIRMED | `03-approved-held-d.png` | The cart says «Autorizó», the same verb as the detail. |
| 3.4 | CONFIRMED | `03-gifted-line-d.png` | There is a single line «Regalo −$389.00 · Autorizó: Manager Centro» with a gift icon. There is no «Manual» chip and no «Cambiar precio», only «Quitar regalo». |
| 3.5 | CONFIRMED | `03-unpriced-line-d.png`, `03-cart-sheet-touch-m.png` | Actions are 36px with a fine pointer and **44px in the touch context**, in one row on desktop. At 390 the two actions of the line without a price wrap onto two rows because they do not fit in 232px; the wrap is orderly. |
| 3.6 | **NOT FIXED (partial)** | `03-approval-dialog-{light,dark}-{d,m}.png`, `03-gift-wrong-pin-d.png` | Initial focus goes to the PIN field (`type=password`, `inputmode=numeric`). There is a `role="radiogroup"` (`aria-labelledby`) of 48px rows, and the approver without a PIN is disabled with «Sin PIN». The wrong-PIN error sits under the field in red with an icon and `role="alert"`, the field turns red and focus returns to it. Footer and ✕ are 44px. **Missing: the PIN keeps `aria-invalid="false"` while the error shows.** `UFormField` overrides the input's `aria-invalid`. See N4. |
| 3.7 | CONFIRMED | `03-gifted-line-d.png`, `03-toast-touch-m.png`, `03-variant-picker-{light,dark}-{d,m}.png` | On desktop the toast sits bottom-left over the catalog (x 16–376), away from «Cobrar». On phones it rises above the pay bar. The sold-out variant is `disabled` with «Agotado» in the danger tone. |
| 3.8 | CONFIRMED | `03-card-unpriced-d.png` | The card shows only «2 variantes», with no «2 presentaciones». |
| 3.9 | CONFIRMED | `03-unpriced-line-d.png` | The footer shows «1 producto sin precio · Resolver». «Resolver» moves focus to «Pedir autorización…». |

## 4. Confirmed sale detail (A-202612-000034 and 000035)

| # | Status | Evidence | Notes |
|---|---|---|---|
| 4.1 | CONFIRMED | `04-sale35-{light,dark}-{d,m}.png` | The row reads «Precio unit. $149.00 · Desc. Regalo −$149.00 · Subtotal $0.00 (tachado $149.00)». On phones it reads «1 × $149.00 · Regalo −$149.00». |
| 4.2 | CONFIRMED | `04-sale35-light-d.png` | There is no «Regalo» badge, only the attribution line. |
| 4.3 | CONFIRMED | `04-sale35-history-{light,dark}-d.png`, `04-sale34-light-d.png` | The history has «Autorizó regalo · Plato…» and «Autorizó vender sin precio · Juguete… · Motivo: autorizado.», both with a muted shield tile. All dates use one format, «8 dic, 15:39». |
| 4.4 | CONFIRMED | `04-sale34-{light,dark}-{d,m}.png` | The 64px gap is gone, «Pagos registrados» is its own card, and the minus is «−». The «$0.00 Efectivo» payment is still recorded (backend). |

## 5. Axes and product variants

| # | Status | Evidence | Notes |
|---|---|---|---|
| 5.1 | CONFIRMED | `05-variantes-axes-light-d.png` | «Precio público de Chico» has `value=""` with placeholder `389.00` and «Hereda del producto ($389.00)». See N5 for the same problem in price lists. |
| 5.2 | CONFIRMED | `05-new-two-axes-light-d.png` | With two axes the table scrolls inside its card (scrollWidth 799 / clientWidth 708) with the `hf-table-fade-right` mask and the hint «Desplaza la tabla de lado…». See N10. |
| 5.3 | **NOT FIXED (partial)** | `05-variantes-axes-light-d.png`, `05-axes-menu-light-m.png` | On phones the ⋮ works (44×44) with «Quitar…» last after a separator. **On desktop, Renombrar/Subir/Bajar/Quitar measure 28×44.** The scoped rule `.product-axes__action[data-v-8f28521c]` never matches, because Nuxt UI's `UButton` root does not get the scope attribute (`btn attrs: type,aria-label,data-slot,class`). See N2. |
| 5.4 | CONFIRMED | `05-reorder-confirm-*.png`, `05-reorder-done-d.png` | Reordering asks for confirmation, then saves immediately; the API returns `["Azul / Chico","Rojo / Grande"]`. There is no «Guardar orden» bar and «Guardar cambios» stays disabled. Cancelling moves nothing. |
| 5.5 | CONFIRMED | `05-new-two-axes-light-d.png`, `05-new-create-attempt-d.png` | Before the create attempt the field is neutral with no `aria-invalid`, and the hint «Escribe el Color de cada variante.» shows. On the attempt the field gets `aria-invalid="true"` and a red border. See N13. |
| 5.6 | CONFIRMED | `05-reorder-done-d.png` | New names follow the rule («Azul / Chico»). Old data in the barcode queue still reads «Collar ajustable · Chico · Azul» (N19). |
| 5.7 | CONFIRMED | `05-reorder-confirm-*.png`, `05-remove-confirm-d.png` | Footers are 44px, the ✕ is 44×44, the remove button is danger, and the example uses the real variant («Chico / Azul»). |
| 5.8 | CONFIRMED | `05-axes-phone-light-m.png`, `05-variantes-axes-dark-m.png` | The title is 17px/600 on phones. Disabled «Guardar cambios» uses `--hf-page` with a muted label and border. |
| 5.9 | CONFIRMED | `05-variantes-axes-light-d.png`, `05-new-variant-form-d.png` | The copy says «Tallas, colores u otras opciones». The cost field has placeholder `0.00` and «Vacío: usa el costo del producto.». |
| 5.10 | CONFIRMED | `05-new-variant-form-d.png` | The variant form uses an even two-column grid. |
| 5.11 | CONFIRMED | `05-variantes-axes-light-d.png` | The suggestions are outline chips with «+», so they no longer read as text. The pill shape and 36px from the spec are not applied; that comes from the same cause as 5.3 (N12). |

## 6. Public catalog

| # | Status | Evidence | Notes |
|---|---|---|---|
| 6.1 | CONFIRMED | `06-catalog-light-d.png`, `06-catalog-dark-d.png`, `06-catalog-mediano-d.png` | The selected chip has a soft fill, a border, an inset ring and a check mark. |
| 6.2 | CONFIRMED | `06-catalog-mediano-d.png` | Clicking «Mediano» changes the URL to `?v=db249c30…`, and ArrowRight changes it to `?v=3ffddec1…` (Grande). «Compartir» copies `…/share/centro/p/3dc07955…?v=3ffddec1…`. Opening `?v=db249c30…` selects «Mediano». **WhatsApp could not be checked in the browser:** Centro has no WhatsApp number, so no WhatsApp UI renders; only the unit tests cover it. |
| 6.3 | CONFIRMED | `06-catalog-light-d.png`, `06-catalog-light-m.png` | The selector sits right under the title and before the price. On phones it comes after the image, at y≈703 and above the fold, while the price falls below the fold. |
| 6.4 | CONFIRMED (truncation) | `06-catalog-light-d.png` | «Precios: Precio regular» is no longer truncated. The catalog still does not switch to dark mode; that was not addressed and may be intentional. |

## X.1 Dialog footers and ✕ in POS and products

**CONFIRMED.** These dialogs all have 44px footer buttons and a 44×44 ✕: assign (`02-assign-*`), manager approval (`03-approval-*`), $0 sale, variant picker (`03-variant-picker-*`), add variant (`05-new-variant-form-d.png`), edit variant (`X1-variant-detail-d.png`), packaging (`X1-variant-packaging-d.png`), reorder and remove axis, close tab (`X1-close-tab-confirm-*`), global discount (`X1-global-discount-d.png`) and move to quote (`X1-to-quotation-d.png`). On phones, buttons-only footers stack full width.
Footer alignment and order are still inconsistent (N6, N7, N16).

## R1 · REGRESSION · The attribution-note icon wraps onto its own line

- Evidence: `03-approved-held-d.png` (desktop, held note) and `03-cart-sheet-dark-m.png` (phone, gift note).
- What happens: the new note markup is `flex-wrap` with the text in a block `<span>`. When the text does not fit beside the icon, the span wraps and leaves the 14px icon alone on a line above it.
- Fix: in `SaleItemRow.vue`, give the text span `min-w-0 flex-1`. Only the `hf-line-actions` span should keep `basis-full`.

## design/system.html, «Patrones de la auditoría UX»

**It renders correctly in both themes** (`SYS-patterns-light-d.png`, `SYS-patterns-dark-d.png`), with no external requests and no overflow inside the 672px panel.
Smaller notes:

- The «Línea monetaria» table is cramped: «Regalo / − / $149.00» and the attribution wrap one word per line.
- The scanner placeholder is cut off («Escanea el c»).
- The section heading has no top spacing.
- Geist falls back to the system font over file://, the same as the rest of the document.
- The board is a fixed 2×720px layout, so the 390 shots (`SYS-patterns-*-m.png`) are the same board. That matches the rest of the document.

---

## New problems by severity

### High

**N1 · The held authorization looks confirmed (3.2)**
- Where: `src/features/POS/sales/styles/sales-pos-cart.css` and `SaleItemRow.vue`.
- What happens: `data-tone="warning"` renders muted gray.
- Fix: add `.sales-pos-cart-composition .sales-pos-line-note[data-tone='warning'] { color: var(--hf-warning); font-weight: 500; }`, or drop `color` from the base rule. Include R1 in the same fix.

**N2 · Desktop axis actions are 28px wide (5.3), and the suggestion chips are neither pill nor 36px (5.11)**
- Where: `ProductAxesEditor.vue`.
- What happens: the scoped CSS targets `UButton` roots, which do not receive the scope attribute. `ProductAxesEditor.spec.ts` passes in jsdom, but the browser computes `min-width: auto`.
- Fix: use utilities on the component (`class="min-w-11 min-h-11 justify-center"`, chips `rounded-full min-h-9 md:…`), or wrap the selectors in `:deep()` from a scoped parent. Add a Playwright size assertion so this cannot pass in tests again.

### Medium

**N3 · Sale tabs (2.4)**
- What happens: a new tab lands before the last tab, then jumps to the end after its first line. The active tab is lost after a viewport resize.
- Fix: in `compareSaleCreation`, treat a missing or unparsable `createdAt` as newest (`+Infinity`), not as `0`; returning `0` breaks the sort order with the server's list. In `SalesTabsStrip.vue`, also re-run the scroll on `variant` changes or with a `ResizeObserver` on the tab list.

**N4 · The PIN keeps `aria-invalid="false"` while the error shows (3.6)**
- Where: `ManagerApprovalDialog.vue:413-427`.
- What happens: `UFormField` overrides the input's `aria-invalid`.
- Fix: pass the state to the field, `<UFormField :error="pinInError ? errorText : false">` (hide its built-in message with `:ui`), or set `aria-invalid` through the field. The same check applies to the reason field.

**N5 · Price lists show a literal «0.00» for lists without a price**
- Where: Arnés › Precios de venta, rows «Empleados», «Mayoreo», «Veterinarias» (`value="0.00"`, margin «—»).
- What happens: this is exactly what 5.1 fixed for variants, and it conflicts with the new «Inherited-value field» rule.
- Fix: in `PriceListSection.vue` / `InlinePriceInput.vue`, leave the field empty with the public price as placeholder and a note such as «Sin precio propio: usa PUBLICO ($389.00)», or whatever the backend actually does.

**N6 · Global discount footer**
- Where: `GlobalDiscountModal.vue`.
- What happens: the footer is left-aligned and «Cancelar» is a ghost button, against the system's footer rule. The «Porcentaje / Monto fijo» segmented control is 32px.
- Fix: right-align the footer with an outline «Cancelar», then «Aplicar a todos». Use `.hf-segmented`.

**N7 · Close-tab dialog**
- What happens: on phones «Cerrar y descartar» stacks **first**, the most prominent and easiest spot to hit. On desktop it wraps alone onto a second row.
- Fix: DOM order «Seguir con la venta», «Guardar como cotización», «Cerrar y descartar», stacked in that order. Or drop «Seguir con la venta», since the ✕ already does it, so the footer has two buttons on one row.

**N8 · A held authorization disappears silently on reload**
- What happens: after a reload the line goes back to «Sin precio en catálogo» and the cashier has to ask the manager again. This is by design for PIN hygiene, but nothing tells the cashier.
- Fix: keep a PIN-free «autorización pedida» marker per draft and line in `sessionStorage`, and show «La autorización se perdió al recargar: pídela de nuevo» with a warning tone.

### Low

**N9 · Gap above the sticky scanner field.** The sticky field stops 24px below the top of the scroll area, and rows show through above it (`01-barcodes-sticky-d.png`). Fix: `top: -1rem` / `sm:-top-6`, matching the `p-4 sm:p-6` padding of the scroll container. On phones the sticky block is 185px tall (22% of the screen); consider icon buttons for Saltar/Deshacer below sm.

**N10 · Scroll hint for a few pixels.** With a single axis the variants table overflows by 4px (712 vs 708), and that is enough to show the fade and «Desplaza la tabla…». Fix: a threshold of 8px or more in `measureScroll`, or `box-sizing` on the table.

**N11 · Small touch targets.** «Resolver» is 36px and «Descuentos · Regalo» is 32px in the touch context. The tab ✕ («Cerrar Venta N») is 28×28. Fix: 44px under `pointer: coarse`.

**N12 · Axis suggestion chips.** The «Color» / «Material» chips have an 8px radius and are 44px on desktop; the spec asks for pills of 36px from md up. Same cause as N2.

**N13 · Create attempt with empty values.** The hint «Escribe el Color…» disappears and the only explanation is a toast. Fix: keep the hint in the danger tone under the table.

**N14 · Gift tone and icon.**
- In the sale detail, the gift attribution uses the shield icon; the system says «gift: gift icon».
- The «Descuentos · Regalo» footer pill in the POS uses the success green; the rule is that a gift is never shown in the success tone.

**N15 · Phone cart sheet closes when «Cobrar» fails.** The «Cobro no completado» toast then shows over the catalog. Fix: keep the sheet open and show the error inside it.

**N16 · Packaging dialog.** It uses small native-style radios, not radio cards with the 24px mark, and it has no «Cancelar». Fix: `HfRadioCards`, and a footer with «Cancelar» and «Guardar».

**N17 · Quantity stepper.** The −/+ buttons inside the 44px field are 28×28. The system's quantity-stepper rule only fixes the field, so either document 44px buttons or accept this.

**N18 · system.html artboard details.** The money-line table is cramped, the scanner placeholder is truncated, and the heading has no top spacing (see above).

**N19 · Old variant names.** Some saved names use «·» between values («Collar ajustable · Chico · Azul»), against the « / » rule. Fix: a data migration, or accept it as historical.

## Cleanup

| Data | Action | Final state |
|---|---|---|
| Code `7509990001118` on «Alimento en hojuelas Tetra TetraMin 200 g» (`294a28ae…`) | Assigned with the quick load to check the success message | Removed with «Deshacer». API shows `barcode=null`, and `search=7509990001118` returns `[]` |
| Code `7509990002221` on «Arnés Acolchado para Paseo · Chico» (`e81fbf67…`) | Assigned with «Asignar y agregar» in the sale | Removed with `PATCH …/variants/e81fbf67…/barcode {barcode:null}` (200). All 3 variants show `null` |
| Product «Recheck UX Collar sin precio» (`cf4d0ae6-5609-48f2-a8a0-9080ecf06a9c`): Chico with stock 3 and Grande with stock 0, no price, plus a «Color» axis added, reordered and removed | Created in `/pos/products/new` | Deleted: `DELETE` 204, `GET` 404, `search=Recheck` returns `[]` |
| Tab «Venta 11» (draft `da6eec41-b849-40bb-b6b0-e5fe0dd0f881`): Arnés Chico as a gift plus the line without a price, held | Created with «+» | Closed with «Cerrar y descartar». `GET /sales/drafts/da6eec41…` returns 404 |
| Sales charged | — | **None.** One charge attempt was rejected with 422 (line without a price and no approval). The $0.00 approval dialog was cancelled |
| Wrong PIN (`1111`) once in «Regalar» for Manager Centro | Tested the error | Then used the correct PIN. The message «Quedan 4 intentos» appeared, with no lockout |
| Tabs Venta 1 to 10 | — | Not touched |
| Audit driver on 127.0.0.1:9345 | Started for this check | Stopped at the end |
| Leftover screenshots `tmp-a.png`, `tmp-b.png`, `03-pos-m-tmp.png` in `recheck/shots/` | Working shots | Kept, because the rules forbid deleting. They can be ignored |
