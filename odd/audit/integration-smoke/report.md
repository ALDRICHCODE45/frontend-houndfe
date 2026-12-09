# Browser smoke test: integration/overnight @ 58868ffa

- Preview http://127.0.0.1:4178 (this commit) against dev http://localhost:3003. Headless Chromium, locale es-MX.
- Login manager@houndfe.com, «Sucursal Centro» (also «Sucursal Norte» for transfers). **No manager PIN was entered.** No sale was charged.
- Viewports: every screen at 1440 light. Starred areas (POS, Procurement, Transfers) also at 390 light and 1440 dark.
- Driver: `scripts/` (copied from `live-bulk/scripts`, port 9379, password read from `AUDIT_PASS` env, never written). Logs: `logs/console.log`, `logs/net.log` (tokens and JWTs redacted), `logs/writes.log`. Screenshots: `shots/`.

## Result

**9 areas: 9 PASS, 0 FAIL.** I found no regression caused by the merge: no app console error, no missing action, no «Aprobó» on an authorization, and no broken flow.

I found 3 medium and 8 low UI defects. All of them already exist on their feature branches, so the merge did not cause them (details below).

| # | Area | Result | Notes | Screenshots |
|---|------|--------|-------|-------------|
| 1 | POS sale (*) | PASS | «Agotado» cards (label and disabled button), «2 variantes» and «3 variantes» badges. No reserved stock exists now, so I couldn't check the reserved note (catalog and `/products` show `reserved.total` 0 everywhere). Added «Arena Sanitaria Aglomerante 10 kg» to a new draft of mine. An unknown barcode shows «El código «7509991234567» no está en ningún producto.» with «Asignar a un producto». The dialog opens with focus on the product search, and Cancelar returns focus to the trigger. «Regalar» opens «Autorización de gerente»: `role=radiogroup` labelled «Quién autoriza», 2 `role=radio` (Super Admin disabled «Sin PIN»), focus on the PIN field (`type=password`), 44px footer (Cancelar 80×44, «Autorizar regalo» 129×44, disabled). Cancelled; the line is unchanged. Ctrl+K: no bulk product exists (the live-bulk QA product was deleted), so I checked a normal row: «Croqueta Diamond… $1,689.00 · 11 disponibles · Agregar a la venta Ctrl↵». Closed my tab with «Cerrar y descartar» → `DELETE 204`. | `01-pos-sale-1440`, `01b`, `01c`, `01d`, `01e`, `01f-regalar-dialog-1440`, `01g-ctrlk-croqueta-1440`, `01h`, `01i-close-draft-dialog-1440`, `01j`; 390: `03-pos-sale-390`, `03b-cart-390`, `03c-regalar-390`; dark: `02-pos-sale-dark`, `02b-regalar-dark`, `02c-assign-barcode-dark`, `02d-ctrlk-dark` |
| 2 | Sale detail | PASS | A-202612-000035: «Regalo · Autorizó: Manager Centro», «Regalo −$149.00», history «Autorizó regalo · Plato…». A-202612-000034 (looked at only): «Sin precio · Autorizó: Manager Centro · Motivo: autorizado.», history «Autorizó vender sin precio…». The menu shows Recibo A4 / Recibo ticket / Asignar vendedor / Cancelar venta… (nothing was clicked). | `11-sale-035-1440`, `12-sale-034-1440`, `12b-sale-034-menu-1440` |
| 3 | Products | PASS | «Arnés Acolchado para Paseo» › Presentaciones: in the axes editor, rename/up/down/remove are 44×44, the new-axis input is 44, «Agregar eje» is 44 and the suggestion chips are 44. Variants read «Hereda del producto ($389.00)». The price lists Empleados/Mayoreo/Veterinarias show «Sin precio propio: usa PUBLICO ($389.00)» (placeholder, empty value). `/pos/products/barcodes`: focus starts on «Código escaneado». After scrolling 1500px the field stays pinned at y=105. | `20`, `21-arnes-presentaciones-1440`, `21b-arnes-axes-1440`, `21c-arnes-pricelists-1440`, `22-barcodes-1440`, `22b-barcodes-scrolled-1440` |
| 4 | Procurement (*) | PASS (1 medium defect, M1) | Orders list, 15 orders. In the «juguetes de temporada» slideover, units read «48 unidades», «18 unidades», «Recibido 20 · Pendiente 28», «Cerrado sin recibir 18». «Cerrar con faltante…» reads «28 unidades ≈ $1,117.20 sin imp.», with the reason required and «Sí, cerrar orden» disabled. I cancelled it; the slideover stays open and focus returns to «Más acciones de la orden». Receipts: C2, C4 and C5 read «Revertida · sin adeudo» and C6 reads «Revertida · pagada (reclamar reembolso)», but that badge is cut at 1440 (M1). Receiving settings in dark: «La próxima recepción será la C7», closed without saving. | `30-po-list-1440`, `31-po-juguetes-slideover-1440`, `31b-po-menu-1440`, `31c-po-close-shortfall-1440`, `31d-po-after-cancel-1440`, `32-receipts-list-1440`; dark: `33-po-list-dark`, `33b-po-slideover-dark`, `34-receipts-dark`, `35-receiving-settings-dark`; 390: `36-po-list-390`, `36b-po-slideover-390`, `36c-po-close-shortfall-390`, `37-receipts-390` |
| 5 | Transfers (*) | PASS (1 medium defect, M2) | Centro shows Enviados 4 · Por recibir 1 · Todos 5, and each tab's rows match its count. Norte shows the mirror: Enviados 1 · Por recibir 4 · Todos 5. In Centro, the closed T1 «Sucursal Norte → Sucursal Centro» has a «Se guardó en Sucursal Centro» column. The outgoing T1 (Centro → Norte) has the badge overlap (M2). The new-draft panel opens on «Envías a» and closes without saving (no POST). In the kardex of «Croqueta Diamond…», «Ver T1» opens `?traspaso=76f7882a…`, the right transfer. | `40-transfers-centro-1440`, `40b`, `41-transfer-T1-in-1440`, `41b-transfer-T1-out-1440`, `42-transfer-new-panel-1440`, `42b`, `43-diamond-inventory-1440`, `44-kardex-ver-traspaso-1440`, `45-transfers-norte-1440`; 390: `46-transfers-390`, `46b-transfer-T1-out-390`, `46c-transfer-new-390`; dark: `47-transfers-dark`, `47b-transfer-T1-out-dark` |
| 6 | Customers / POS settings | PASS | «QA Crédito Prueba» shows the «Crédito» card: «Sin crédito · Debe $0.00 · Nota…». «Jorge Salinas Rangel» shows «Sin límite de crédito (de la sucursal) · Debe $258.00 · Plazo: 15 días (de la sucursal)». POS settings: the manager authorization, inventory (stock deduction mode plus «Stock apartado» Bloquear/Permitir con PIN) and «Crédito a clientes» cards all render. Each Guardar is disabled while nothing changed. Nothing saved. | `50-customer-credit-1440`, `50b-customer-debt-1440`, `51-pos-settings-1440` |
| 7 | Inventory panel | PASS | No product has reserved stock now. «Croqueta Diamond…» reads «Existencias · Total 11». The kardex shows «Entrada por traspaso · Ver T1 +1 → 11», then the T5 and T2 exits, then «Apertura +12». | `43-diamond-inventory-1440` |
| 8 | Promotions | PASS | «Nueva promoción» opens the type picker. «Descuento en productos» opens `/pos/promociones/crear/PRODUCT_DISCOUNT`. «Volver a promociones» returns without a prompt and without a write. | `60-promotions-1440`, `61-promo-new-1440`, `62-promo-form-1440` |
| 9 | Sidebar / breadcrumbs | PASS | «Inventario» › «Traspasos» sits before «Compras» › Proveedores / Órdenes de compra / Recepciones. All groups start closed (`useSidebar.ts:186`, S6, intended; the registry's `defaultOpen` is ignored on purpose). Breadcrumbs: Inventario › Traspasos, Compras › Órdenes de compra / Proveedores / Recepciones, POS › Ventas / Productos / Clientes / Promociones, Configuración › Punto de venta. | `70-sidebar-1440`, `70b-sidebar-fresh-1440` |

Checks that could not run on current data:
- The reserved-stock note on the catalog card: no product has a reservation now.
- Kg in Ctrl+K and «grams shown for kg»: no bulk product exists.

Both checks need a fixture. I did not create one because the data rules say to keep writes to a minimum.

## Defects found

None comes from the merge. For each one I checked that the cause already exists on its source branch.

### Medium

**M1. At 1440, the C6 receipt badge is cut to «Revertida · pagada (reclam…».** The action the user needs («reclamar reembolso») is the part that gets hidden. There is no tooltip. At 390 the card shows the full text (`32-receipts-list-1440` vs `37-receipts-390`).
- Cause:
  - `src/features/procurement/receipts/components/ReceiptList.vue:28`: the «Pago» column is `size: 224`.
  - `houndfe-ui.css:1469`: inside a table cell, the badge becomes `inline-block; max-width:100%; overflow:hidden; text-overflow:ellipsis`.
  - The label comes from `receipt-payment-state.ts:32`.
  - The ellipsis rule also exists on `feat/po-receiving`, so the defect predates the merge. It contradicts the comment at `houndfe-ui.css:253`: «A status badge is never cut by an ellipsis».
- Fix: give the badge a short label and move the instruction into the detail. Options:
  - label «Reembolso por reclamar», with `detail` keeping «Pagada $83.52 · reclama el reembolso al proveedor»;
  - or widen the «Pago» column to `size: 288`.
  - Also pass `title` to `StatusBadge` whenever the label can be cut.

**M2. Transfer result: the «Faltó 1 · devuelto a su stock» badge overflows into the «Se guardó en» column.** The badge and its reason note overlap «Alimento en hojuelas Tetra T…», in light and in dark (`41b-transfer-T1-out-1440`, `47b-transfer-T1-out-dark`).
- Cause: `src/features/inventory-transfers/styles/transfers.css:102`. With the destination column showing, the grid is `minmax(0,1fr) 84px 84px 176px 220px 200px`. The result column is 176px and the badge is about 192px.
- Fix: widen the result column to 216px and shrink «Avisos» to 160px. Or let the badge wrap in that cell: `.tr-row.is-result .hf-status-badge { white-space: normal; height: auto; }`.

**M3. A line that arrived as 0 still shows a product under «Se guardó en».** On T1 Centro → Norte, «Alimento en hojuelas…» was sent 1 and received 0, and «Se guardó en Sucursal Norte» names that product. Nothing was stored there.
- Cause: `TransferResult.vue:31-32`. `savedIn()` returns `destinationProductName` whenever the backend sends it. It falls back to «No llegó» only when that name is missing, even if the line carries `NOT_RECEIVED` or arrived as 0. «Avisos» drops `NOT_RECEIVED` whenever the column shows, so the line shows no warning at all.
- Fix: when `(line.receivedQuantity ?? 0) === 0`, show «No llegó» (muted) in that column.

### Low
- **L1. The «Completo» result badge stretches to the full cell width (152px).** Cause: `TransferResult.vue` reuses `.rc-cell { display:grid }` from `procurement/receipts/styles/receipt-checklist.css:68`, so grid stretch widens the badge. Fix: add `.rc-cell > .hf-status-badge { justify-self: start; }` (`41-transfer-T1-in-1440`).
- **L2. «Se guardó en» repeats the product name, cut short, when the destination product is the same product.** The column adds no information. Fix: show «Mismo producto» (muted) when `destinationProductId === productId`, and the full name only when it differs.
- **L3. The variant badge reads «1 variantes»** (catalog card «Collar ajustable Ruffwear Front Range»). Cause: `src/features/POS/sales/components/ProductSearchResultItem.vue:166` hard-codes the plural. Fix: `{{ n }} {{ n === 1 ? 'variante' : 'variantes' }}`.
- **L4. The transfer «Por recibir» tab counts closed and cancelled transfers** (Norte shows «Por recibir 4» with nothing pending). The number reads like a to-do count. Fix: either count only `SENT` transfers in the badge, or rename the tabs «Recibidos de otras / Enviados a otras» and keep the pending count on «Atorados en «Enviado»».
- **L5. The same folio «T1» appears twice in each branch list:** the branch's own T1 and the other branch's T1. Fix: show the sender branch code with an inbound folio (for example «T1 · Norte»), or prefix folios per branch.
- **L6. «Enviar» in the new-transfer panel is enabled with no destination and 0 products** (`42`, `46c`). Fix: disable it with a reason, or validate inline on click (the TR rule: errors in `--hf-danger` under the field).
- **L7. English accessible name «Show popup»** on the trigger of the POS price-list combobox and on the «Stock en catálogo» select (Nuxt UI default). Fix: pass a Spanish `aria-label` through the trailing-icon slot props, for example «Abrir lista de precios».
- **L8. Small targets I saw outside the starred flows:**
  - Kardex «Ver T1» and the receipt links «C4» (22px wide);
  - sale detail «Volver» 28×28 and «Editar referencia» 24×24;
  - promotion form «Volver a promociones» 28×28 and «Crear promoción» / «Nueva promoción» / «Columnas» 32px high (other list pages use 44);
  - photo actions 32×32 on the product page.

  These predate the overnight work.

### Copy and notes (no change needed, or owner decision)
- `«Aprobó»` appears only in the chatbot request history (`chatbot/requests/utils/detail-format.ts:126,130`: «Aprobó la zona», «Aprobó el cobro de envío»). Those entries approve a request; they are not a manager authorization, so they don't break the «Autorizó» rule. I saw no «Aprobó» on any sale, gift or zero-price line.
- POS settings, inventory card: «El inventario baja al cobrar… Así funciona hoy.» After this setting ships, «Así funciona hoy» will read wrong. Suggest removing it.
- In the 1440 dark Ctrl+K footer, «Esc cerrar» wraps to a second line (`02d-ctrlk-dark`). This is cosmetic.
- When scrolled, the barcode loader keeps the field pinned but the highlighted «Siguiente escaneo» row scrolls away (`22b`). Suggest repeating the target product name in the pinned bar.

## System design check and proposed additions
- The two design files disagree on segmented controls:
  - `docs/design-system.md:444` says «Segmented control: 44px, selected segment `--hf-active-soft` … and a check icon».
  - `design/system.md:163,196,234` says the height follows the form control: 34px segments from md, 44px in procurement.
  - The app follows `design/system.md`: POS settings and product cost use 34px segments, procurement uses 44px.

  Proposal: update `docs/design-system.md:444` to point to the consolidated rule.
- Proposal: add a rule to `design/system.md` §«Segmented control» / badges: «A status badge in a table cell never hides its action words. If the label can exceed the column, the column grows or the label is shortened; an ellipsis is allowed only on informational suffixes and always with `title`.» This covers M1 and M2.
- Proposal: add a rule to the TR patterns: «A result column shows where stock went only when it went somewhere; a 0-received line reads «No llegó»; the same product reads «Mismo producto».» This covers M3 and L2.

## Console errors
- **None from the app** on any screen, viewport or theme.
- `logs/console.log` holds 3 network errors, all caused by my own `L.api` probes, not by the UI:
  - `GET /products?limit=200` → 400 (the limit is too high);
  - `GET /sales/pos-catalog?limit=200` → 400;
  - `GET /sales/drafts/7b0b9ff3…` → 404, the check that my draft was deleted.

## Writes made (all undone)

| # | Write | Id | Undone by | Verified |
|---|-------|----|-----------|----------|
| W1 | `POST /sales/drafts` 201 (Venta 6, from the tab bar «Nueva venta») | `7b0b9ff3-091a-4e73-b69d-f6f00a3d2aed` | Closing that exact tab with «Cerrar y descartar» → `DELETE /sales/drafts/7b0b9ff3… 204`. I confirmed the tab ↔ id link in `localStorage hf-pos-sale-tab-numbers` (`7b0b9ff3…: 6`) before closing. | `GET /sales/drafts/7b0b9ff3…` → 404 |
| W1a | `POST /sales/drafts/7b0b9ff3…/items` 200 (Arena Sanitaria Aglomerante 10 kg × 1, line `e6eb3cc5…`) | inside W1 | Removed with the W1 draft | same |

The 5 drafts that existed before this session were never touched: `9da07727`, `a5b2d86b`, `6188c0cd`, `b9b3665b`, `06d4e33b`. They are still listed by `GET /sales/drafts` after W1 was undone.

There were no other POST, PATCH, PUT or DELETE calls besides auth (login, select-tenant, refresh); see `logs/net.log`. All the cancelled flows sent nothing: barcode assignment, gift approval, close with shortfall, new transfer, receiving settings, new promotion.
