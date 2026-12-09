# Live audit: reserved stock (handoff 70) and customer credit (handoff 72)

- Date: 2026-12-09, 05:20–05:42 local (11:20–11:42 UTC).
- Worktree `customer-credit`, branch `feat/customer-credit`. HEAD is `e62ce28b`, a docs-only commit on top of `0e2faf2b`, so the app code is `0e2faf2b`.
- Preview: http://127.0.0.1:4176, against dev http://localhost:3003. User manager@houndfe.com, branch «Sucursal Centro».
- Tooling: headless Chromium driven by `@playwright/test` from the worktree.
  - Scripts: `scripts/server.mjs` (long-lived driver on 127.0.0.1:9377), `scripts/do.mjs` (step client) and `scripts/lib.mjs` (helpers and network logger).
  - The PIN was passed through an environment variable and never written to a file. The logger masks every `"pin"` value and flags any response body that contains the PIN. **No response contained it** (`pin-leaks.log` was never created).
- Viewports: 1440×900 light for every flow; 390×844 light and 1440×900 dark for the main screens.
- Screenshots: `odd/audit/live-reserved-credit/shots/`. Prefixes: `7x`/`8x` = 390px, `9x` = dark.

## 1. Flows: results

| # | Check | Result | Evidence |
|---|---|---|---|
| 1.1 | Stock card: «Al entregar» + «Permitir con PIN de gerente», save | PASS | `03`, `04` |
| 1.2 | Credit card: over-limit «Pedir PIN de gerente», overdue «Avisar», save | PASS | `05`, `06` |
| 1.3 | PUT bodies | PASS (each card sends only the fields it owns) | below |
| 2.1 | Deferred sale («Pasar a pedido», store pickup) reserves stock | PASS | `17`–`21`; folio A-202612-000036 |
| 2.2 | Product detail and inventory show «2 · 2 apartados» and the breakdown | PASS on data; FAIL on layout (H2, M1) | `22`, `24`, `74`, `92` |
| 2.3 | Kardex «Apartado por venta» | PASS | `24` |
| 2.4 | Counter sale over the available stock → 409 + PIN → charge | PARTIAL: fully reserved item can't be added (H1); partially reserved item PASS | `25`, `26`, `29`–`32` |
| 2.5 | Deferred sale shows «Falta stock» | PASS in the list, on the line and in the inventory card; missing in the header (M3) | `33`, `37` |
| 2.6 | «Con faltante de stock» filter | PASS (`GET /sales?…&hasStockShortage=true`, 1 row) | `34`–`36` |
| 2.7 | «Volver a apartar» with 0 available | PASS (409 SALE_STOCK_SHORTAGE, clear inline message, nothing changes) | `38`, `93` |
| 2.8 | (extra) «Entregar pedido» on a sale with a shortage | PASS (409, message inside the dialog) | `39`, `40` |
| 3.1 | Create «QA Crédito Prueba» and set its credit: $100.00, 10 days, note | PASS; the PATCH body is diff-only | `42`–`48` |
| 3.2 | POS: «Crédito disponible: $100.00 de $100.00 (vence a 10 días)» | PASS (exact text) | `52` |
| 3.3 | Credit sale over $100 → CREDIT_LIMIT_EXCEEDED → PIN → charge | PASS; folio A-202612-000039 | `53`, `54`, `56` |
| 3.4 | Due date and its origin | PASS: «Si no eliges fecha, vence a 10 días (plazo del cliente).»; stored dueDate 2026-12-19 = cobro + 10 days. The sale detail never shows it (M10) | `53`, `57` |
| 3.5 | One wrong PIN on the credit approval | PASS: `approvalTarget: "CREDIT_LIMIT"`; the error shows in the credit dialog, which stays open; PIN cleared and focused. The message doesn't name the approver and isn't wired for a11y (M7). The right PIN then charged | `55`, `56` |
| 4 | «Mi perfil › PIN de autorización» with the generic copy (prices, reserved stock, credit) | PASS | `60` |
| — | PIN never visible after the request (toasts, DOM, responses) | PASS | DOM scanned after both approvals |

### Network evidence (PIN masked)

