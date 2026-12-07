# POS barcode scan adds to the sale
Branch feat/pos-barcode-scan. Today a scan in «Buscar producto» (sale screen) only filters; Enter does nothing and the cashier must click. Owner chose auto-add.

## Specs
- S1 Owner (2026-12-07): «Que se agregue solo al escanear (recomendado)» — scan = product added. An exact code match of a product (or of one variant) is added to the active sale by the scanner's Enter; scanning the same code again adds one more unit.
- S2 Unknown code: notice «No encontramos ese código» and nothing is added.
- S3 A code that matches a product with variants but not one specific variant opens the variant picker (current behavior for picking).
- S4 The search input keeps focus after each scan (scan after scan). An Enter that arrives before the lookup answers must never add a stale or different product.
- S5 The global search (Ctrl K) keeps L7 of odd/tasks/global-search.md («que lo muestre y espere Enter»).

## Tasks
- T1 S1–S5 — worker — commit: see git log (feat(sales): scanning a code adds the product)

## Log
- L1 Owner: «lo unico que me queda duda es si ya esta implementado, es decir, cuando se escanea en la venta, agrega el produco a la venta?» → answer: not implemented (ProductSearchPanel has no Enter handler). Choice: «Que se agregue solo al escanear (recomendado)».
- L2 (worker): exact match via GET /search exact (handoff 47 §4: SKU then barcode, variants, UPC/EAN zero); per-Enter ordered lookups; not addable → «No se puede agregar «X»: sin existencias.»; lookup failure → «No se pudo buscar el código. Intenta de nuevo.»; the quotation screen shares ProductSearchPanel, so scanning also adds to quotations.
- L3 (checks 2026-12-07): full suite 22477/22477, type-check 0, build 0. Preview :4173 for the owner's hardware scanner test.
