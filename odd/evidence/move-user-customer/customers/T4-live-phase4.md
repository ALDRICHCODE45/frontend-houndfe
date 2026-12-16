# T4 · Mover cliente — backend phase 4 (80335f2c) and the charge flow, live 2026-12-15

Dev :3003, Vite :5199 (stopped afterwards), `manager@houndfe.com`, headless Chromium. Scripts: `live/charge-a.mjs`, `live/charge.mjs`, `live/move-one.mjs`, `live/live6.mjs`; shots stay local (`odd/evidence/**/shots/` is excluded).

## Code (test-first; RED observed, then GREEN)
- e9686f7d: «Ventas en Centro» answers 403 `TENANT_INACTIVE` with «Sucursal Centro está desactivada, así que sus ventas no se pueden ver.», which is distinct from «Necesitas acceso…». RED 1.
- e969d955: conversion 409 `CONCURRENT_UPDATE_CONFLICT`:
  - quotation → sale: «Otra operación usaba esta cotización · No se creó la venta. Inténtalo de nuevo: nunca se crea una venta doble.» with «Reintentar» (`retryable`);
  - sale → quotation: its own sentence;
  - other codes are pinned.
  - RED 3.
- e2249176:
  - Listing rows map `movedTo` to `movedToBranch` and hide «Editar», «Copiar a sucursales…», «Restaurar»/«Archivar» and «Eliminar…»; without `movedTo` the menu is as today.
  - 409 `CUSTOMER_MOVED` on edit/delete (`mapCustomerDomainError`) and on «Copiar a» is said in words.
  - RED 4 (the listing mapper RED was confirmed again by removing the mapping, because the first run failed on a fixture).

## Live
| # | Check | Result |
|---|---|---|
| 1 | «Ventas en Centro» on the Norte record of «Prueba MUC Cliente» (`a02bffce-…`): A-202612-000163, «Pagada · 15 dic, 16:00», $10.00, «1 · solo lectura», «Movido desde Sucursal Centro · 15 dic, 16:01» | PASS (4 variants, no overflow). Paging: `?limit=1` answers `nextCursor: null, total: 1`, and no «Cargar más» is shown. More than one page could not be produced with Prueba data |
| 2 | NEW tab A (our id, `userId` = manager) + «Prueba MUC Producto» + «Prueba MUC Cliente», cash charge on our till | PASS: 201 A-202612-000163 |
| 2 | NEW tab B with the same customer, then the customer moved to Norte through the panel (201, «1 venta y sus cobros · 1 borrador» in the preview) | PASS |
| 2 | Charge of tab B → 409 `CUSTOMER_MOVED` → SaleCustomerMovedDialog «El cliente se movió a Sucursal Norte · No se cobró nada…» | PASS (1440 dark, 390 light, 390 dark, 1440 light; each refusal changed nothing) |
| 2 | «Quitar cliente» (DELETE 204) → charge again | PASS: 201 A-202612-000164 |
| 2 | Cancel both test sales; settle their cash refunds from our till; close the shift with counted = expected | Cancel PASS; refunds SETTLED; count started and declared CASH $0.00 = expected $0.00 (no difference). Verification **needs another person** (422 `CASH_SELF_VERIFICATION_FORBIDDEN`): the shift is left `SUBMITTED` |
| 3 | MOVE of «Prueba Mover Todo Vinculado» (`8b67ebe8-…`) with quotations whose products are all linked in Norte | See below |
| — | `TENANT_INACTIVE`, conversion `CONCURRENT_UPDATE_CONFLICT`, listing `movedTo`, 409 on edit/«Copiar a»/delete | Unit tests only. Not reproducible, or not live yet: the listing has no `movedTo`, and a PATCH of a moved customer still answers 200 |