```
PUT /tenants/ced6…/pos-settings  (stock card)
>> {"manualPriceManagerApprovalPercent":null,"stockDeductionMode":"AT_DELIVERY","reservedStockPolicy":"ALLOW_WITH_PIN"}
PUT /tenants/ced6…/pos-settings  (credit card)
>> {"manualPriceManagerApprovalPercent":null,"defaultCreditLimitCents":null,"defaultCreditDays":15,"creditOverLimitPolicy":"ALLOW_WITH_PIN","creditOverduePolicy":"WARN","creditRemindersEnabled":false,"creditReminderOffsetsDays":[-3,0,7]}

GET /sales/1cb4…  → stockMode AT_DELIVERY, items[0] {quantity 2, reservedQuantity 2, stockShortageQuantity 0}
GET /products/3c84… (Rascador) → quantity 0, stockOnHand 2, reserved {total 2, backorders 0, deferredSales 2}

POST /sales/drafts/5b64…/items → 200 + stockWarning (toast «Solo hay 1 disponible; 1 está apartado para ventas por entregar…»)
POST /sales/drafts/5b64…/charge → 409 {"error":"STOCK_RESERVED_FOR_DEFERRED_SALE","available":1,"reservedForDeferredSales":1,"pinOverrideAllowed":true}
GET  /pos-settings/approvers?purpose=RESERVED_STOCK → 200
POST /sales/drafts/5b64…/charge
>> {"method":"card_debit","amountCents":309800,…,"reservedStockApproval":{"approverUserId":"3864…","pin":"***"}}
<< 201 folio A-202612-000038 (no PIN in the response)
Kardex (Cama): SALE_RESERVE −1 A-…037 → SALE_RELEASE +1 A-…037 → SALE −2 A-…038   (matches §8.2)
GET /sales/fd9e… → hasStockShortage true, items[0] {reservedQuantity 0, stockShortageQuantity 1}
POST /sales/fd9e…/stock/re-reserve → 409 SALE_STOCK_SHORTAGE details [{missing 1, available 0}]
POST /sales/fd9e…/handover        → 409 SALE_STOCK_SHORTAGE (same)

PATCH /customers/e0c6…
>> {"creditLimitCents":10000,"creditDays":10,"creditNote":"Cliente QA: paga los viernes"}
POST /sales/drafts/96ca…/charge >> {"payments":[]}
<< 422 {"error":"CREDIT_LIMIT_EXCEEDED","limitCents":10000,"openDebtCents":0,"requestedCents":18900,"availableCents":10000,"pinOverrideAllowed":true}
GET  /pos-settings/approvers?purpose=CREDIT_LIMIT → 200
POST … >> {"payments":[],"creditApproval":{"approverUserId":"3864…","pin":"***"}}   (deliberate wrong PIN)
<< 422 {"error":"APPROVAL_PIN_INVALID","remainingAttempts":4,"approvalTarget":"CREDIT_LIMIT"}
POST … (right PIN) << 201 folio A-202612-000039, debtCents 18900; GET dueDate 2026-12-19T11:33:34Z
```

Note on the credit switch: «QA Crédito Prueba» was created with `creditEnabled: null` (it follows the branch, which allows credit). So the switch was already «Sí». Turning it off and on again correctly sent nothing, and the PATCH carried only the three changed fields. Disabling it at cleanup sent exactly `{"creditEnabled":false}`.

## 2. UX/UI findings

**Counts: 3 HIGH, 11 MEDIUM, 13 LOW.**

### HIGH

- **H1 — The POS catalog blocks selling reserved stock even under «Permitir con PIN».**
  - What happens: a product with 0 available and 2 held by a deferred sale shows «Agotado» with a disabled button (`25`). The POS product detail says «Stock 0 unidades», with no mention of the reservation (`26`). The cause is `ProductSearchResultItem.vue:78`: `isSoldOut` reads only `quantity`, and `reservedUnits` reads only `reservedForBackorders`.
  - Impact: under ALLOW_WITH_PIN, the PIN path of §8.1/§8.2 can't be reached for a fully reserved product, which is exactly the CEDIS case. The flow only worked with a partially reserved product (Cama ortopédica, 1 available + 1 reserved).
  - Fix: read `reserved.deferredSales` from the pos-catalog stock block.
    - When it is > 0, show «0 disponibles · 2 apartados» in warning tone instead of «Agotado».
    - Keep «Agregar» enabled. The backend accepts the line with `stockWarning`, and the charge then asks for the PIN (or explains the block under BLOCK).
    - Apply the same reading in the POS product detail.
