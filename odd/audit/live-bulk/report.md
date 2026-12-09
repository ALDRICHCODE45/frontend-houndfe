# Live audit: bulk selling by kg (handoff 73)

- **Date:** 2026-12-09. **Branch:** `feat/bulk-selling` at 68e1a38e (5158231c + docs).
- **Setup:** preview http://127.0.0.1:4177 against dev http://localhost:3003. Login manager@houndfe.com, «Sucursal Centro». No manager PIN was entered.
- **Driver:** Playwright headless Chromium (`scripts/server.mjs`, `do.mjs`, `lib.mjs`; a copy of the live-reserved-credit driver on port 9378). Screenshots are in `shots/`.
- **Viewports:** 1440×900 light for every flow; 1440 dark for the POS, the dialog and the product page; 390×844 for the POS, the dialog, the cart and the product page.
- **Not covered:**
  - Tickets and sale PDFs: charging was forbidden.
  - The quotation PDF preview.
  - 390 in dark mode.
  - Receiving and transfers (T3, other branches).
- Files named `*x.png` / `37y.png` are debug shots kept from the run.

## Incident (process, my fault)

While cleaning up a throwaway empty draft opened by «Vender ahora» in the global search, I closed the POS tab **by position** instead of by its ID. The tab I closed was «Venta 6», and I discarded a **pre-existing draft that this session did not create**:

- **Draft:** `f6580543-a921-4215-a45a-4624ab354d60`.
- **Contents:** 1 × «Croqueta Hill's Science Diet Gato Adulto 1.8 kg», custom price $689.00 with the promotion «10% en croquetas Hill's», total $558.09.
- **Origin:** created 2026-11-18 from quotation C-202611-000013 (`e60549bc…`).
- **Request:** `DELETE /sales/drafts/f6580543… → 204`.

I reported it to the parent right away. The parent saved the snapshot and told me not to recreate the draft. The other 5 baseline drafts and the 3 baseline draft quotations are untouched (verified by GET, see Cleanup). From then on I acted only on records matched by an exact ID created in this session.

## Flows

| # | Flow | Result | Evidence |
|---|---|---|---|
| 1 | Product: create, «Vender a granel», presentations, barcode | **PASS** functionally, with findings A2, A5, A6 | shots 00–22, 64–66 |
| 2 | POS: weight, amount, presentation, change quantity, amount too small, scan, discard | **PASS** functionally (every body is correct); **FAIL** on the line UI (A1) and on the stock error copy (A3) | shots 30–57, 63 |
| 3 | Quotation: add by weight, delete | **PASS** | shots 70–74 |
| 4 | Inventory: +0.250 kg with `deltaKg`, «Quedará en», kardex | **PASS**, with findings M7, M8 | shots 80–83 |
| 5 | Back to units | **PASS**: the client pre-check and the server agree (409 NOT_WHOLE); the blocker panel works | shots 60–62, 90 |
| 6 | Normal unit product | **PASS**, with a note | shots 95–97 |

### 1. Product

- **Create** (UI, `/pos/products/new`): `POST /products 201` with `{"name":"QA Granel Croqueta","unit":"KILOGRAMO","quantity":5,"priceCents":10000,…}`. Response: `soldInBulk:false, quantityScale:1`. Product id `b9ef4d96-052f-48fd-8b7d-a399c839574a`.
- **Section before converting:** «Se vende por unidad. A granel se vende en fracciones: por peso (0.400 kg), por monto ($20) o en presentaciones que tú armas.» (shot 10).
- **Conversion dialog:**
  - Headline: «5 kg pasan a 5.000 kg; el precio queda por kg.»
  - Notes: «El mínimo, los lotes, las variantes y los escalonados también se convierten.», «Los precios no cambian: ahora significan «por 1 kg».», and that open drafts, quotations and orders block the change (shot 11).
  - Request: `POST /products/:id/bulk 200`, body `{"soldInBulk":true,"expectedVersion":1}`. Response: `quantity:5000`.