### 3 · Preview `quotations[]`, exactly
```json
[
 {"id": "918ce0ae-eef1-41a6-a411-46c725336371", "folio": "C-202612-000017", "status": "DRAFT", "totalCents": 52700, "movable": true},
 {"id": "bc5f7490-f20b-4fd0-b84b-cfbc4c39fd04", "folio": "C-202612-000018", "status": "DRAFT", "totalCents": 22900, "movable": true},
 {"id": "906af076-9f84-4321-84b1-ad9f7d7d7cb3", "folio": "C-202612-000019", "status": "SENT", "totalCents": 9900, "movable": true}
]
```
- No `reason` on any of them.
- Lines:
  - C-…17: Prueba MV Croqueta ×1 + Prueba MV Shampoo ×2;
  - C-…18: Croqueta ×1;
  - C-…19: Prueba MV Correa ×1.
- Move 201:
  - `quotationsMoved`: C-…17 → Norte C-202612-000002 (`86b9fac9-…`), C-…18 → C-202612-000003 (`51df7a28-…`), C-…19 → C-202612-000004 (`0fd42a8a-…`);
  - `quotationsKept: 0`.
- The originals are `CANCELLED` (`OTHER`). `cancelNote` is still `null` in `GET /quotations/:id`.
- Conclusion: a DRAFT whose products are all linked does not wrongly stay.

## Dev leftovers (exact)
- Register «Prueba MUC Caja Centro» `1bf924c9-62ca-412a-bc99-c1c661a5de3b` (Centro, active).
- Shift `b3464103-1930-4586-89f4-b12a7e9b5703`, cashier Manager Centro, opening $0.00, **SUBMITTED** (declared CASH $0.00 = expected). It needs verification by another person.
- Sales, Centro, both `CANCELED`, refunds `SETTLED` in cash from that shift:
  - A-202612-000163 `c41d9fe6-399a-427f-bdd0-d34305ba9b1a`: customer «Prueba MUC Cliente», cancel note «Prueba MUC: venta de revisión de mover cliente»;
  - A-202612-000164 `e7305415-4552-40f8-893a-c147724be651`: no customer, same note.
- Product «Prueba MUC Producto» `cf9a08ee-bda8-49fd-bfa3-a06bec3ab375` (Centro, $10.00, no stock control).
- Customers:
  - Centro, archived by move: «Prueba MUC Cliente» `845b183d-f077-4421-b47a-f13736f425ce` → Norte `a02bffce-31f3-4b3a-958f-4bc89e5f4e12`;
  - Centro, archived by move: «Prueba Mover Todo Vinculado» `8b67ebe8-29ce-4e21-aab3-52d3e535dfe0` → Norte `ee631a69-8aae-4494-bd73-3b19e84a9ce2`.
- Quotations:
  - Centro: C-202612-000017/18/19 (`CANCELLED`);
  - Norte: C-202612-000002/03/04 (two DRAFT, one SENT, customer `ee631a69-…`).
- «Prueba Mover Uno» `effe1752-…`: an accidental PATCH (`comments: "x"`) while probing the not-yet-live 409 was reverted to `null` right away.
- Everything listed in T4-live-phase3.md is still there.

## Follow-up: cancelNote and store credit (backend 95b46574), live 2026-12-15
- 0aef3298: the cancelled-quotation banner shows `cancelNote`. RED observed (1 failing, pin passing). The list shows no cancel reason, so it gets no hint.
- a5034e44: the «Saldo a favor» card takes `readOnly` on a moved customer (no «Ajustar saldo» — also not the $0 compact line — and no «Pasar a transferencia»), and a 409 `CUSTOMER_MOVED` on a store-credit write is said in words. RED observed (5 failing).
- Live (`live/cancel-note.mjs`, reads only, light/dark × 1440/390):
  - C-202612-000017 (`918ce0ae-…`): the API returns `cancelNote: "Movida a Sucursal Norte — C-202612-000002"`, and the banner reads «Cotización cancelada · Otro motivo · 15 dic 2026, 3:59 p.m. · Movida a Sucursal Norte — C-202612-000002». No overflow and no console errors. PASS.
  - «Prueba Mover Uno» (archived by a move): no store-credit write is offered (0 adjust, 0 compact). PASS.
- Note: at 390 px the folio in the note can wrap at its hyphen («C-202612-␤000002»).
