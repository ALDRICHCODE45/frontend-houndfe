# T4 · Mover cliente (FE) — evidence

Branch `feat/move-user-customer`. Contract: backend doc 80 @ 833a99b8 §2, §4 (phase 3/4 not live: `GET /customers/x/move/eligibility` and `/customers/x/linked/y/sales` answer 404 on :3003 on 2026-12-15, while `/sales/x/move/eligibility` answers 401). Built against the contract, test-first.

## Specs covered
- S5: MOVE / USE_LINKED / COPY_AND_LINK; sales stay in the origin; quotations pass with a new folio or stay (`movable: false` with the reason); archived origin «Movido a Norte», read only, cannot sell; «Ventas en Centro» read only on the destination.
- S6: the ⋮ entry only with `move:Customer` here and another membership; destination permission via eligibility, in words.
- S11: panel A (numbered review slideover like «Mover venta»); duplicate in Norte with nothing preselected; USE_LINKED moves quotations to the linked copy and archives (never `onDuplicate`); moved customers appear in the POS search with «Se movió a Norte» and cannot be assigned.

## Commits
- c28a1d81 contract readers (eligibility, preview, move, linked sales, movedTo/movedFrom)
- 12673c37 rules, state and one-click commit
- eb3973ab review panel
- 6009fc55 ⋮ entry, archived origin banner, «Ventas en Centro», copy preselect
- f29b0160 POS search moved rows + CUSTOMER_MOVED on sale assignment paths
- e6df34e8 CUSTOMER_MOVED on quotation assign, first save and conversions

## RED → GREEN
- Module-missing RED then GREEN: `customerMove.api.spec.ts` (14), `customerMove.utils.spec.ts` (36), `useCustomerMoveCommit.spec.ts` (5), `customerMovedError.spec.ts`.
- Behaviour RED then GREEN: `customer.api.moved.spec.ts` (3 failing → pass), `AssignCustomerSlideover.moved.spec.ts` (3 failing, pin passing → 4 pass), `QuotationDetailView.test.ts` CUSTOMER_MOVED block (2 failing, pin passing → pass), `quotation-conversion.customerMoved.spec.ts` (3 failing, pin passing → pass).
- Written after the component (no pre-implementation RED), guarded by mutation instead: `CustomerMovePanel.spec.ts` (USE_LINKED sending `onDuplicate` → fails), `useCustomerMoveCommit.spec.ts` (dropping the in-flight guard → 2 fail), `CustomerCopyToBranchesDialog.preselect.spec.ts` (each half removed → its test fails), `CustomerDetailView.move.spec.ts` (dropping the membership or the «cannot sell» guard → 2 fail).

## Validation
- `pnpm test src/features/POS/customers` → 130 files, 1361 tests passed.
- `pnpm test:related` on the sales/quotations files of slice E → 67 files, 1129 tests passed.
- `pnpm type-check` → 42 errors, all in pre-existing test files outside this task (products, kardex, sale-move specs, pos-settings, CustomerStoreCreditCard.linked); none in files touched here.

## Live checks
Not done: the customer move endpoints are not live on :3003 (404).

## Follow-up: backend answers (doc 80 §4.4 @ 7cef17cf)
- f76b3ce7 `CUSTOMER_MOVED` read only from `error` (blockers keep `code`), with `movedTo { tenantId, name, customerId }`; search rows map `movedTo` with `customerId` (null = not moved); null `confirmedAt` → `createdAt`; a 403 on «Ventas en Centro» says only «Necesitas acceso a ventas de Centro.» (no count).
  - RED observed: 4 failing (real 409 body, `movedTo: null`, `code` no longer read, row `customerId`), and the 403 copy test failing; then GREEN.
- a03e51d8 charge of a draft whose customer moved: the payment sheet closes, `SaleCustomerMovedDialog` names the customer and the branch, «Cambiar cliente» / «Quitar cliente» on that draft, and a new Idempotency-Key for the next charge.
  - RED observed: 5 failing in `SalesView.test.ts` (the pin failed only because the notice did not exist yet); then 145/145 GREEN. `SaleCustomerMovedDialog.spec.ts` (3) was written after the component.
- `pnpm test:related` on the changed files: 144 files, 2346 tests passed. `pnpm type-check`: no errors in files touched here (the remaining errors are pre-existing ones plus the other writer's in-progress `features/auth/membership-moved`).
- Live checks are still not done.
