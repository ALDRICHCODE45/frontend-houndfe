# Barcode assignment: assign while selling + quick load mode
Branch feat/barcode-assignment. Products get their barcodes only by hand today (product form «Código de barras»). Owner chose proposals 1 and 2. Needs backend: a narrow permission/endpoint to set a barcode, and a «without barcode» product filter.

## Specs
- S1 Owner (2026-12-07): «Si, estoy de acuerdo, 1 y 2 para empezar».
- S2 Proposal 1 «Asignar al vender»: when a scanned/typed code is not found in the sale search («No encontramos ese código»), a user with the assign permission can choose «Asignar a un producto»: search a product (or a variant), confirm, the code is saved on it, and the product is added to the sale. Without the permission the current notice stays. A code already used by another product/variant is rejected with a clear message naming that product.
- S3 Proposal 2 «Modo carga rápida»: a screen listing products/variants without a barcode; the highlighted row receives the next scan, the code is saved and the selection moves to the next row; skip and undo the last assignment; progress «N de M con código». Same duplicate rule as S2.
- S4 Everything is gated by permissions, never by role (owner rule). Copy in neutral Mexican Spanish. No checkboxes (design system).

## Tasks
- T1 Backend contract — backend session — handoff: odd/handoffs/65-codigos-de-barras.md (backend main 40072e4a, already in production)
- [x] T2 S2 assign while selling — worker — commit: 2212543a
- [x] T3 S3 quick load mode — worker — commits: 8b55373f, dabf9f12, 582dcc4a, 8a7988ad

## Later (owner, not now)
- Import from Pulpos: «vamos a hacer una importacion de los datos de pulpos (productos y si se puede ventas y cajas, etc.. lo que se pueda y sea viable) a este sistema, pero quiero hacerlo aqui, nosotros, quiero dejar los datos de este nuevo sistema lo mas parecido a la realidad operativa de mi cliente».
- Label creation/printing: «tambien anota para despues implementar la creacion de etiquetas, porque eso tambien lo tiene pulpos».

## Log
- L1 Owner: «el tema de los codigos de barras lo tienen que cargar ellos a mano en cada producto.. me pregunto si hay alguna forma en la que se pueda mejorar este proceso» → proposals 1–5 given; answer quoted in S1 and «Later».
- L2 (backend 2026-12-07): handoff 65 ready and deployed to production. update:ProductBarcode or update:Product, plus read:Product to write; default Gerente and Cajero get it. PATCH /products/:id/barcode and /products/:id/variants/:variantId/barcode {barcode|null}; 409 BARCODE_IN_USE {owner}; 422 wrong target or service; 400 format codes; GET /products/barcode-queue.
- L3 (worker): quick load at /pos/products/barcodes, entry button in the Productos header (no sidebar entry: the sidebar cannot express read AND (update:ProductBarcode OR update:Product)); progress shows the remaining count «Faltan N sin código · K asignados en esta sesión» (the queue has no total with code).
- L4 (review + verify 2026-12-07): native review review-46116c0468d903aa approved with advisories R1-001, R3-001..004; independent verify PASS 1-4,6, FAIL 5 (undo race, double scan on a busy row). Fixed test-first: serialized undo by identity, session assigned-keys set, filter-session tagging, busy-row refusal «Espera a que se guarde el código anterior.», encoded ids.
- L5 (review 2026-12-07): R5-001 — a filter change to an uncached page kept the old rows highlighted and scannable. Fixed test-first: no page → rows/highlight/count cleared, scan input disabled and submitScan refused while the list loads.
- L6 (close 2026-12-07): type-check 0; full suite 1381 files / 22557 tests PASS. R5-001 commit assessed medium, review not due. Branch ~2.8k lines in 9 commits: owner chooses delivery shape (chained PRs suggested); not merged, not pushed.
- L7 (live Playwright 2026-12-08, preview :4173 → BE :3003, manager@houndfe.com): quick load scan → PATCH 200, highlight moves, count 132→131 «1 asignado en esta sesión»; Saltar; Deshacer → PATCH null 200 and row back; duplicate → 409 «Este código ya es de «Acondicionador de Agua 250 ml»»; category filter disables scan while loading, then highlights a variant; variant PATCH 200 + undo. Sale: unknown code → «No encontramos ese código» + «Asignar a un producto» → dialog → «Asignar y agregar» → PATCH 200, line added; rescan finds it (2 units). Test codes removed, test sale tab closed, queue back to 132. Not live: user without permission, 409 race in the sale dialog, mobile width.