- **H2 — The inventory tab hides the main stock reading.**
  - What happens: in «Existencias del producto» the Existencias column is 128 px and its 216 px content is right-aligned. So «2 · 2 apartados» sits under the «Ajustar» cell, and only «Disponible 0 · 2 en ve…» shows (`24`, dark `92`). On a 390 px phone the product name is cut to «R…» (`74`).
  - Fix: declare `size: 240` (and `minSize`) on the stock column, or stack both lines inside the cell with an ellipsis. On phones put the name on its own line, with the figures and «Ajustar» below it.
- **H3 — Segmented controls truncate the selected value at 390 px.**
  - What happens: «Pedir PIN de gerente» shows as «Pedir Pl…», and «Permitir con PIN de gerente» shows as «Permitir con PIN de…» (`71`, `72`). The selected option can't be read on a phone.
  - Fix:
    - Use the same short label «Pedir PIN» in both credit groups.
    - Below `sm`, render 4-option groups as a 2×2 grid or as `HfRadioCards`. system.md allows segmented controls only for 2–4 *short* options.
    - For the stock policy use «Permitir con PIN», and keep «de gerente» in the description.

### MEDIUM

- **M1** — The product summary aside wraps «apartados» mid-word («apartado / s») in the Costo/Margen/Stock grid at 1440 px (`22`, `92`). Fix: put «2 apartados» on its own 12 px warning line under the figure, with `overflow-wrap: normal`, or let Stock span the row.
- **M2** — The pickup summary says «Recoger en tienda: el inventario se descuenta al crear el pedido…» while the branch is AT_DELIVERY, where it reserves (`17`). Fix: base the copy on `stockDeductionMode`. For AT_DELIVERY: «El stock se aparta al cobrar y sale del inventario cuando el cliente recoge.»
- **M3** — The sale detail header shows only «No entregada · Pagada». Handoff §8.3 asks for the «Falta stock» badge in the row **and** in the header (`37`). Fix: add the warning StatusBadge to the header meta.
- **M4** — With a shortage, «Entregar pedido» stays the solid primary while the inventory card says «No se puede entregar hasta volver a apartarlas». Pressing it ends in a 409 (`37`, `40`). Fix: while `hasStockShortage`, make «Volver a apartar» the primary. Either keep Entregar as an outline button, or disable it and explain why in an issue checklist (system.md: the checklist is the only explanation of a disabled primary).
- **M5** — The reserved-stock warning on add is only a toast. It covers the total and «Cobrar» for about 5 s, and the cart line keeps no marker (`29`). Fix: add a persistent inline notice on the line (warning, 14 px icon): «1 disponible · 1 apartado para ventas por entregar».
- **M6** — Some buttons are under 44 px:
  - footers of the approval dialogs on desktop (32 px, `30`, `54`, `96`);
  - footer of the charge sheet, including «Confirmar cobro» on phones (32 px, `86`);
  - «Guardar» on the POS settings cards (32 px);
  - «Volver a apartar» (28 px), «Ajustar» (28 px) and the dialog ✕ on phones (28 px).

  Fix: use `size="lg"` / `.hf-primary-control` (44 px). The phone PIN dialog already does it right (48 px, `87`).
- **M7** — The error messages are not announced:
  - The wrong-PIN error isn't wired to the field: `aria-invalid="false"`, no `aria-describedby`, no live region.
  - The «Volver a apartar» inline error has no `role="alert"`.

  Fix: set `aria-invalid="true"` and `aria-describedby` on the PIN input, and add `role="alert"` to both messages. Also name the approver: «PIN de Manager Centro incorrecto. Quedan 4 intentos…».
