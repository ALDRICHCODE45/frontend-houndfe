# Purchase receiving (FE for backend handoff 69, O4 / D27)
Branch feat/po-receiving in worktree ../frontend-houndfe-worktrees/po-receiving (parallel to feat/multi-axis-variants). Receive confirmed purchase orders to stock (partial/total, lots and expiry, cost policy), direct purchases without an order, receipt reversal, paid/owed per receipt, branch receiving settings. Backend is being implemented on its branch feat/po-receiving; contract in odd/handoffs/69-recepcion-de-compras.md.

## Specs
- S1 Owner (2026-12-08): «Arranca ya en paralelo (recomendado)» (answer to: «El contrato de recepción de compras ya está (el backend lo está programando). ¿Arranco ya el frontend en paralelo o espero a terminar las variantes?»).
- S2 Owner criterion quoted in the handoff: «todo configurable y reversible donde se pueda.» Owner decisions quoted there: supplier always required («cada sucursal crea su «VARIOS»»), defaults folioPrefix "C", nextFolioNumber 1, overReceiptPolicy ALLOW_WITH_NOTE, defaultCostPolicy LAST_COST.
- S3 Handoff 69 is authoritative (verbatim there): PO states CONFIRMED → PARTIALLY_RECEIVED → RECEIVED, CLOSED via POST /procurement/purchase-orders/:id/close; no receiving on DRAFT/CANCELLED/CLOSED; a PO with receipts cannot be cancelled (409 ORDER_HAS_RECEIPTS); many receipts per PO with version, folio, Idempotency-Key; full reversal POST /:id/reverse unless stock consumed (409 RECEIPT_STOCK_CONSUMED), cost not reverted; lines with orderLineId, others outsideOrder:true; over-receipt policy BLOCK / ALLOW_WITH_NOTE / ALLOW_WITH_TOLERANCE; lots inline by lotNumber (409 LOT_EXPIRATION_MISMATCH), expiry required with useLotsAndExpirations, variants without lots for now; costPolicy LAST_COST | WEIGHTED_AVERAGE | KEEP with branch default (GET/PUT /procurement/receiving-settings) overridable per receipt and per line; payment PAID | OWED + dueDate (PATCH /:id/payment); integer quantities only (400 RECEIPT_DECIMAL_QUANTITY_UNSUPPORTED); permissions read/create/update:ProcurementGoodsReceipt, create:ProcurementGoodsReceiptReversal, create:ProcurementOrderClosure, read/update:ProcurementReceivingSettings; the session branch receives.
- S4 Handoff §8 FE notes verbatim: «Recibir mercancía» primary button on CONFIRMED or PARTIALLY_RECEIVED PO, form prefilled with pending lines; direct purchase at /procurement/receipts/nueva with the same form and no PO; product picker exposes useLotsAndExpirations for lot capture.
- S5 Permissions never roles; neutral Mexican Spanish; no checkboxes.

## Tasks
- T1 S2–S5 receive from a PO + close with shortfall + new PO states — worker
- T2 S3–S5 direct purchase, receipts list/detail, reversal, payment — same worker (shared form)
- T3 S2–S3 receiving settings (folio, over-receipt, default cost policy) — same worker
- T4 live Playwright once backend serves feat/po-receiving on dev

## Log
- L1 Owner: S1. Backend peer (2026-12-08 23:52) answered 10 FE contract questions; handoff 69 copied. Read-only FE map saved in Engram topic procurement/receiving-o4.