- **Readings after converting:** «Precio $100.00 / kg · Existencias 5.000 kg» (shot 12). The product list shows «$100.00 / kg» and «5.250 kg» (shot 98). **But** the summary panel shows «Stock 5000» (A2).
- **Presentations:**
  - Created «Bolsa 400 g»: `POST …/presentations 201`, body `{"name":"Bolsa 400 g","baseQuantityKg":"0.4","fixedPriceCents":4000,"sku":null,"barcode":null}`. Response: `baseQuantity:400, priceSource:"FIXED", priceCents:4000`.
  - Created «Costal 1 kg»: body `{"baseQuantityKg":"1","fixedPriceCents":null}`. Response: `priceCents:10000, priceSource:"COMPUTED"`.
  - Archived «Costal 1 kg» (`PATCH {"archived":true}`, row reads «Archivada · Restaurar»), then restored it (`{"archived":false}`) (shots 17–18).
  - Barcode on «Bolsa 400 g»: an invalid checksum `7501234567890` gives `400 BARCODE_INVALID (CHECKSUM)` and the copy «El código de barras no es válido. Revisa que se haya leído bien.» (shot 20). `2009912400005` was saved with a `PATCH` that sends the whole form (shot 21).
  - Client validation: «Escribe un nombre de 1 a 60 caracteres.», «Escribe la cantidad en kg, mayor que 0 y con hasta 3 decimales.», «El monto mínimo es $0.01.» (shot 22).

### 2. POS sale (new tab, draft `b9cbabf2-ae7a-4ff5-bd15-4671b00d7cf0`)

- **Catalog card:** «$100.00 / kg», «5.000 kg disponibles» (shot 32). «Agregar» opens the dialog with **focus on the Peso field** (shot 33).
- **By weight:** `POST …/items` with `{"productId":…,"variantId":null,"quantityKg":"0.400"}`. Line: «0.400 kg × $100.00/kg», $40.00 (shot 35).
- **By amount $20:** `{"amountCents":2000}`. Line: «0.200 kg × $100.00/kg · Pidió $20.00», $20.00 (shot 38). It is a separate line (an amount line never merges, as the contract says).
- **By presentation:** `{"presentationId":"26296b35…","quantity":2}`. Line: «2 × $40.00 · Bolsa 400 g», $80.00 (shot 41).
- **Change the weight line:** «Cambiar cantidad» opens the dialog prefilled with «0.400» and focused, then `PATCH …/items/:id {"quantityKg":"0.750"}`, giving «0.750 kg × $100.00/kg», $75.00 (shots 42–43). The amount line reopens on «Monto» with $20.00 (shot 48). The presentation line keeps the ± stepper (shot 47).
- **Amount too small** ($0.05): `422 BULK_AMOUNT_TOO_SMALL`, copy «El monto no alcanza ni 1 g al precio de $100.00/kg. Escribe un monto mayor.» (shot 44).
- **Over stock** (9 kg): `422 BUSINESS_RULE_VIOLATION "Available: 5000, Requested: 10750"`, copy «Stock insuficiente. Disponible: 5000» (A3, shot 45).
- **4 decimals** («0.4567»): refused on the client with the weight message.
- **Scan** of `2009912400005` in the search: `GET /search?q=…&scopes=products&limit=1`, then `POST …/items {"presentationId":"26296b35…","quantity":1}`. The line merged into «3 × $40.00» (shot 46), with no visual feedback (B2).
- **Server check:** `GET /sales/drafts/b9cbabf2…` returned `total 21500`, lines `[750 g qs1000 "0.750"]`, `[200 g req 2000 "0.200"]`, `[3 packages qs1 stockQuantityDisplay "1.200", Bolsa 400 g]`.
- **Discard:** «Cerrar Venta 7» opened «¿Cerrar Venta 7? Tiene 3 productos ($215.00)…»; «Cerrar y descartar» sent `DELETE /sales/drafts/b9cbabf2… 204` and a later GET returned 404 (shot 63).
- **Dark mode** (shots 50–52) and **390** (shots 53–57): same data. The dialog footer is stacked at 44px on phones, and the segments are 44px. The A1 overflow repeats in both.

