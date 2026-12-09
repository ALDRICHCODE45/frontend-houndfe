# Bulk selling by kg / l (FE for backend handoff 73)
Branch feat/bulk-selling in worktree ../frontend-houndfe-worktrees/bulk-selling, built on feat/customer-credit (shared cart/charge; merge after reserved stock and credit). Backend done, merged on its local main ea44c6af, serving dev :3003. Contract: odd/handoffs/73-granel.md (authoritative).

## Specs
- S1 Owner (2026-12-09, overnight): «coordinate con el backend ... para que tu implementes el frontend y el implemente el backend de esas features.» Order: «Apartado → traspasos → crédito → granel».
- S2 Owner criterion quoted in the handoff: «quiero que se puedan "armar" presentaciones y dejar también la opción de poner cuántos gramos se va a llevar el cliente porque hay clientes que llegan por 20 pesos o 400 gramos». Very configurable.
- S3 Handoff 73 §1–§9 and §11 are authoritative (product conversion POST /products/:id/bulk {soldInBulk} only for KILOGRAMO/LITRO non-service, BULK_CONVERSION_BLOCKED blockers by kind, presentations CRUD, readings soldInBulk/quantityScale/displayUnit/quantityDisplay; POS and quotations add-item/quantity change by quantity (g), quantityKg ("0.400"), amountCents ($ → g, floor; 422 BULK_AMOUNT_TOO_SMALL) or presentationId with package count; PRODUCT_NOT_BULK; lines quantityDisplay, displayUnit, requestedAmountCents, presentation, stockQuantity; tickets «0.400 kg × $100.00/kg»; PROMOTION_BULK_NOT_SUPPORTED; price labels «$80.00 / kg»; always show quantityDisplay + displayUnit, never divide by 1000 except the kardex delta).
- S4 Handoff §10 (T3) receiving and transfers accept kg decimals for bulk; staff views without display fields show quantity / quantityScale; 409 TRANSFER_SCALE_MISMATCH and RECEIPT_SCALE_MISMATCH. Lives in feat/po-receiving and feat/transfers: done there after this branch, not here.
- S5 Handoff §12 «Decisiones por confirmar con el dueño (agente)» are backend-agent decisions pending owner confirmation; implement them as specified and list them for the owner.
- S6 Permissions never roles; neutral Mexican Spanish; no checkboxes; follow design/system.md.
- S7 Owner (2026-12-09), asked whether pack price lists and BUY_X_GET_Y on bulk matter: «vale la pena que mejor sobre o que no se use regularmente pero que cuando se use no falte», then chose «Hacer las dos versiones viables»: packs without a fixed price follow the customer's price list (mayoreo, veterinarias); «Lleva X paga Y» allowed on packs, counting packs, still blocked by kg or amount. Contract: handoff 73 §4.2, §5.1, §9.3, §9.5, §9.5.1 «Promos sobre paquetes», §9.6, §12 (6, 9, 10) (backend 3e92512a, on dev).

## Tasks
- T1 S2, S3, S6 product: «Vender a granel» conversion with preview and blockers, presentations editor, readings and price labels — worker
- T2 S2, S3, S6 POS and quotations: add by weight (kg), by amount ($) or by presentation; line display; errors; tickets — same worker
- T3 S4 kg decimals in receiving and transfers — on their branches, after T1/T2
- T4 live Playwright on dev
- T5 S7, S6 pack price by price list (readings and POS/quotation lines) and promotion targets on packs (BUY_X_GET_Y, ADVANCED) — branch feat/owner-decisions-1209, worker

## Log
- L1 (2026-12-09): handoff 73 copied (466 lines, complete).
- L2 (2026-12-09): T1+T2 committed (706 files / 12274 tests PASS, type-check 0; mocked http, not live yet). Contract gaps sent to backend: presentation barcodes not indexed by GET /search; search results lack soldInBulk (extra product lookup per scanned add); presentations need read:Product (cashier may lack it); reservedQuantity/stockShortageQuantity and kardex balances lack *Display. PROMOTION_BULK_NOT_SUPPORTED message exists but the promotions form is outside this branch. §12 decisions 1,2,3,5,6,7,8,9,10,11 implemented, pending owner confirmation.
- L3 (2026-12-09): backend accepted all gaps (branch fix/bulk-read-gaps): PRESENTATION search hits (presentationId, productId, name, base, package price) by barcode and SKU; soldInBulk/quantityScale/displayUnit in GET /search and POS catalog; active presentations inside the POS catalog product (cashier permission); reservedQuantityDisplay/stockShortageQuantityDisplay on lines and balanceAfterDisplay/productBalanceAfterDisplay in kardex; deltaKg confirmation pending. FE follow-up after it lands on dev.
- L4 (2026-12-09): verify fixes + backend read gaps committed (12344 tests PASS, type-check 0). Remaining gaps: sale-level 409 STOCK_RESERVED_FOR_DEFERRED_SALE has no scale (raw figures); global-search «Agregar a la venta» on a PRESENTATION hit adds the product (handler in global-search); restockedItems has no scale. Next: merge feat/customer-credit fixes in, live test.
- L5 (2026-12-09): merged feat/customer-credit (2f419e88) in; conflicts in InventoryStockPanel.vue and ProductSearchResultItem.vue resolved keeping both (bulk kg text + reserved PIN policy); line stock notices write kg; 14398 tests PASS, type-check 0. Follow-up: sendQtyApproval should pass pending.itemId to notifyStockWarnings.
- L6 (2026-12-09): owner decision S7 (see Specs). Backend 9b done and on dev (3e92512a); handoff 73 re-copied into feat/owner-decisions-1209.
- L7 (2026-12-09): T5 built and live-checked on dev (2x1 on a pack: Mayoreo $32.00, PUBLICO $40.00); verify FAIL (stale test, pack swap kept both, copy) fixed; plain products keep add-only in the target modal by contract (REQ-2).
