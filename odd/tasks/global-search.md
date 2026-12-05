# Global search (command palette) — next level

Owner wants the global search (Ctrl K, UDashboardSearch in DashboardLayout) improved. Design first on the canvas (2–3 directions), owner picks, then implement.
Branch: design/global-search.

## Specs

- S1 Owner (verbatim): «Lo del buscador general tambien es algo que me gustaria mejorar: [Image#39] que consideras que se puede cambiar para llevarla al siguiente nivel?» Today: a list of pages only («Páginas: Resumen, POS / Ventas, POS / Pedidos, …»), placeholder «Buscar páginas, acciones…».
- S2 Proposal accepted for design (owner chose «Diseños en el canvas (recomendado)»): (1) search business data — products (name/SKU/barcode, price, stock, «Agregar a la venta»), customers (name/phone/pet, «Abrir ficha», «Asignar a esta venta»), sales/quotations/orders by folio, shipments by tracking; (2) actions gated by permission (Nueva venta, Abrir/cerrar caja, Nueva cotización, Crear producto, Ajustar inventario, Cambiar sucursal, Tema); (3) context group «En esta venta» on the sale screen (asignar cliente, pasar a pedido, cambiar lista, descuento global, cobrar F8); (4) recents and frequents when empty; (5) clearer rows (title + context line + module icon, match highlight, visible shortcut, accent/typo tolerance); (6) scope filters (Todo · Productos · Clientes · Ventas · Páginas) or prefixes («>» actions, «#» folios); (7) footer key hints, full screen on phones, accessible.
- S3 Everything gated by permissions, never by role (owner rule).

## Tasks

- T1 S1–S3 — Design directions on the canvas (design/global-search/), 2–3 directions + phone + states (empty/recents, typing, no results, loading, error, no permission). Route: worker (gentle-design) — commit: —
- T2 — Backend: global search endpoint contract (asked). — commit: —
- T3a S2,S3 — Direction A, local part: palette shell over UDashboardSearch or a custom combobox; pages (registry, permission-gated) with clear titles/context lines; actions gated by permission (Nueva venta, Abrir/cerrar caja, Nueva cotización, Crear producto, Ajustar inventario, Cambiar sucursal, Tema); «En esta venta» context group on the sale screen (asignar cliente, pasar a pedido, cambiar lista, descuento global, cobrar F8); prefixes «>» actions and «#» folios; row anatomy (icon, title, context line, highlight, shortcut); footer key hints; phone full screen; a11y. Data via an adapter with a pluggable remote source (no /search call yet). Route: worker — commit: —
- T3b S2 — Integrate GET /search (handoff 47): products («Agregar a la venta» on the sale screen; outside: «Vender ahora» / «Ver producto»), customers («Asignar a esta venta» / «Abrir ficha»), sales/orders/quotations by folio/customer, shipments by tracking; exact match highlighted, Enter confirms (owner L7). After backend on dev. — commit: —
- T3c — Server recents per user (GET/POST/DELETE /me/search-recents). After backend. — commit: —

## Log

- L1 Owner: «Lo del buscador general tambien es algo que me gustaria mejorar: [Image#39] que consideras que se puede cambiar para llevarla al siguiente nivel?»
- L2 Owner chose «Diseños en el canvas (recomendado)».
- L3 Backend evaluation: reuse POS catalog search (name/SKU/barcode incl. variants, sellInPos, PUBLICO price, stock), customer word search (name/email/phone/business + pet name, accent-folded) with phone masking (toStaffPhone), sale folio search (A-YYYYMM-000123), Shipment.trackingNumber→saleId. Missing: no unaccent/pg_trgm, ILIKE full scans → folded key columns + prefix indexes; new indexes sku/barcode/folio/tracking. Quotations have NO folio (asked owner). Orders = sales with delivery method (scope orders vs sales), read:Sale. Proposed GET /search?q=&scopes=&limit≤10 → {groups:[{scope,total(capped),hasMore,items:[{id,title,subtitle,meta,...}]}], exact:{scope,id}|null}.
- L4 Owner decided quotations get their own folio C-YYYYMM-NNNNNN (per branch/month, shown in PDF and list; existing ones backfilled by creation order) — FE follow-up: show the folio in the quotations list/detail/PDF when the backend ships it. Contract items carry action ids (product productId/variantId/sellInPos/stock/addable; customer customerId; sale/order saleId/status; quotation quotationId/status; shipment saleId/shipmentId). exact trims spaces, UPC-A↔EAN-13 single leading 0 only.
- L5 T1 done: 6 artboards in design/global-search (A grouped list recommended, B two panes, C scope-first, 04 sale context, 05 states, 06 phone 390) + BRIEF data contract (meta per scope, match{field,value}, totalCapped, exact with full item).
- L6 Owner: direction «A · Lista agrupada (recomendada)»; outside the sale «"Vender ahora" y "Ver producto"»; recents «En el servidor, por usuario» (backend needed); scanner question first answered «No entiendo a que te refieres.. explicame un poco mejor.» (re-asked).
- L7 Owner on scanner (after explanation): «Sí usamos lector: que lo muestre y espere Enter» — exact barcode match in the global search highlights the product; Enter adds it (never auto-add).
- L8 Final contract sent to backend: GET /search (groups, totalCapped, hasMore, items{id,title,subtitle,match,meta}, exact{scope,item}) + per-user recents GET/POST/DELETE /me/search-recents.
- L9 Backend: sales/orders searchable by customer name + folio (orders also by tracking); full phone only with read:CustomerPhone, masked otherwise, and without it typing the phone does NOT find the customer; DRAFT sales excluded; recents in a second step. Contract: houndfe-backend docs/frontend-handoff/47-global-search.md.
