# Brief: Buscador general · siguiente nivel

## Source
`odd/tasks/global-search.md` T1 (S1–S3). S1 is the owner's question, S2 is the accepted proposal (points (1)–(7)), and S3 says everything is gated by permissions, never by role. Inputs:
- Current code (read-only): `src/app/layouts/DashboardLayout.vue` (`UDashboardSearch`, placeholder «Buscar páginas, acciones...»), `src/app/composables/useDashboard.ts` (`searchGroups`), `src/app/navigation/navigation.registry.ts` (`navigationGroups`, `quickActions`), and `navigation.access.ts` (`toPaletteItems`).
- Backend facts from the owner thread (2026-12-04): sale folios look like `A-202612-000123`. Quotations get their own folio `C-202612-000087` (per branch and month, like sales). «Pedidos» are sales with a delivery method (Paquetería / Reparto propio / Recoger en tienda), not a separate entity. Phones are masked without permission (`55 **** 5678`). Product search covers name, SKU and barcode on products and variants (POS-sellable only) and returns the PUBLICO price and stock. Proposed endpoint shape and per-item action ids are below. The scanner exact match trims spaces and accepts UPC-A ↔ EAN-13 with one leading 0, and nothing else.
- `design/system.md`: tokens and components only. No emoji (the owner's «🐾 Max» is drawn as the Lucide paw icon). One solid primary per view. Focus ring is separate from selection.

## Today (what the code does)
- One flat «Páginas» group built from the registry, labelled `Grupo / Página` («POS / Ventas», «POS / Pedidos», «Admin / Usuarios»…), about 30 entries. It also has an «Acciones» group with 5 create shortcuts (`quickActions`: Nuevo producto, Nueva venta, Nuevo cliente, Nueva promoción, Nuevo colaborador). Each shortcut is permission-filtered, and «Nuevo cliente» only navigates to the list.
- It never searches business data: no products, customers, folios or tracking numbers.
- No context: it is the same everywhere, including the sale screen. No recents and no frequents.
- Rows are one line (label + icon) with no context line and no visible shortcut. Nothing explains why a row matched.
- No scope or filter. The placeholder promises «acciones», but only 5 exist.
- On close, the layout calls `blur()` on the active element, so focus is lost instead of returning to the trigger.
- It reuses the registry's permission filter (good: S3 is already the rule for pages and actions).

## Problems → decisions

| Spec | Problem | Decision | Boards |
|---|---|---|---|
| S1 | Pages only, with «POS / Ventas» labels. Nothing to *do*. | Turn the search into a place to find and act: business data + actions + context, while pages stay. Page rows read «Ventas» with the context line «POS», not «POS / Ventas». | 01–03 |
| S2 (1) | Products, customers, sales and orders cannot be found. | Server groups from `GET /search`. **Productos**: title, «marca · SKU · categoría», PUBLICO price and stock words (`18 disponibles`, `Solo 4 disponibles` in warning, `Sin existencias` in danger). **Clientes**: name, phone (masked when not allowed), pets, purchase count and last purchase. **Ventas y pedidos**: folio `A-…`, customer, date, delivery method + carrier + tracking for orders, total and status badge. **Cotizaciones**: folio `C-…`, customer, date, expiry, total and status. `#` finds folios (`A-`, `C-`) and tracking numbers. | 01, 02, 03 |
| S2 (2) | 5 actions only, and some just navigate. | Local actions from the registry, each with its own permission tuple: Nueva venta, Nueva cotización, Abrir caja, Hacer corte de caja, Crear producto, Crear cliente, Ajustar inventario, Cambiar sucursal (`S` `1–3`, the existing shortcut), Cambiar tema (`T`, existing). Without the permission the action **does not appear**: never greyed out, never shown with a lock. `>` opens action mode (no server call). | 01-3, 03-3, 05-6a |
| S2 (3) | The sale screen has no context. | Empty query on the sale = «En esta venta · {nombre}»: Asignar cliente, Pasar a pedido, Cambiar lista de precios (Ahora: PUBLICO), Descuento a toda la venta, Cobrar {total} `F8`. With a customer it becomes Cambiar cliente, Ver ficha, and Pasar a pedido with the saved address. «Cobrar» and «Pasar a pedido» are hidden when the cart is empty. While typing, customers offer «Asignar a esta venta» (`Ctrl ↵`). | 04, 06-2 |
| S2 (4) | Empty = the whole page list. | Recientes (last 3–5 opened from the search; «Borrar recientes») + Frecuentes (learned). Actions without permission never enter either list. A one-line prefix hint shows until the prefixes have been used 3 times. | 04, 05-1 |
| S2 (5) | Flat rows with no reason. | Row anatomy: module icon tile · title with `<mark>` (case- and accent-insensitive: «cro» → «Croquetas») · context line · right meta (price/stock, total/status) · shortcut or action. When the match is not in the title, the context line says why («coincide con «croquetas» (etiqueta)», pet «Croqueta», «Código 0850006317512»). Only the highlighted row shows its primary action («Agregar Ctrl ↵», «Asignar a esta venta Ctrl ↵»). Other product rows get a 36 px «+» icon button with an accessible name, so nothing depends on hover. Long titles get 2 lines on the active row, then «…». Price, stock and action are never cut. | 01, 05-7 |
| S2 (6) | No scope. | A: one list grouped by type. The scope is picked by prefix (`>` `#` `@`), `Tab`, or a group's «Ver los 23». It shows as a removable token in the field, and `⌫` on an empty field removes it. B: count chips. C: count tabs with a per-scope layout. | 01, 02, 03 |
| S2 (7) | No key hints; the phone gets the desktop modal; a11y gaps. | A footer with only the keys that work in the current state. On phones: a full-screen sheet with a sticky 48 px field, 44 px chips that scroll with a fade and arrow, 64 px rows with a 44 px «+», «En esta venta» low in the thumb zone, and a customer action sheet. A11y section below. | all, 06 |
| S3 | The rule must hold for data too. | Server groups are filtered by the same permissions as the sidebar and the routes (`read:Product`, `read:Customer`, `read:Sale`, `read:Quotation`). The server masks the phone. Hidden, not disabled. Recents and frequents re-check permissions on render. | 05-6a, 05-6b |

## Directions and recommendation
- **A · Lista agrupada, recommended.** (1) The most frequent cashier job, finding a product to sell or a customer to assign, takes one keystroke after typing: `Ctrl ↵`. (2) It is the direct evolution of today's `UDashboardSearch`/`UCommandPalette`: groups, visible shortcuts, highlight, plus server groups and a richer item slot. It is the cheapest to build and test. (3) The same list works at 390. It borrows C's sales sub-filter and command mode as scopes, and B's preview could come later on `→`.
- B · Dos paneles: the best when the user must decide (other branches, recent purchases). It needs a second request per highlighted row, its rows are cramped, and it has no phone version.
- C · Alcance primero: the best for comparing (aligned product table). It adds a step for the common task, and six tabs do not fit on phones.

## Data each row needs (backend search contract)

Endpoint (owner's proposal): `GET /search?q=&scopes=&limit≤10`
```
{
  groups: [{ scope, total, hasMore, items: [{ id, title, subtitle, meta }] }],
  exact: { scope, id } | null
}
```
`scope` ∈ `products | customers | sales | orders | quotations | shipments`. Pages and actions are **local** (registry + permissions), never sent to the server.

Requests the designs make:
- **Todo** (no scope): `scopes=products,customers,sales,orders,quotations&limit=3`. A shows 3 products, 2 customers and 1 of each other group, plus «Ver los N».
- **Scoped** («Ver los 23», Tab, chip, prefix): `scopes=products&limit=10`. Shows «Mostrando 10 de 23» and a link to the module with the query.
- **`#` prefix**: `scopes=sales,orders,quotations,shipments`. Folio (`A-…`, `C-…`), partial digits and tracking number.
- **`>` prefix**: no request.
- Min 2 characters, 150 ms debounce, abort/ignore stale responses.

Common fields per item: `id` (stable, unique within its scope), `title`, `subtitle` (the context line, already composed by the server or built by the client from `meta`; **decide which**), `meta` (below). Proposed additions: `match: { field, value }` when the hit is not in `title` (`tag`, `variant`, `sku`, `barcode`, `pet`, `phone`, `tracking`, `customer`). The UI uses it for «coincide con …» and the highlight. `total` is numeric, plus `totalCapped: true` when it reaches the cap, so the UI renders «99+» and screen readers hear «más de 99».

| Scope | title | subtitle (context line) | meta the row and its direct action need | Gate |
|---|---|---|---|---|
| products | Product name (+ variant label) | brand · SKU · category, or the `match` reason | `productId`, `variantId` (null when no variants), `sellInPos`, `stock` (null for services), `addable` (server truth for «+»/Ctrl ↵), `priceCents` (PUBLICO), `sku`, `barcode`, `brand`, `isService`; optional `lowStockThreshold` for «Solo N disponibles» | `read:Product`; add needs the sale's create/update permission |
| customers | Full name | phone · pets · purchases | `customerId`, `phone` (masked by the server without permission), `phoneMasked`, `petNames[]`, `purchasesCount`, `lastPurchaseAt` | `read:Customer`; phone gated by its own permission (name to confirm) |
| sales | Folio `A-202612-000123` | «Venta en mostrador» · customer · date | `saleId`, `status` (+ label), `totalCents`, `createdAt`, `customerName` (nullable) | `read:Sale` |
| orders | Folio `A-…` | customer · date · delivery method · carrier · tracking | `saleId`, `status`, `deliveryMethod` (`parcel`/`own_delivery`/`pickup`), `carrier`, `trackingNumber`, `shipmentStatus`, `totalCents`, `createdAt`, `customerName` | `read:Sale` |
| quotations | Folio `C-202612-000087` | customer · date · expiry | `quotationId`, `status` (+ label), `totalCents`, `createdAt`, `expiresAt`, `customerName` | `read:Quotation` |
| shipments | Tracking `7700 4512 8730` | carrier · order folio · customer | `saleId`, `shipmentId`, `carrier`, `trackingNumber`, `status` | `read:Sale` / `read:Shipment` (confirm) |

The boards show shipment hits inside «Pedidos» (same row as the order, with the tracking number in the context line). The client can merge `shipments` into `orders` by `saleId`.

`exact`: put first under «Coincidencia exacta». `↵` opens it. On the sale screen, a scanner read (fast keystrokes ending in Enter) of `exact.scope = products` with `addable` adds the item directly, closes the search and shows a toast with «Deshacer». The UI needs the full item, so either `exact` carries it or it is guaranteed to be in its group's `items`. **Pick one.** Scanner rule (backend): trim spaces; UPC-A ↔ EAN-13 with one leading 0 only.

Local entries (registry) need, per action: `id`, `label`, `context` (line 2), `icon`, `permission` tuple(s), `shortcut` (only existing ones: `F8`, `T`, `S 1–3`, `Ctrl K`), `availableOn` (`sale` for «En esta venta»), and a `run` handler, not only `to`.

## Keyboard model
- `Ctrl K` / `⌘K` opens (existing). Focus goes to the field. On close, focus returns to the trigger (replace the current `blur()`).
- `↑` `↓` move the highlighted option (`aria-activedescendant`), wrapping. `PgUp` `PgDn` jump between groups.
- `↵` runs the default: open the record, run the action, or open the page.
- `Ctrl ↵` runs the row's primary action in context: on the sale screen, add a product or assign a customer. Elsewhere, «Nueva venta para …» (B) or nothing (A).
- `Tab` / `Shift Tab` cycle the scope: Todo → Productos → Clientes → Ventas → Pedidos → Cotizaciones → Páginas → Acciones. The field keeps focus.
- Prefixes at the start of the field: `>` acciones, `#` folios y guías, `@` clientes. Each becomes a token, and `⌫` on an empty field removes it.
- `F8` on the sale screen charges (the existing shortcut keeps working with the search open).
- `Esc` closes. The query is not kept; reopening shows recents and context.
- C only: `←` `→` change tabs.

## Accessibility
- Dialog with `aria-modal="true"`, a label («Buscar en HounFe»), a focus trap and focus return to the trigger.
- Field: `role="combobox"`, `aria-expanded`, `aria-controls` → listbox, `aria-autocomplete="list"`, `aria-activedescendant` = the highlighted option. A visible label or `aria-label`; the placeholder is not the label.
- Results: one `role="listbox"`, each group `role="group"` + `aria-labelledby` its header, rows `role="option"` + `aria-selected` on the highlighted one. Inline row buttons are mouse/touch affordances: `tabindex="-1"`, an accessible name with the record («Agregar Croquetas Pro Plan … a la venta»), and `aria-keyshortcuts="Control+Enter"` on the option. Keyboard users get the same action through `Ctrl ↵`.
- Live count in a polite `role="status"`, debounced and announced once per result set: «31 resultados: 23 productos, 2 clientes, 1 venta, 1 cotización, 2 acciones». Loading: «Buscando productos, clientes y ventas…». Error: `role="alert"`.
- Highlight: `<mark>` with a tint plus underline, so it is not color only. Selection (active tint + 3 px bar) is distinct from the focus ring. Status always has a word (`Sin existencias`, `Por entregar`), not only a color.
- Phones: 44 px targets, full screen, ← closes. Reduced motion: no skeleton pulse.
- Permissions: hidden, not disabled, so there are no unreachable controls to explain.

## Open questions for the owner
1. Which direction? I recommend **A**.
2. Outside the sale screen, should products offer a direct action (for example «Vender ahora», which opens a new sale with it), or only ↵ to open the product? The boards show the action only on the sale screen.
3. The boards find sales and orders **by customer name** («Ana Crotte» → `A-202612-000121`). Does the backend search sales by customer, as it does quotations, or only by folio and tracking?
4. What is the exact permission that unmasks phones? Can a user without it find a customer by typing the full phone number (the result appears, the number stays masked)?
5. Scanner on the sale screen: add directly with «Deshacer» (boards), or always stop on the exact result and wait for ↵?
6. Recents: per device (localStorage, per user and branch) or saved on the server for the user (they would follow them across devices)?
7. Phones: when opened from the sale, open **without** the keyboard so «En esta venta» is visible (boards), or always with the keyboard?
8. Exact permission tuples for the sale-context actions (assign customer, convert to order, change price list, order discount, charge) and for Abrir caja / Hacer corte (`create:CashSession`, `create:CashClosing`?).
9. Should `shipments` be its own scope, or folded into «Pedidos» (boards)?
10. Do you want the `@` prefix for customers, or are `>` and `#` enough?
11. Server or client composes `subtitle`? Composing on the client keeps the copy in one place (es-MX) and lets the UI drop parts at 390.

## Conventions
- Source: `_src/lib.py` (data, the shell copied from `DashboardLayout`: 256 px sidebar, 76 px brand, 65 px top bar, 76 px POS rail; palette pieces), `_src/a_directions.py` (01–03), `_src/a_focused.py` (04–06), `_src/shared.css` (copied from `design/pos-sale-ux-redesign`, with tokens scoped to `.light`/`.dark` so one board shows both themes), `_src/palette.css` (palette, phone and specimen styles, tokens only), `_src/sprite.html` (Lucide paths, the pos-sale-ux-redesign sprite plus additions), and `_src/core.js` (board theme toggle + demo clicks on chips, tabs and rows). Build with `sh build.sh` (`python3 -I -B _src/build.py`).
- Every frame is labelled Claro or Oscuro and keeps its theme. The «Tablero oscuro» button only switches the board chrome.
- `_src/check.mjs` is the review helper (Playwright): page height, clipped labels and external requests. It writes `_src/_preview.png`.
- Demo data only. Folios, masking, scopes and the scanner rule follow the backend facts above.