### 3. Quotation (`22998a92-20e5-4f2c-8b8e-dabe0c2c2a3b`, C-202612-000013)

- Picker: «#5.000 kg», «$100.00 / kg» (B3). The same dialog opens with «Presentación» **disabled** (both packs were archived at that moment, which is correct).
- Requests: `POST /quotations/drafts {}`, then `POST …/items {"productId":…,"quantityKg":"0.400"}`.
- Line: «0.400 kg · Cambiar cantidad · × $100.00/kg = $40.00 · Stock: 5.000 kg» (shot 74). The summary reads «1 producto · 1 unidad» (M4).
- Deleted with ⋮ «Eliminar…» and «¿Eliminar esta cotización?»: `DELETE /quotations/22998a92… 204`, then GET 404.

### 4. Inventory

- In the dialog: «Stock actual 5.000 kg · Quedará en 5.250 kg» (shot 82).
- Request: `POST /inventory/adjustments 201` with `{"target":{"productId":…},"expectedVersion":2,"deltaKg":"0.250","reason":"DATA_ENTRY_CORRECTION"}`. Response: `delta 250, balanceAfter 5250, quantityScale 1000, balanceAfterDisplay "5.250"`.
- Kardex (shot 83):
  - «Ajuste · Corrección de captura · +0.250 · 5.250»
  - «Cambio de unidad · — · 5.000»
  - «Inicial · +5 · 5»
  - No row shows a unit (M7).
- Total «5.250 kg». The product tabs stay stale until a reload (M8).

### 5. Back to units

- **With a draft open and active presentations** (shots 61–62):
  - The client pre-check says «Archiva las 2 presentaciones activas antes de regresar a unidades.» and disables the primary.
  - After archiving both: `POST /bulk {"soldInBulk":false,"expectedVersion":2}` returned `409 BULK_CONVERSION_BLOCKED [{"kind":"DRAFT_SALES","count":1}]`.
  - The panel reads «Primero termina o cancela estos documentos: 1 venta en borrador con este producto · Cóbrala o elimínala.»
- **After cleanup, at 5.250 kg:**
  - The client says «5.250 kg no es un número entero de kg: ajusta el inventario antes de regresar a unidades.» and disables the primary (shot 90).
  - Server check with the same request: `409 BULK_CONVERSION_NOT_WHOLE`, `details [{"kind":"PRODUCT_UNTRACKED","quantity":5250,"quantityDisplay":"5.250"}]`. The screen and the server agree.

### 6. Normal unit product

- «Acondicionador de Agua 250 ml» has stock 0. Its card reads «Agotado», with the button disabled, as before. Enter in the search only searches. Nothing was added, which matches the previous behavior for a sold-out product.
- Control product «Alimento para Peces Tropicales 100 g»: «Agregar» sent `{"productId":…,"variantId":null,"quantity":1}`. No bulk dialog appeared and the line reads «1 × $89.00» (shot 97).
- Discard (draft `3db11dfd…`): «Cerrar y descartar» sent `DELETE 204` and a later GET returned 404.

### Also checked

- **Global search (Ctrl+K):**
  - The bulk product reads «$100.00 · 5250 disponibles» (A4, shot 99).
  - «Vender ahora» opens the bulk dialog in the POS instead of adding 1 g, which is correct (shot 99b). It does create an empty draft (`ab3f1d71…`, deleted by its ID, GET 404).
- **Delete confirmation:** «Tiene 5250 unidades en existencia» (A5).

## Findings

No Bloqueante findings: every request body follows the contract.

### Alto (6)

**A1. The POS cart quantity chip overflows.**
- What I saw: «0.400 kg» wraps to two lines and spills out of the 32×28px `.sales-pos-line-qty` box. This happens on desktop, in dark mode and at 390, on every weight line (shots 35b, 50, 57).
- Fix:
  - Size the chip to its content for bulk lines (`inline-size: max-content; white-space: nowrap; min-width: 2rem; padding-inline: 6px`), or show the number with a small `kg` beneath it inside a 48px chip.
  - Keep the full «0.400 kg × $100.00/kg» in the subtitle.

