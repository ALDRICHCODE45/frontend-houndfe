# Move a sale to another branch
Correct a sale registered in the wrong branch: move it (stock, cash, folio, customer) to the right branch in one all-or-nothing operation, with a mandatory reason and a visible trail in both branches.
Backend contract: docs/frontend-handoff/79-mover-venta.md in ../houndfe-backend (pending). Background and owner quotes: odd/backlog/multi-branch-experience.md («Move a sale to another branch»). Patterns to reuse: design/system.md (linked products, linked customers, per-branch result list, branch-switch banner, inter-branch sentence rule).

## Specs
- S1 Isolation (owner, verbatim): «LA IDEA PRINCIPAL SERIA QUE CADA SUCURSAL SE OPERE DE FORMA INDEPENDIENTE, PERO QUE EL SISTEMA TE OFREZCA FORMAS SUMAMENTE INTUITIVAS Y FACILES DE OPERAR DISTINTAS SUCURSALES (INCLUSO TODAS) AL MISMO TIEMPO» · «poder "mover" ventas o mover usuarios a otras sucursales tal vez porque se equivocaron y estaban en la sucursal distinta».
- S2 Correct everything (owner 2026-12-11): «Corrige todo (Recomendado)» — returns stock to origin, deducts at destination, moves the cash movement; audited with reason.
- S3 Money (owner 2026-12-14): «Se mueve a una caja abierta del destino (Recomendado)» — leaves the origin till with its record and enters an open till of the destination the user picks; no open till there → cannot move until one is opened.
- S4 Folio (owner 2026-12-14): «Nuevo folio en destino + rastro (Recomendado)» — next folio in the destination; the origin folio stays as «Movida a <sucursal>» with a link; no folio disappears.
- S5 Products (owner 2026-12-14): «Ofrecer copiarlo ahí mismo (Recomendado)» — a product not linked in the destination can be copied there as a linked copy (no stock) or linked to an existing one, then the sale moves.
- S6 Stock (owner 2026-12-14): «Permitir con aviso (Recomendado)» — moves even without enough stock in the destination (it may go negative); the preview says so.
- S7 Flow explained to and accepted by the owner (2026-12-14): sale detail ⋮ «Mover a otra sucursal…», only for members of both branches with the permission in both (permissions never roles); mandatory reason; preview of products, stock, customer (linked customer there or copy), money per method and till, and the new folio; all-or-nothing; «Movida a / Movida desde» trail in both sales, histories and kardex; complex sales (invoice, returns/refunds, cancelled, abonos/credit, store credit, shipping with a bought label, lots/bulk) blocked with the reason in words.
- S8 UI quality and delivery bar (owner, verbatim): «la ui de todo esto tiene que tener un excelente nivel, aplicando reglas de ux/ui importantes con investigacion previa tuya sobre estandares en el mercado.» · «Si ya esta todo el proceso de verificacion hecho, system design, tests, playrwhrite, edge cases, ux/ui, investigacion de las mejores practicas para casos especificos, etc.. entonces si, merge» · «recuerda todos los procesos de validacion que debes de realizar.»

## Tasks
- T1 S1-S8 research + design proposals in design/move-sale/ — writer — no commit
- T2 S2-S7 implementation by backend phase — blocked on backend doc 79

## Log
- L1 (2026-12-14) Owner: «si hermano, adelante, si necesitas algo del backend, coordiante con el para realizar trabajo en conjunto por favor, recuerda todos los procesos de validacion que debes de realizar.» Branch feat/move-sale, worktree ../frontend-houndfe-move-sale.
