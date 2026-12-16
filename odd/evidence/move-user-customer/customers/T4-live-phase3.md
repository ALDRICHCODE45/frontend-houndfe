# T4 · Mover cliente — live check against backend phase 3 (2026-12-15)

Backend 98cff68d on dev :3003 (doc 80 §4 «Fase 3»). Frontend: Vite on 127.0.0.1:5199 (stopped afterwards), headless Chromium, `manager@houndfe.com` in Sucursal Centro / Sucursal Norte. Scripts and screenshots: `live/` (`lib.mjs`, `panels.mjs`, `moves.mjs`, `live2.mjs` … `live6.mjs`, `shots/`). The password is passed through the environment and never written. Only the «Prueba Mover …» customers and the one draft created here were changed.

## Code aligned to phase 3 (test-first)
- 621818b5:
  - Blocker `cents`/`movedTo` are read from `ref`.
  - `LINKED_CUSTOMER_ARCHIVED` and 422 `CUSTOMER_COPY_INVALID` are said in words; `CONFLICT` names `copies`.
  - `matchedBy` `PHONE`/`EMAIL` are read.
  - A match without `customerId` stays visible, with «Usar este» disabled and its reason.
  - `onDuplicate` is required: «Mover» stays disabled until one option is chosen, with a hint tied to it.
  - The preview `mode` wins over the destination's.
  - Restoring a moved customer (409 `CUSTOMER_MOVED`) is said in words.
  - RED: 7 failing (api 3, utils 4), then the panel 3 failing; then GREEN.
- Fixes found live (each one RED → GREEN):
  - f4c61fd2: «…Norte., así que…» now reads as one sentence; «Sus 0 ventas» is gone.
  - e4735ed9: the moved banner no longer repeats «ventas siguen aquí».
  - cff25658: the Norte record says «Movido desde Sucursal Centro · fecha»; the not-yet-live «Ventas en Centro» read (404, phase 4) shows a calm line instead of «problema temporal de conexión».

## Live results (light/dark × 1440/390 unless noted)
| Check | Result |
|---|---|
| ⋮ «Mover a otra sucursal…» after «Copiar», before «Archivar» (S6) | PASS |
| MOVE: copies (2 direcciones, 1 mascota), C-202612-000015 SENT pasa / C-202612-000016 DRAFT se queda with the reason, sales stay | PASS (4 variants); after the move, Norte has 2 addresses and the pet «Prueba Firulais»; Q1 is `CANCELLED` (`OTHER`) and Q2 is still `DRAFT` in Centro. The new Norte folio is not readable: the manager gets 403 on Norte quotations, and `cancelNote` comes in phase 4 |
| Duplicate in Norte: nothing preselected, «Mover» disabled with «Falta 1 decisión», hint | PASS (4 variants) |
| «Usar este» → `LINK_EXISTING` with the match id | PASS (1440 light) |
| «Crear uno nuevo» → `CREATE_NEW` | PASS (1440 light) |
| USE_LINKED: no copies, no `onDuplicate` in the body | PASS (4 variants preview; move at 1440 light) |
| COPY_AND_LINK (store credit $80.00): money notice, «Copiar a Norte y vincular» opens the doc 76 copy with Norte preselected | PASS (4 variants). Nothing was copied (the dialog was not confirmed) |
| `LINKED_CUSTOMER_ARCHIVED`: Norte card disabled with «Su ficha vinculada en Sucursal Norte está archivada…» | PASS (4 variants) |
| `ALREADY_MOVED` with `ref.movedTo` | PASS by API. The UI never opens the panel for a moved customer (the menu hides it) |
| One POST per click (double-click) with an Idempotency-Key `customer-move-…` | PASS: 1 POST in each of the 5 moves |
| Archived origin «Movido a Sucursal Norte», reason, who/when, «Ver en Norte»; no «Nueva venta», «Editar» or «Restaurar» | PASS (4 variants, no overflow) |
| Restore from the list on a moved customer → 409 → «Este cliente se movió a Sucursal Norte: no se restaura aquí…» | PASS (1440 light) |
| Norte record `movedFrom` | PASS after cff25658 (4 variants) |
| POS search in our NEW draft: moved rows say «Se movió a Sucursal Norte: ya no se le puede vender aquí.», and a click sends no PUT | PASS (4 variants, 0 PUT) |
| Charging a draft whose customer moved → SaleCustomerMovedDialog → «Quitar cliente» → charge | NOT DONE: the manager has no open till in Centro, and there is no «Prueba» register; opening one would touch shared registers. Stopped before charging. Unit-tested in SalesView.test.ts |
| «Ventas en Centro» list | Phase 4 (404 today); unit-tested |

Console: no app errors. The only errors were the expected 409 on restore and the 404 of the phase 4 read.

## Dev leftovers (for cleanup)
- Centro customers:
  - Archived by a move: «Prueba Mover Uno» `effe1752-63e2-4ee5-a712-33587bd4b639`, «Prueba Mover Duplicado» `387218a9-5eae-4d52-94b6-f650b8031268`, «Prueba Mover Vinculado» `8bec8b8b-82ab-49ab-aa32-0ba0e34f1a4d`, «Prueba Mover Nuevo» `3c45f34f-197f-46db-a42b-dc58bdb96f62`, «Prueba Mover Borrador» `b16b832e-a0b1-48f9-ae86-831b6cc6d1e4`.
  - Active: «Prueba Mover Saldo» `20ebe116-ba57-4117-bffd-3694a1af6d32` (store credit $80.00, adjustment «Prueba: saldo para revisar copiar y vincular») and «Prueba Mover Vinculado Archivado» `8cc6ab20-babd-4d7a-9b3f-45b562878640`.
- Norte customers: `29d31e8b-9091-49c8-82b2-62e758f852ee` (Uno, with 2 addresses, a pet and the moved quotation under a new Norte folio), `248d6ac4-bf04-478b-afc5-8fca725c0efc` (Duplicado Norte, now linked), `6042913c-e76d-40f2-97b6-95b6de4f09b7` (Vinculado), `ebc3091b-e5db-4e7e-b816-2fbd6eb45445` (Nuevo, created), `f94120f0-27d5-4f45-8514-98795aa7f717` («Otra Persona Norte», marked «Es otro cliente»), `b8685140-7804-4dee-a0ee-8ad652000788` (Borrador), `c35f0886-1dde-4639-a558-eff9a19b55c0` (Vinculado Archivado, archived).
- Centro quotations: C-202612-000015 `17316d49-…` (`CANCELLED`, moved) and C-202612-000016 `4c945b10-…` (`DRAFT`, stayed, customer archived).
- Centro draft: `fcb6cf28-40e0-4ea7-9e0c-4e0c9ca1d595` (new POS tab of manager@houndfe.com, no items, customer «Prueba Mover Borrador» assigned before its move).
- No tills were opened, no sales were charged, and no products were changed. Quotation lines only read «Prueba MV Croqueta 138578» and «Prueba LC T3b Producto Centro».

## Open points
- The customer list («Archivados») still offers «Editar», «Copiar», «Restaurar» and «Eliminar…» on a moved row. The server refuses «Restaurar» in words. Hiding these needs `movedTo` on `GET /customers/listing` rows, and it is not there today.
- The server's `OPEN_DRAFTS_STAY` message names only the first name («1 borrador de Prueba se queda…»).
