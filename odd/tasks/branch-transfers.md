# Branch transfers CEDIS → IKAAN (FE for backend handoff 71)
Branch feat/branch-transfers in worktree ../frontend-houndfe-worktrees/branch-transfers. Backend done and merged on its local main a7255958; dev :3003 serves it (worktree ccc85bf7). Contract: odd/handoffs/71-traspasos.md (authoritative).

## Specs
- S1 Owner (2026-12-09, overnight): «coordinate con el backend ... para que tu implementes el frontend y el implemente el backend de esas features.» and, on designs, «cuando termines, implementa la que recomiendes».
- S2 Owner (quoted in backend spec L1): «Vincular por SKU/código; si no existe, crear copia». Matching order: saved link → barcode → SKU → copy, and the receiver can choose another product; the choice is saved as a link.
- S3 Why (backend spec): Pulpos had 234 transfers, always CEDIS → IKAAN PETS, draft → sent → received, with shortages and surpluses; some stay stuck in «Enviado».
- S4 Handoff 71 is authoritative: endpoints under /inventory (transfers list role=sent|incoming|all, status, stale; detail; draft create/update/delete; send; cancel with required reason only to recover a SENT one; branches directory; transfer settings; receive-preview; receive with destination MATCH|COPY|PICK, AUTO or ASK per settings; resolve-shortage RETURN_TO_SOURCE | WRITE_OFF); folio T assigned at draft; destination only sees sent ones; 403 TRANSFER_NOT_SOURCE / 404 third branch; surplus requires a note; RECEIVED_WITH_DIFFERENCES until resolved; warnings LOT_EXPIRATION_DIFFERS, DESTINATION_WITHOUT_LOTS, COPY_CODE_DROPPED; kardex TRANSFER_OUT «Salida por traspaso», TRANSFER_IN «Entrada por traspaso», TRANSFER_OUT_REVERSAL «Reversa de traspaso», TRANSFER_SHORTAGE_RETURN «Devolución de faltante»; notifications carry transferId; CASL verbs send, receive, cancel, resolve on BranchTransfer and BranchTransferSettings.
- S5 Permissions never roles; neutral Mexican Spanish; no checkboxes; configurable and reversible; same look as the rest of the system.

## Tasks
- T1 S1, S5 design directions in design/branch-transfers (list sent/incoming, create/send, receive with matching + differences, resolve shortage, settings, mobile + states) — design worker
- T2 S2–S5 implement the recommended direction — worker
- T3 live Playwright on dev (user needs membership in two branches; grant BranchTransfer verbs + settings perms in both)

## Log
- L1 (2026-12-09): handoff 71 copied (486 lines, receive §10 implemented). Backend spec read from houndfe-backend/odd/tasks/branch-transfers.md.
- L2 (2026-12-09): design/branch-transfers/ written: 01-bandeja-y-checklist.html (recommended, chosen for implementation per owner «implementa la que recomiendes»), 02-tablero-por-estado.html and 03-linea-de-tiempo.html (alternatives), 04-movil-y-estados.html (mobile 390 + states of 01). Branch rebased on feat/po-receiving to reuse the receiving checklist components (dependent branch: merge after feat/po-receiving).
- L3 (2026-12-09): f75fe494 (3143 tests PASS, type-check 0). Dev user manager@houndfe.com now in Centro + Norte with transfer perms. Live on :4175: page and empty state OK, «Nuevo traspaso» panel OK, destination Norte, first product added; second «Agregar producto» search «Alimento en hojuelas» added «Collar Reflejante Mediano (demo reposición)» (bug). Verify: HIGH H1 new→Enviar loses the send (panel remount aborts the command); MEDIUM M1 conflict copy claims a reload that doesn't happen, M2 previous branch's transfer after switch; LOWs. Draft discarded (not sent). Correction worker launched; backend adding read gaps (linkedFromFolio, destination names, availableAtSource, staleDays, counts).
