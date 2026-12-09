# Reserved stock: on hand / reserved / available (FE for backend handoff 70)
Branch feat/reserved-stock in worktree ../frontend-houndfe-worktrees/reserved-stock. Backend T1+T2 done and merged on backend local main 03164a3e; dev :3003 serves T1 only until the backend redeploys with T2. Contract: odd/handoffs/70-stock-apartado.md (authoritative).

## Specs
- S1 Owner (2026-12-09, overnight): «coordinate con el backend, el ya tiene toda la informacion para hacer varias features durante la noche, coordinate con el para que tu implementes el frontend y el implemente el backend de esas features.» Order relayed by backend: «Apartado → traspasos → crédito → granel».
- S2 Owner criteria quoted in the handoff: «configurable por sucursal. Por defecto nada cambia.»; see «810 (20 apartados)» like Pulpos; an active deferred sale must never run out of its product.
- S3 Handoff 70 §2: POS settings stockDeductionMode AT_SALE | AT_DELIVERY (default AT_SALE) and reservedStockPolicy BLOCK | ALLOW_WITH_PIN, with existing pos-settings permissions.
- S4 Handoff 70 §6 / §9: product and inventory show stockOnHand and reserved {total, backorders, deferredSales}; breakdown only when reserved.total > 0; quantity stays available; reload product after delivery/cancellation.
- S5 Handoff 70 §3 / §7: sale detail shows stockMode and items[].reservedQuantity; kardex SALE_RESERVE «Apartado por venta», SALE_RELEASE «Liberación de apartado».
- S6 Handoff 70 §8 (T2): 409 STOCK_RESERVED_FOR_DEFERRED_SALE {available, reservedForDeferredSales, pinOverrideAllowed}; reservedStockApproval in the charge with manager PIN (approvers ?purpose=RESERVED_STOCK, permission approve:ReservedStockOverride, new CASL action «approve»); per-line «falta stock» hasStockShortage / stockShortageQuantity and list filter ?hasStockShortage=true; 409 SALE_STOCK_SHORTAGE {details}; POST /sales/:id/stock/re-reserve; handover for bot store-pickup orders.
- S7 Permissions never roles; neutral Mexican Spanish; no checkboxes; configurable and reversible.

## Tasks
- T1 S2–S5 settings, product/inventory readings, sale detail, kardex labels — worker
- T2 S6 charge with PIN over reserved stock, shortage marks, filter, re-reserve, bot pickup handover — worker (same, after T1)
- T3 live Playwright (T1 now; T2 when dev has it)

## Log
- L1 (2026-12-09): handoff 70 copied (complete with §8). Backend reminder: add CASL action «approve» to the FE mirror and grant approve:ReservedStockOverride to the dev Manager role for testing.
- L2 (2026-12-09): e9df3cd4 + 4a3bec32. Verify PASS S2–S7 and PIN hygiene; HIGH profile PIN gate (approve:ReservedStockOverride can't set a PIN); MEDIUM reserved-stock retry skips lineApprovalVerdict; LOW zero-total + reserved stock never offers the PIN, weak expectNoPin, «Al vender» vs «Al cobrar». Fixes routed to the customer-credit worker (same charge flow, branch built on this one): merge reserved-stock and customer-credit together.