**A2. Raw grams in the product summary panel.**
- What I saw: «Stock 5000», and «5250» after a reload (shots 13, 83).
- Cause: `readStock` returns null when nothing is reserved, so `ProductSummaryPanel.vue` falls back to the raw `stockTotal`.
- Fix: in the fallback, write `quantityDisplay + ' ' + displayUnit` when the product is bulk (`ProductSummaryPanel.vue`, `stockReading.ts`).

**A3. The over-stock error writes raw grams.**
- What I saw: «Stock insuficiente. Disponible: 5000» (shot 45). The backend message also counts the grams already in the sale («Requested: 10750»).
- Fix:
  - For a bulk target, write «Solo hay 5.000 kg disponibles (ya tienes 1.750 kg en esta venta).»
  - Format with the target's `quantityScale`, the way the kardex delta is formatted, until the backend sends an `availableDisplay`. Ask backend for it as a read gap.

**A4. Global search result writes grams and drops the price unit.**
- What I saw: «$100.00» without «/ kg» and «5250 disponibles» (shot 99).
- Fix: in the global-search product item, use `meta.stockDisplay` + `meta.displayUnit` and `formatPricePerUnit`.

**A5. The delete confirmation writes grams.**
- What I saw: «Tiene 5250 unidades en existencia» (shot 99c).
- Fix: use `quantityDisplay` + `displayUnit` («Tiene 5.250 kg en existencia»).

**A6. Presentation rows are unreadable at 390.**
- What I saw: the name is cut to «B…» / «C…» and the quantity to «0…» (shots 64, 66), because the price, the badge and two 28px actions take the row.
- Fix:
  - Stack the row: name and «0.400 kg · código» across the full width; price and «Precio fijo» beneath.
  - Put Editar / Archivar in one 44px ⋮ `RowActionsMenu`, as system.md says when there is more than one action.

### Medio (13)

**M1. Buttons under 44px from sm up.**
- What I saw: these buttons drop to 32px:
  - in `BulkQuantityDialog`, the conversion dialog and the presentation form: «Cancelar» and the primary;
  - in the section: «Vender a granel», «Regresar a unidades» and «Armar presentación».
- The cause is `sm:min-h-0`. system.md: a button is at least 44px.
- Fix: drop `sm:min-h-0`.

**M2. Small touch targets.**
- What I saw:
  - presentation row Editar (28×28), «Archivar» / «Restaurar» (28px tall);
  - POS line «Cambiar cantidad» (28px) and the quotation one (about 24px);
  - the package stepper ± (28px).
- Fix: 44px hit areas, or the ⋮ menu (A6).

**M3. Focus on open lands on ✕ «Cerrar».**
- Where: the conversion dialog, the presentation form (create and edit) and the stock adjustment dialog. The bulk quantity dialog does it right: it focuses the Peso field.
- Fix: focus «Nombre» in the presentation form, «Cantidad» in the adjustment dialog, and the confirm button in the conversion dialog.

**M4. Meaningless unit counts.**
- What I saw: «Subtotal · 3 productos · 5 unidades» counts a weight line as 1 and adds the packages. The quotation shows «1 producto · 1 unidad».
- Fix: count lines only («3 productos»), or say «2 por peso · 3 paquetes».

