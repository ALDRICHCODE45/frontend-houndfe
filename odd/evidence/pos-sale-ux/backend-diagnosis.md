# Backend diagnosis of audit findings (backend session, 2026-12-03 20:00)

- Correction: the POS draft does NOT return appliedOrderPromotion; Sale.toResponse() (backend src/sales/domain/sale.entity.ts:1126-1181) omits it; appliedPromotionTitle exists only in the chatbot price preview. Backend gap vs docs/promotions-in-sale-frontend-prompt.md:164-176.
1. «−$1.00» without customer: discountCents = subtotal − total (sale.entity.ts:683); source of the 100 cents still OPEN (no $1 order promo in Centro). Backend needs a draft id WITH products showing −$1.00.
2. BUG: clearCustomer (sales.service.ts:3226-3228) saves without recalculating promotions (assignCustomer does, :3149-3156); reload reads the stored promotion; same gap for the customer's price list.
3. BUG: non-PUBLICO list prices start at 0 (products.service.ts:445); repricing accepts 0 (products.service.ts:3256-3265; sale-item.entity.ts:458) and charge validation compares 0 with 0. Expected: fall back to PUBLICO.
4. Data: only 8 of 106 products in Centro have packaging (product_packagings); without it quotes fail 422 PACKAGING_DATA_MISSING. Catalog loading, not code.
Fixes 1–3 proposed to the owner by the backend.

## Proposed contract (handoff 43, branch fix/pos-sale-pricing-transparency) — owner approved fixes 1–3
- Draft: `appliedOrderPromotion: { promotionId: string|null, discountType: "PERCENTAGE"|"FIXED", discountValue: int, discountAmountCents: int, discountTitle: string|null } | null`.
- Per line: `appliedPromotion: { promotionId: string|null, title: string|null, discountCents: int } | null` (total line discount, or the 3x2 reward).
- Sale: `unattributedDiscountCents: int` = discountCents − order promo − Σ attributed line discounts; normally 0; if > 0 show «Otros descuentos».
- Removing the customer recalculates promotions and returns the list to PUBLICO if the customer set it. Price ≤ 0 on a non-PUBLICO list → PUBLICO price; charge never lets $0 pass because of it.

## Final contract (handoff 43, 20:30) — not yet on dev
- DRAFT responses only: `appliedOrderPromotion {promotionId, discountType "percentage"|"fixed", discountValue, discountAmountCents, discountTitle} | null`, `unattributedDiscountCents ≥ 0`.
- Per item: `appliedPromotion {promotionId|null, title|null, discountCents}`; 3x2 → reward, line also has rewardKind "buy_x_get_y". Cashier manual discount → appliedPromotion with promotionId null and title = cashier label (not unattributed); deleted promo also promotionId null.
- unattributed > 0 only with legacy data → «Otros descuentos».
- Lines falling back to PUBLICO keep priceSource "price_list"; no flag yet (asked).