- **M8** — Both approval dialogs open with focus on ✕ «Cerrar», although the approver is preselected. Fix: autofocus the PIN input when an approver is selected.
- **M9** — The credit switch on the customer reads «Sí» while its description says «Apagado, el cliente solo puede llevarse ventas pagadas completas.» (`44`). It reads as a contradiction, and «Sí/No» breaks the `HfSwitchRow` state words «Activado/Desactivado». Fix: description «Si lo apagas, solo puede llevarse ventas pagadas completas.»; state words «Activado/Desactivado».
- **M10** — The credit sale detail never shows its due date (19 dic) nor that a manager authorized going over the limit (`57`). Fix: add «Vence 19 dic 2026 · plazo del cliente (10 días)» next to Deuda. Add a history event «Autorizado por Manager Centro (límite de crédito)» once the backend exposes the audit.
- **M11** — In dark mode the selected segment is #192332 on a #202e43 track (about 1.1:1), with a #354459 border (about 1.4:1). The selection relies on text brightness and weight only (`90`, `91`, `94`). Fix: in dark, give the selected segment `--hf-active-soft` with `--hf-active` text, or a 1px `--hf-field-border` ring (≥3:1). This is also a system.md gap (§3).

### LOW

- **L1** — The customer credit card shows «Sin límite de crédito · Plazo: 15 días» without «(de la sucursal)» (handoff §11, `43`). Fix: append it when `source` is BRANCH, and after the plazo when `creditDays` is null.
- **L2** — Over the limit, the customer card and the POS read «Crédito disponible: $0.00 de $100.00» while the customer owes $189.00. Nothing says the limit was exceeded (`58`, `85`). Fix: add a warning line «Pasó su límite por $89.00».
- **L3** — The credit PIN dialog body ends with «…esta venta $189.00). Autorizar con PIN de gerente». That is the handoff's suggested title pasted in without punctuation. Fix: «El cliente supera su límite de crédito: disponible $100.00, esta venta $189.00.»
- **L4** — POS settings:
  - The labels differ: «Pedir PIN de gerente» vs «Pedir PIN».
  - The approver-permission note sits under the overdue group although it covers both groups.
  - «Días del recordatorio» stays editable while reminders are off.

  Fix: unify the labels, move the note under both groups, and dim the offsets field with a reason while reminders are off.
- **L5** — After selling reserved stock there is no feedback about the affected order. The handoff suggests «Se tomaron 1 unidad del pedido A-… (queda con faltante)», but the charge response doesn't carry that data. Fix: the backend adds `reservedStockTaken[{saleId, folio, quantity}]` to the 201, and the FE shows a toast with a link.
- **L6** — The customer picker's ✕ button has an empty accessible name. Fix: `aria-label="Cerrar"`.
- **L7** — The handover dialog says «Venta #37». Everywhere else it is «A-202612-000037» (`39`). Fix: use the folio.
- **L8** — The inventory tab shows four figures, «En almacén / Apartados / Disponible / Vendible», where the handoff defines three. Here Disponible = Vendible = 0 (`24`). Fix: hide «Vendible» unless it differs (expired lots), and explain it when it shows.
- **L9** — «Nuevo cliente» has no credit section, so credit can only be set after creation (`42`). The handoff allows creating a customer with credit. Fix (optional): an optional «Crédito» group in the form.
- **L10** — On phones the footer of the credit inline edit uses auto-width buttons aligned right (`79`). Fix: equal 44 px columns, per the `HfSaveBar` phone rule.
- **L11** — The sale detail has an empty band of about 64 px between the header and the first card at 1440 px (`37`). Fix: drop the empty slot (step strip) or fill it.
- **L12** (backend) — Cancelling A-037 returned `restockedItems: [{quantity: 1}]` for a line that had 0 reserved and 1 short. The stock itself stayed correct (0). Fix: report only what was actually released.
- **L13** — «Si no eliges fecha, vence a 15 días» also shows in a pickup charge that is paid in full and leaves no debt (`19`). Fix: show it only when «Deuda a generar» > 0.

Seen but not counted, because they predate these features:
- the sales list cuts the folio to «A-202612-0…» at the default width;
- «No entregada» uses the danger tone for a pending state, which system.md reserves for errors and destructive actions.

## 3. design/system.md gaps (expansion proposals)

