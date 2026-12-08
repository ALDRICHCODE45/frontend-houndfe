# Zero-price lines: inherited variant price, per-line manager approval, «Regalar»
Branch feat/zero-price-lines. A variant without its own price entered the sale at $0.00, the note promised a manager approval that does not exist for one line, and «Cobrar» looped on «Los precios cambiaron». Needs backend (handoff 66) + FE.

## Specs
- S1 Owner (2026-12-08) report: «aqui hay un mensaje que me dice que para cobrar algo en 0.00 necesito autorizacion de un gerente, pero como la pido?? porque cuando intento cobrar la venta me aparece un mensaje que dice "Los precios cambiaron, actualizamos la venta para continuar".. no lo entiendo»
- S2 Decision D15 (audit, already decided): «Variante sin precio propio: Que tome el precio del producto principal.» A variant with no own price is added and charged at the parent product's price (example: «Arnés Acolchado para Paseo · Mediano» → $389.00), never $0.00.
- S3 Owner answer: «Si un producto de verdad no tiene precio (ni él ni su producto principal), ¿qué debe pasar al venderlo? — Dejar venderlo en $0.00 con PIN de gerente». The line asks for a manager PIN (approver with validate:PriceOverride) before it can be charged at $0.00.
- S4 Owner answer: «¿Necesitan regalar productos sueltos dentro de una venta normal? — Sí, a veces regalamos productos». An explicit «Regalar» action on a sale line, manager PIN, recorded as courtesy.
- S5 Owner answer: «La autorización que ya existe para una venta completa en $0.00 (cortesía total), ¿la dejamos igual? — Sí, dejarla igual». Zero-total approval (PIN + reason) unchanged.
- S6 Charging with an unpriced line must never show «Los precios cambiaron. Actualizamos la venta para continuar.» nor loop: the message names the product and offers the way out. The amber note must not promise something the screen cannot do: it offers «Pedir autorización» and «Cambiar precio».
- S7 Permissions, never roles; neutral Mexican Spanish; no checkboxes.

## Tasks
- [x] T1 S2, S3, S4, S6 backend contract — backend session — handoff: odd/handoffs/67-lineas-precio-cero.md (backend fix/zero-price-lines 95b5f22c, on dev :3003, migration 20261221000000)
- T2 S3, S5, S6 FE note + per-line approval + charge error copy — worker — commit c1a85107 (with T3; shared files)
- T3 S4 FE «Regalar» line action — worker — commit c1a85107
- T4 Live Playwright check of S2–S6

## Log
- L1 Owner verbatim: S1. Diagnosis (explore 2026-12-08): BE sales.service.ts:1500-1531 throws PRICE_OUT_OF_DATE when no price resolves (no D15 inheritance at validation; parent has priceCents 38900); zero-total gate at :4924 runs after the price check; FE maps PRICE_OUT_OF_DATE to refetch toast (salePaymentErrors.utils.ts:64-67) → loop; note in zeroPrice.utils.ts:18-27 promises a per-line approval that only exists for zero total (ManagerApprovalDialog zeroTotal).
- L2 Owner answers S3–S5 via questionnaire; «Adelante.» authorizes merge of barcode work (done, main 15448c34) and this feature.
- L3 (backend 2026-12-08): handoff is 67 (66 taken). Root cause of the owner's line: D15 shipped 2026-12-05 but the draft line was created 2026-12-04 and reads never repriced; now GET drafts reprice $0 lines that have a catalog price. Charge order: 409 PRICE_OUT_OF_DATE → 422 UNPRICED_LINE_APPROVAL_NOT_APPLICABLE → 422 LINE_PRICE_MISSING {items:[{itemId,productName,variantName|null}]} → PIN → 422 ZERO_TOTAL_APPROVAL_REQUIRED. S3 charge body unpricedLineApprovals:[{itemId, approval:{approverUserId,pin}, reason?}]. S4 POST/DELETE /sales/drafts/:id/items/:itemId/gift; flags zeroPriceApproval {kind:'unpriced_approved'|'gift', approverName}. A PUBLICO row at 0 no longer counts as a price.
- L4 (2026-12-08): c1a85107 native review review-0c6dbe6dd94ac2c4 approved with advisories R1-001, R1-002, R3-001..003, R4-001, R4-002; independent verify PASS S2–S7 contract, FAIL risk item 2 (PIN left in axios error config.data on gift failure and zero-total charge failure; gcTime 0 does not stop retention). Correction worker launched for all of them + missing tests.
