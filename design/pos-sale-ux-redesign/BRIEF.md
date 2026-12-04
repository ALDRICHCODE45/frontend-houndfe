# Brief: POS · Venta y Pasar a pedido — rediseño

## Origen
`odd/tasks/pos-sale-ux-redesign.md` T3 (S1–S9, L1 is the owner's full request). Inputs:
- `odd/evidence/pos-sale-ux/audit.md` (T1, hands-on audit; the «#N» numbers below are its Top 10). Screenshots are in `odd/evidence/pos-sale-ux/shots/`.
- `odd/evidence/pos-sale-ux/research.md` (T2, §1–§9).
- `odd/evidence/pos-sale-ux/backend-diagnosis.md`, «Proposed contract» (handoff 43, owner approved). The discount board uses only those fields.
- `design/system.md`: tokens and components only. No radios or checkboxes for choices, no native select or date, choice cards on `--hf-border`, one primary action per view.
- Owner rule: «nunca me han gustado los botones texto». Every primary and secondary action has an icon plus a label inside a bordered button. Icon-only buttons have a tooltip and an accessible name.

## Hardest case
Desktop 1366 × 768 with a full cart: 10 lines, 12 units, a registered customer (Bruno Hernández, pets Toby and Nala), one product promotion and the order promotion «Regalo de bienvenida para clientes registrados · 5 %» −$98.30. Each direction board has notes for 1920 and 3440.

## Problems → decisions

| Spec | Problem (evidence) | Decision | Boards |
|---|---|---|---|
| S1 | At 1366 the shell eats the screen (page title plus tabs take 192 px, the cart heading plus band take 186 px). At 3440 there are 650 px empty gutters on each side (audit S1). | On POS: no «Nueva venta» title, sale tabs in the top bar, and the sidebar collapses to a 64 px rail below 1600 px. Panes run edge to edge (no outer cards). No max-width: extra width goes to catalog columns or a third «Contexto» pane, never to gutters. | 01, 02, 03 |
| S2 | **#1** At 1366 × 768 the cart lines area is **0 px** with 10 lines. A row is 147–193 px. | A: 48 px rows (qty · name · «2 × $89.00» · pet · promo · total). The row expands in place for qty, pet, price, note and remove. All 10 lines fit (480 of 508 px), with the total and «Cobrar» pinned. B: 44 px editable table rows. C: 40 px receipt rows plus a side detail panel. On phones (390): 9 lines visible in the sheet (today 0). | 01, 02, 03, 08 |
| S3 | 8 one-row chips overflow even at 1920. Selection is shown by color only. The count stays «103» with 0 results (audit S3). | Search first (the owner likes it). «Categoría» opens a listbox with counts and search (not a native select). It is followed by 3 frequent categories and «Con existencias» as toggle chips (`aria-pressed` + check). «Limpiar» shows only when filters are active. The count reads «14 de 103» and is announced. A no-match EmptyState keeps the query. | 01, 06 |
| S4 | On phones the chips are clipped, there is no scroll affordance and the scrollbar is hidden (audit S4). | «Filtros (n)» comes first and is always visible. The last chip is clipped, with an edge fade and an arrow. «Filtros» opens a full bottom sheet with every category as single-choice chips, plus «Solo con existencias» as a switch row. | 06 |
| S5 | The cart header takes 186 px: title, subtitle, a grey band with «Pasar a cotización», «Pasar a pedido» and the «Lista» select. ⋯ holds a single item. The conversions stay enabled when the cart is empty (audit S5). | A: one header row with the customer (tap to change), the price list chip, «Pedido» (truck icon + label) and ⋯ («Pasar a cotización…», «Descuento a toda la venta…», «Nota de la venta», «Vaciar venta…» in red). B: «Venta en mostrador \| Pedido con entrega» segmented control. C: «Cotizar» and «Pasar a pedido» next to «Cobrar». | 01, 02, 03 |
| S6 | **#4** «Descuentos» is a plain span with no reason, no line badge, no toast, and it disappears in the order summary. **#5** The discount stays after removing the customer. **#7** A phantom −$1.00. | Built only with the handoff 43 fields. A line badge shows `appliedPromotion.title` plus `discountCents`, with the line total struck above the new one. «Descuentos · 2 promociones» is a button that expands to one row per promotion, including the order row `discountTitle · discountValue` (5 % or $150.00) with `discountAmountCents` (it is not spread over the lines). «Otros descuentos» appears only when `unattributedDiscountCents` > 0. A toast on assigning the customer (before/after diff), and another on removing them (backend now recalculates and returns the list to PUBLICO). The same breakdown appears in the order summary. | 04 (+ 01–03) |
| S7 | **#8** Ctrl K opens the global palette, never the product search. Two hints compete. | Remove the catalog «CTRL K» hint and its handler (owner: «si no sirve hay que quitarlo»). Search is focused on entry and takes focus back after every add or scan. Esc clears it. Alternative shown but not recommended: «/» with a visible hint. | 06 |
| S8 | Radios (DS violation), three nested cards, and $0.00 lists offered as normal choices (**#6**). No difference, no reason. Focus is lost on Esc. | «Lista de precios \| Precio manual» segmented control. Full-row selectable list: name, «Actual» tag, price and difference «−$110.00 · −8.8 %». Selection shows a tint + border + check on the right, distinct from focus. Lists without a price are disabled with «Sin precio en esta lista» and «—». Manual mode: a large currency input, a live difference, a line total before → after and a required reason (chips). Keyboard: ↑ ↓ / Enter / M / L / Esc. «Aplicar» names what it does and is disabled when nothing changes. On phones it opens as a bottom sheet. | 05 |
| S9 | 12 px text button «Ajustar cobro» under the upsell. Inline panel in a 258 px scroller at 1366. «Aplicar» is enabled with no change. Esc does nothing. **#9** The summary contradicts itself after the adjustment. | The «Cobro de envío al cliente» row **is** the control: a 60 px bordered row with a pencil on an active background, a tooltip and an accessible name that includes the amount. It opens a separate dialog with 5 presets as choice cards («Volver al predeterminado» disabled with its reason), a before → after preview (charge, store support, order total), a required reason and «Guardar ajuste» disabled when unchanged («Este ajuste no cambia el cobro»). After saving, «Apoyo de envío» shows the adjustment, who made it and why; the «Cobro ajustado por gerente» badge stays (also when a saved adjustment later matches the default); the free-shipping notice hides when the charge is $0 and wraps to two lines instead of being cut. Summary footer (total + «Cobrar pedido») pinned, no inner scroll trap. | 07 |
| S10 | **#3** «Pasar a pedido» is unusable at 390 (the Resumen covers delivery). **#2** Closing a tab discards it without confirmation; tab names are positional. **#6** A list without a price gives $0.00. **#10** Keyboard and focus issues. Counts disagree («artículos»). | Phone order flow is a stacked page with the summary in the bottom bar («Total $791.28 ⌃») that opens as a sheet. Closing a sale that has content asks first and offers to discard, save as quote or keep it. Stable names: the customer, otherwise «Venta N» numbered at creation and never renumbered. The tab ✕ is 28 px with spacing and has a name. A list without a price uses PUBLICO (backend contract) with the line note «Sin precio en Mayoreo: se usa PUBLICO». Totals are a `role="status"`. Dialogs return focus to their trigger. «productos / unidades» is used everywhere. Out-of-stock products are visibly unavailable. | 01, 07, 08 |

## Directions and recommendation
- **A · Lista compacta, recommended.** It fixes the worst issue (#1) without changing the cashier's mental model. The same row pattern works on desktop and at 390. It reuses the current catalog, dialogs and split, so it is the cheapest to build. The ultrawide third pane is optional and can ship later.
- B · Venta protagonista: the densest and best for scanning. Weaker for browsing, the table does not work on phones, and it is the costliest to build.
- C · Paneles adaptables: the best use of wide screens. At 1366 the detail panel covers the catalog, and it has three layouts to maintain.
- Boards 04–08 are drawn on top of A.

## Open questions for the owner
1. Which direction? I recommend A.
2. On POS, should the sidebar collapse to a rail below 1600 px?
3. Manual price: does a «manager code above X % off» rule exist (the board shows 10 % as an example), or should it go?
4. Ctrl K: remove it with no replacement (recommended), or add «/» with a visible hint?
5. «Otros descuentos» > 0: allow charging as usual (board), or block until a manager reviews it?
6. Can a cashier remove an automatic promotion from one sale? The contract has no endpoint for it, so the board does not show it.
7. When closing a sale with content, should «Guardar como cotización» be offered?
8. Remember the last delivery method per customer? This may need backend persistence.
9. Two open sales for the same customer: name the second «Bruno Hernández · 2»?

## Conventions
- Source: `_src/lib.py` (data + shared mock components), `_src/a_directions.py` (01–03), `_src/a_focused.py` (04–08), `_src/shared.css` (tokens from `design/system.md` only), `_src/sprite.html` (Lucide paths, a copy of `design/shipping-support-policy/_src/sprite.html` plus additions), `_src/core.js` (theme toggle + demo interactions). Build with `sh build.sh` (`python3 -I -B _src/build.py`), which writes the self-contained `NN-*.html`.
- `_src/check.mjs` is a review helper (Playwright): page height, lines fully visible per frame, clipped labels, external requests. It writes `_src/_preview.png`.
- Demo data only. Prices and names come from the audit shots where they exist. «Premios de Entrenamiento Mini Hígado 200 g» is $89.00 on PUBLICO with «Premios de temporada» −$10.00 per piece ($79.00 effective), so the order promotion is exactly 5 % of $1,966.00 = $98.30.