1. **HfSegmented**:
   - Define its height: today it measures 34–40 px on desktop and 44 px on phones.
   - Add a label-length rule: at 390 px every option ≤ about 12 characters; otherwise use radio cards or a 2×2 grid.
   - Add a dark rule: the selected indicator needs ≥3:1 against the track (M11).
2. **Manager approval (PIN) dialog**: it is not documented, though four features now use it (prices, $0.00, reserved stock, credit). Proposed rule:
   - Layout: title + one-line reason; a context panel (warning tone) with the figures; «Quién autoriza» as `HfSelectableRows`, where approvers without a PIN are disabled with «Sin PIN»; the PIN field (password, numeric, 4–6 digits); footer «Cancelar» outline + «Autorizar y …» primary, 44 px.
   - Focus starts on the PIN field.
   - A wrong PIN keeps the dialog open, clears the field, sets `aria-invalid` and a `role=alert` message naming the approver and the remaining attempts. The lock shows `unlockAt`.
   - The PIN is never shown or logged.
3. **Dialog footers**: ConfirmModal sets 44 px only on phones, and desktop dialogs use 32 px. Decide one rule, either 44 px everywhere (`--hf-control-height`) or 36 px on desktop, and apply it to the charge sheet too.
4. **Stock reading pattern** «N · M apartados» + breakdown: specify the stacked layout (figure, then the reserved count in 12 px warning, then a muted breakdown line), the minimum column width (240 px) and its placement in the aside grid, tables and the POS card (H1, H2, M1).
5. **Line-level persistent warnings** (cart, sale lines): when a toast is enough and when a persistent inline notice is required. Proposal: anything that changes what happens at the charge is persistent.
6. **Shortage marker**: generalize the existing `Falta` marker into «Falta stock». Badge in the list row and the detail header; «Falta: N» on the line; the inventory card owns the fix action («Volver a apartar» as the primary while the shortage lasts).
7. **Switch state words**: system.md says «Activado/Desactivado», but the credit switch uses «Sí/No». Confirm one vocabulary, and require the description to explain the change rather than the current state.
8. **Inline action error inside a card** (the re-reserve error): currently ad hoc. Document it as the `data-tone="warning"` panel with `role="alert"`, under the button that caused it.

## 4. Cleanup

| Item | Done | Verification |
|---|---|---|
| POS settings of Sucursal Centro restored through the UI | Yes | GET returns `AT_SALE / BLOCK / 15 / null / WARN / OFF / false / [-3,0,7]`, manual % null (updatedAt 2026-12-09T11:39:32.783Z) |
| Deferred sale A-202612-000036 (Rascador ×2) | Cancelled | Rascador back to 2 on hand / 2 available / 0 reserved |
| Deferred sale A-202612-000037 (Cama ×1, shortage) | Cancelled | `hasStockShortage: false` |
| Counter sale A-202612-000038 (Cama ×2, PIN override) | Cancelled | Cama back to 2 on hand / 2 available |
| Credit sale A-202612-000039 (QA customer, $189 on credit) | Cancelled | Customer openDebt 0 |
| Customer «QA Crédito Prueba» (id e0c65566-ec14-49d0-a269-6cf90c290751) | Credit disabled (`creditEnabled: false`), **not deleted** | Card shows «Sin crédito». Deleting is irreversible and would reassign the cancelled sale to «Público en general», so it is left for the owner to decide |
| Throw-away drafts opened for the 390 px and dark-mode PIN dialogs | Discarded («Cerrar y descartar») | Only 422s were sent; no PIN was entered there |

Not cleaned (needs a human or a financial action):
- Cancelling the three card-paid sales created **pending refunds** in «Reembolsos»: A-202612-000036 ($1,198.00), A-202612-000037 ($1,499.00) and A-202612-000038 ($3,098.00). They are test charges; resolve or discard them in «Reembolsos».
- The customer «QA Crédito Prueba» still exists, with credit disabled and its own limit $100 / 10 days and note stored.
- The approver failed-attempt counter: the deliberate wrong PIN left `remainingAttempts: 4`. The right PIN that followed went through; the counter was not read back.
- Other users' POS drafts already open in «Venta 1–10» were not touched.