**M5. The dialog shows no result before you confirm.**
- What is missing:
  - «$20.00 → 0.200 kg» for an amount, so the cashier knows how much to weigh (this is the owner's «llegan por 20 pesos» case);
  - «0.400 kg = $40.00» for a weight;
  - «2 × $40.00 = $80.00» for packs.
- Fix: a 13px muted, tabular result line under the field, computed with the same floor and half-up rounding. It is a preview only; the server stays authoritative.

**M6. The «0.400» placeholder reads like a prefilled value.**
- What I saw: at the same weight as the text, it looks real. An empty submit gave the error under an apparently valid «0.400» (shot 37y).
- Fix: placeholder «Ej. 0.400», or none; the help line already says the format.

**M7. Kardex without a unit.**
- What I saw: «+0.250 · 5.250 · 5.000» with no «kg» (shot 83). Handoff §3.2 asks for text plus `displayUnit`.
- Fix: append `displayUnit` on scale-1000 movements (or label the column «Existencias (kg)» per row).

**M8. Stale product detail after an adjustment.**
- What I saw: «Existencias 5.000 kg» in the section and the field, and the summary «5000», after the Inventario tab already showed 5.250 kg. A reload fixes it.
- Fix: invalidate the product detail query after a stock adjustment. It may also happen with unit products; I did not verify that.

**M9. «Presentaciones» means three things.**
- What I saw:
  - the product form tab «Presentaciones» holds cost, inventory, variants, prices, images and the bulk section;
  - the POS catalog card says «3 presentaciones» for variants;
  - bulk «Presentaciones» are packages, which is the owner's word («armar presentaciones»).
- Fix: keep the owner's word for packages; rename the tab (for example «Precio e inventario») and say «3 variantes» on the POS card.

**M10. The bulk section is hard to find.**
- What I saw: it sits at the bottom of that tab, after Imágenes, while the unit is chosen in Identidad.
- Fix: when Unidad is Kilogramo or Litro, add a line under it: «Se puede vender a granel · Ir a Venta a granel», or move the section next to Existencias.

**M11. Unit fields of a bulk product.**
- What I saw: «Costo $ por Unidad», and «Existencias mínimas · Gramos (1 kg = 1000)», which asks for grams.
- Fix: «por kg»; let the user type the minimum in kg decimals and send ×1000 (the contract takes base units on the wire).

**M12. Unclear blocking in the back-to-units dialog.**
- What I saw:
  - The blocking reasons («Archiva las 2 presentaciones…», «5.250 kg no es un número entero…») are plain muted bullets mixed with the informative ones, next to a disabled primary.
  - The 409 blocker panel has no link to the documents.
  - The client pre-check hides the server blockers until the presentations are archived.
- Fix:
  - One warning issue checklist (`--hf-warning-soft`) as the only explanation of the disabled primary (system.md «Issue checklist»).
  - Add a «Ver ventas en borrador» link.
  - Ask the server too (or say «puede haber documentos abiertos»).

**M13. Archived presentation contrast.**
- What I saw: the row has opacity 0.7, so its muted text measures 3.11:1 in light (4.76 in dark).
- Fix: no opacity; the «Archivada» badge plus normal muted ink.

### Bajo (9)

**B1. Presentation line text and accessible names.**
- The line reads «2 × $40.00 · Bolsa 400 g»; the handoff suggests «2 × Bolsa 400 g».
- The row's accessible name («QA Granel Croqueta, 3 × $40.00, total $120.00») leaves out «Bolsa 400 g», and the amount line's leaves out «Pidió $20.00».
- Fix: include them in the aria-label.

**B2. A scan that merges into a line gives no feedback.**
- Fix: highlight the line, or toast «+1 Bolsa 400 g».

**B3. Quotation picker badge «#5.000 kg».**
- Fix: no «#» for kg.

**B4. «Solo se puede si todo es un número entero de kg o l.»**
- Fix: use the product's unit only.

**B5. Stock adjustment dialog details.**
- The Cantidad field has no «kg» suffix.
- The 28px ✕ and the missing «Cancelar» predate this branch.
- The 16px classic radios «Sumar / Restar / Conteo físico» also predate it, and go against «Selección sin checkboxes»: use HfSegmented.

**B6. Create form says «por Unidad» / «Existencias Unidades» for Kilogramo.**
- Predates the branch.

**B7. Close-tab confirmation.**
- Footer buttons are 32px, and the description is read twice by screen readers (predates the branch).

**B8. Inconsistent «/ kg» spacing.**
- Labels say «$100.00 / kg»; line formulas and errors say «$100.00/kg».
- Fix: pick one in system.md (see gaps).

**B9. No undo after archiving a presentation.**
- Restoring is one click, so this is acceptable. Optional: a toast with «Deshacer».

### What held up well

- Every request body follows the contract: `quantityKg` text, `amountCents`, `presentationId` + packages, `deltaKg`, `expectedVersion`.
- Lines always use `quantityDisplay` + `displayUnit`.
- The amount floor rule matches the server, and amount lines never merge.
- A scan adds one pack directly.
- «Vender ahora» routes a bulk product to the dialog.
- The «Presentación» segment is disabled when there are no packs.
- The client pre-checks agree with the server's 409s.
- The error copy is clear Spanish with tú.
- Phone dialogs are correct: 44px segments and footer.
- Dark mode contrast in the dialog is fine.
- No checkboxes in the new UI.

## system.md gaps

`design/system.md` (synced 2026-12-01) has no «Patterns from the overnight features» section yet and nothing about bulk. Proposed additions:

1. **Bulk quantity dialog:**
   - Title is the product (· variant); description is the price per unit.
   - HfSegmented «Peso · Monto · Presentación», 44px.
   - Field with a unit suffix and the help «Hasta 3 decimales: 0.400 = 400 g».
   - A live result line (13px muted, tabular).
   - Packs as HfRadioCards plus a 44px stepper.
   - Error under the form in `--hf-danger`.
   - Footer: «Cancelar» outline + one primary, 44px at every width.
   - Focus on the first field; edit mode offers Peso and Monto only.
2. **Fractional quantity formatting:** «{quantityDisplay} {displayUnit}» everywhere (cards, lines, lists, confirmations, search, kardex); never raw base units. Price label: one spacing, either «$100.00 / kg» or «$100.00/kg», everywhere.
3. **Quantity chip for cart lines:** auto width, no wrap, tabular; holds «0.750 kg».
4. **Archived row:** «Archivada» neutral StatusBadge and «Restaurar»; no opacity on text.
5. **Compact list rows with actions at 390:** stack name and meta across the full width; actions in the ⋮ menu.
6. **Mixed-unit counts:** summaries count lines, never units across scales.
7. **Disabled primary in a confirmation dialog:** the reason lives in a warning issue checklist, not in informative bullets.
8. **Dialog buttons:** the 44px minimum applies at every width. A note is needed, because several dialogs use `sm:min-h-0`.

## Cleanup (verified by GET at the end)

| Item | Action | Verification |
|---|---|---|
| Product «QA Granel Croqueta» `b9ef4d96…` | Presentation barcode cleared (`PATCH barcode:null`), both presentations archived, product deleted from the list (⋮ «Eliminar…», `DELETE /products/b9ef4d96… 204`) | `GET /products/:id` 404; `GET …/presentations` 404; `/search?q=2009912400005` 0 hits; `/search?q=QA Granel` 0; `/products?search=QA Granel` 0 |
| Barcode `2009912400005` | Cleared before the delete | search 0 hits |
| POS draft `b9cbabf2…` | «Cerrar y descartar» → `DELETE 204` | GET 404 |
| POS draft `3db11dfd…` | «Cerrar y descartar» → `DELETE 204` | GET 404 |
| Empty POS draft `ab3f1d71…` (from «Vender ahora») | Tab closed → `DELETE 204` | GET 404 |
| Quotation `22998a92…` (C-202612-000013) | «Eliminar…» → `DELETE 204` | GET 404 |
| **Pre-existing draft `f6580543…`** | **Deleted by mistake (see Incident)** | Not recreated, as the parent instructed |

- **Remaining drafts:** `9da07727…`, `a5b2d86b…`, `6188c0cd…`, `b9b3665b…`, `06d4e33b…`. All 5 are from the baseline.
- **Remaining draft quotations:** `a9a9687d…`, `3057e0b5…`, `853cce87…`. All 3 are from the baseline.
- **Left behind on dev:**
  - kardex rows of the deleted product, if the backend keeps them;
  - quotation folio C-202612-000013, which was consumed.
- **Process:** the Playwright driver was stopped. Throwaway logs are in `/tmp/houndfe-live-bulk/` (outside the repo). No source file was edited and nothing was committed.
