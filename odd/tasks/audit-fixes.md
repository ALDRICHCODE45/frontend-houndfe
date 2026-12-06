# Audit fixes, wave 1 (frontend) — 2026-12-05 night

Branch `fix/audit-wave-1`. Source of findings: `odd/audit/reporte-auditoria.md` (§2 Críticos/Altos, §3 transversales, §4.1 Frontend, §4.4 decisions) and `odd/audit/findings/<area>.md` (exact steps, expected vs actual, evidence). Backend findings (§4.2) are implemented by the backend session; this document tracks the frontend.

## Specs

- S1 (owner, verbatim, answering the 34 decisions): «Todas tus recomendaciones.» The accepted recommendations (D#) are, verbatim from the parent's proposal:
  - D1 Gerente (Manager): «Que incluya Resumen, Usuarios, abrir caja, guías y comprobantes.» (ROLES-02; seeded role = backend)
  - D2 Vendedor: «Que pueda vender.» (ROLES-05; backend seed)
  - D3 Roles de consulta: costo y margen «Que no los vean; solo inventario o gerencia.» (PRODUCTOS-12, ROLES-21)
  - D4 «¿El gerente edita y publica las fichas de la tienda en línea?» → «Sí.» (PRODUCTOS-13)
  - D5 «¿Gerente y cajero pueden comentar ventas?» → «Sí, los dos.» (VENTAS-12)
  - D6 «¿Un miembro de sucursal puede tener varios roles?» → «Sí, igual que en Usuarios.» (ADMIN-SISTEMA-16)
  - D7 Margen y ganancia: «Calcularlos sin IVA.» (PRODUCTOS-02)
  - D8 Venta de mostrador entregada: «Permitir cancelar y reembolsar con motivo y permiso, regresando el producto al inventario.» (VENTAS-03)
  - D9 Vender a $0.00: «Bloquearlo, salvo con autorización de gerente.» (VENTAS-06)
  - D10 Venta pagada en parte: «“Parcial” en todos lados.» (VENTAS-07)
  - D11 Métodos de pago: «Efectivo, Tarjeta, Transferencia y Vales.» (VENTAS-16)
  - D12 Al cobrar: «Sí; si no tenés caja abierta, que avise.» — the user's own open register is preselected (CAJA-12, VENTAS-01)
  - D13 Verificador: «No; que lo vea después, así el reconteo es ciego.» (CAJA-26)
  - D14 Borrar cliente que debe: «Bloquear el borrado mientras deba; ofrecer “Archivar”.» (CLIENTES-01)
  - D15 Variante sin precio propio: «Que tome el precio del producto principal.» (PRODUCTOS-01)
  - D16 Cotizaciones y promociones: «Que las apliquen igual que la caja.» (COT-02)
  - D17 Precio manual en cotización: «Autorizarlo al cotizar, con el PIN del gerente.» (COT-07)
  - D18 Cupo de promoción: «Descuento parcial hasta el cupo, con aviso.» (COT-13)
  - D19 Folio de cotización: «No; el folio se asigna al guardar.» (COT-17, ROLES-15)
  - D20 Reposición con llegada vencida: «Alerta en la bandeja y en el pedido.» (COT-26)
  - D21 Vacaciones: «Contarlas en días hábiles y bloquear pedir más días que el saldo.» (AUTH-RRHH-09)
  - D22 Tablero: «Brutas = productos; netas = brutas − descuentos − devoluciones; el envío en una línea aparte.» (AUTH-RRHH-10)
  - D23 Contraseña: «Agregar las dos.» (recuperar y cambiar; AUTH-RRHH-15, ADMIN-SISTEMA-03)
  - D24 Repartidor: «Sí ve los dos y sí cobra; el cobro queda registrado.» (ENVIOS-05)
  - D25 Parada no entregada con motivo: «Sí.» (ENVIOS-17)
  - D26 Direcciones: «Sí, los tres.» (referencias, quién recibe, etiqueta; CLIENTES-19)
  - D27 Recepción de mercancía: «Sí, como siguiente fase: recibir la mercancía suma al inventario y actualiza el costo.» (COMPRAS-01 — next phase, not wave 1)
  - D28 Proveedores con mismo nombre: «Avisar, pero permitirlo.» (COMPRAS-06)
  - D29 Proveedor: «Sí: contacto, PDF y envío por correo.» (COMPRAS-07)
  - D30 Costo actual en la orden: «Sí.» (COMPRAS-22)
  - D31 Categorías de método de cobro: «Agregar “Vales” y “Otro”, y permitir desactivarlos.» (ADMIN-SISTEMA-17)
  - D32 WhatsApp de la sucursal: «En Configuración > Catálogo en línea. El número me lo tenés que dar vos.» (CHATBOT-CATALOGO-02; field only, owner enters the number)
  - D33 Lista de precios: «Un campo “Nombre para clientes” en cada lista, por ejemplo “Precio regular”.» (CHATBOT-CATALOGO-17)
  - D34 Fichas publicadas: «Dejar la opción como está y que el editor avise cuándo la ficha se ve y cuándo no.» (PRODUCTOS-03)
- S2 (owner, verbatim): «me ire a dormir un rato hermano, te dejo implementando» + answers «Merge a main local si todo pasa» (full suite, type-check, build, browser check green → merge to local main, no push) and «Sí, coordinalo con el backend».
- S3 (chatbot relay of owner production findings, 2026-12-05): «mostrar el folio completo (A-202612-000001)» in sales list/detail (also VENTAS-08); «mostrar “Pagar en tienda (apartado)” mientras no tenga pagos» in sale detail payment methods for IN_STORE holds; branch pin: «agregar el selector de mapa en la pestaña “Origen”» of /sistema/envios (backend PUT /tenants/:tenantId/shipping-origin already accepts latitude/longitude, always as a pair).
- S4 (orchestrator rule, owner memory): everything gated by permissions, never by role name. Never send WhatsApp; owner tests the bot.

## Tasks

Frontend work units (one worker each, disjoint surfaces). Each covers the area's Frontend findings in §4.1 (Crítico/Alto first, then Medio, then Bajo as budget allows), the D# that touch its screens, and S3 items in its area. A finding that needs a backend contract that does not exist yet is implemented as far as the current contract allows and listed as «blocked on backend» with the exact field needed.

- T1 ventas + handoff 52 — commit 68524333 (3011 tests). All Alto + most Medio/Bajo; D5 (msg), D8, D9, D10, D12, S3 folio + «Pagar en tienda (apartado)», ROLES-07, ENVIOS-02/-09. Blocked: D11 dedupe (data/D31), VENTAS-13 promo name/authorizer. Not done: VENTAS-19 (browser), ENVIOS-07/-08/-19/-20/-26 copy.
- T2 caja — commit 7c8403ee (737 tests caja, 1454 related). 20 IDs fixed incl. CAJA-01, -02, D13. Blocked on backend: CAJA-11 saleId/saleFolio on movements; CAJA-14 received handovers list. Not done: CAJA-15 (browser). CAJA-16 labels → T9.
- T3 cotizaciones — commit fb7349bc (1904 tests, type-check clean). COT-01/03/04/05/06/08/10..12/15/16/18/20/22/26, D19, D20 fixed; D17, COT-19/21/23/24 partial. Blocked on backend: D16, D18 capped flag, D17 approval on price PATCH, EXPIRED status filter, PDF date TZ, /send full quotation, appliedPromotions per-unit+title, converted sentAt, COT-09/-14.
- T4 productos + handoff 50 — commit 92599de0 (3753 tests, type-check clean). PRODUCTOS-02/03/04/05/07..11/13..17/19/20/23, D7 (FE margin), D3 (cost shown with read:InventoryJournal or create/update:Product), D15 label, D34. Blocked on backend: server margin still includes IVA, product delete error code + archive, kardex sale folio, read:ProductCost. Not done: -18, -21. OWNER DECISION: IEPS stays inside the price for margin (only IVA removed)?
- T5 clientes — POS/customers. commit: 46a4ea52 (849 tests customers, 995 related). Blocked on backend: archive endpoint + DELETE 409 with debt; address DTO visualReferences/carrierPhone/label; accent-insensitive listing search; sale price list in detail. Not done: CLIENTES-09, -18 (browser checks). Outside: CLIENTES-06 (T1), -12/-17 shared (T9).
- T6 envíos — commit 3de0e5f3 (1988 tests, 1365 related). S3 Origen pin done; ENVIOS-01 FE guard, -03, -04, -10..-12, -14 fixed; -02, -05, -09, -22, -25, -27 partial. Blocked on backend: route/check-in 403 + actor (ENVIOS-01/-06), stop debt+phone+driver payment (D24), stop skip endpoint (D25), occupiedRoute name/driver, own-route without package data. T1 items: ENVIOS-02 button, -07/-08/-19/-20/-26, totals shipping line.
- T7 compras — commit 0558676d (564 tests). COMPRAS-02/04/05/06/08..12/14/16/18/19/22 fixed; -03/-17 partial; -13/-21 CSS (browser check). Blocked on backend: D29 supplier email/phone/contactName + PDF + send; hasPurchaseOrders/canDelete; keep totals on cancelled drafts. D27 next phase.
- T8 rrhh/tablero/perfil — commit a1189348 (1435 tests, type-check clean). AUTH-RRHH-01/02/03/04 msg/05/06/08 display/10 copy/11/12/13/24/25..28, D21 (FE, Mon–Fri minus LFT art.74 holidays), D22 copy, D23 change password in /perfil. Blocked on backend: hireDate in PATCH employee, POST /files/upload, employee full-name search, currentPosition by effectiveFrom, D21 server business days + balance, D22 shipping/net fields. OWNER DECISION: Saturday non-working for vacations? state holidays?
- T9 admin/sistema/roles/router/auth — commit b1b86613 (4728 tests in surfaces). Shared Spanish error translation; ROLES-01/03/04/06/08/10..19, ADMIN-SISTEMA-01(FE)/03..08/10..12/14/15, CHATBOT-CATALOGO-05/06, CAJA-16. Blocked on backend: D6 roleIds, D31 categories, D32 WhatsApp field, D33 public price list name, ADMIN-SISTEMA-01 409, -02 seed roles, -03 isActive/password + USER_INACTIVE, -07 isActive, -09 email in assignable users. Handed: ROLES-07 + normalizeApiError in sales (T1); useSidebar/global-search new-sale gate, main region, logout reason (unowned shared shell → T14).
- T10 catálogo + chatbot UI — commit 9edd3a14 (2195 tests, type-check clean). CHATBOT-CATALOGO-03/-01 copy/-10..-13/-15/-17 (D33 defensive)/-18/-19, -16 partial, store freshness (staleTime 0). Blocked: D33/D32 values (handoff 58), -07 history search, -14 order. Outside: D32 capture field + -08/-09 in system (→ T13 handoff 58 worker).
- T11 backend coordination — backend branch feat/audit-fixes-backend (plan backend odd/tasks/audit-fixes-backend.md). Wave 1: U1 envíos (handoff 48), U2 clientes (49), U3 productos/catálogo (50), U4 auth/admin/roles (51), U5 ventas (52). Wave 2: cotizaciones, caja, compras, RRHH/tablero, schema D6/D31/D32/D33. FE wiring of new fields = T13 after handoffs arrive.
- T13 wire backend handoffs 48+ into FE (new fields/endpoints). commit: —
- T12 verification — full suite, type-check, build, browser smoke per area; merge to local main if green. commit: —

## Log

- L1 (2026-12-05, owner): «Todas tus recomendaciones. me ire a dormir un rato hermano, te dejo implementando, necesitas algo mas de mi?»
- L2: owner answers: «Merge a main local si todo pasa»; «Sí, coordinalo con el backend».

## Worker rules (every frontend worker)

1. Read this document until `## Log`, then `odd/audit/reporte-auditoria.md` §2, §3 and §4.1 rows of your area, then your area's `odd/audit/findings/<area>.md` in full (steps, expected, evidence). Also read `AGENTS.md` (tests only through `pnpm test <path>` / `pnpm test:related <files>`, never npx vitest, never the full suite).
2. Fix the Frontend findings of your area (Crítico/Alto → Medio → Bajo) and the D#/S3 items that touch your screens. Test-first for behavior (RED observed, then GREEN). One test per rule; assert observable effects through the public interface. Update help/copy where behavior changes. Spanish UI copy, English code.
3. Do not edit outside your Allowed edit surfaces. Shared code (`src/core/**`, router, navigation, design system) belongs to T9 unless your surfaces list it; if you need a shared change, describe it in your report instead.
4. If a fix needs a backend field/endpoint that does not exist in the current API (check `src/**/api/*.ts`, types and `/home/aldrich_coder45/Desktop/workspace/houndfe/houndfe-backend/docs/frontend-handoff/` read-only), do not invent it: implement what the current contract allows and list it as «blocked on backend: <exact field/endpoint>».
5. Never trigger WhatsApp; never change backend or chatbot repos; do not run `pnpm build`/`preview` (the owner's preview on :4173 must stay up) — `pnpm type-check` is fine.
6. Do not commit (parent commits). Report per finding ID: fixed (files + test) / blocked on backend (field) / not done (why) / owner decision needed; plus test totals of `pnpm test <your folders>` and `pnpm type-check` result.
- L3 (backend 2026-12-05): ADMIN-SISTEMA-01/02/03/07/09 → handoff 51; D6/D31/D32/D33 → schema unit, handoff 58 (wave 3). Proposed fields: D6 roleIds[] (response roles[]); D31 VOUCHER «Vales», OTHER «Otro», PaymentMethod.isActive; D32 catalog settings whatsappNumber (exposed in public catalog); D33 GlobalPriceList.customerFacingName.
- L4 (backend 2026-12-05): handoff 53 caja ready (CAJA-08 note history, -11 saleId\/saleFolio + corte sales[], -14 GET /cash-handovers/received, -19 PDF copy). OWNER DECISION pending: CAJA-13 — branches that already have two corte folio formats need printed folios renumbered (backend left it to the owner). FE wiring worker launched.
- L5 (backend 2026-12-05): handoff 50 productos ready (D15 inherited variant price, word search, satKeyDescription, brand/category 409, store reads no-cache+ETag). Follow-ups: public catalog FE staleTime (60s/300s) must drop so changes show on reload; revert T9 «hasta 5 minutos» toast copy in catalog settings (server has no cache). OWNER DECISIONS pending: old duplicate brands/categories cleanup (Kong/KONG, Nupec/NUPEC, Acuario/Acuarios); PRODUCTOS-06 starter family English fields (schema).
- T13a handoff 49 clientes — commit 6823bb0f (884 tests, 1686 related). Archive/restore, «Archivados» filter, 409 debt refusal, address label/referencias/teléfono de quien recibe. Blocked: archivedByName.
- T13 handoff 53 caja — commit 858919c6 (765 tests). CAJA-08 note history, -11 folios + corte sales\/manual blocks, -14 «Recibidas» history.
- L6 (backend 2026-12-05): route management incl. STARTING a route now requires create:DeliveryRoute even on the driver's own route; drivers keep view/check-in/skip/collect. OWNER DECISION to confirm: should drivers be able to start their own route (previous flow) — if yes, backend needs a separate permission (e.g. start:DeliveryRoute).
- L7 (backend): handoff 56 cotizaciones ready (effective status filter, /send full + sentTo, per-line promo totals + names, pricingRefreshed, D17 approval on price PATCH, PDF CDMX + notes, D20 arrivalOverdue). Pending backend: D16 engine (interim PROMOTION_NOT_QUOTABLE notice), D18 partial cap (interim PROMOTION_CAPACITY_INSUFFICIENT), COT-16 sentAt, D17 persisted audit. FE wiring worker launched.
- T13 handoff 54 compras — commit e73c24a0 (599 tests). D28 name-check, D29 contact + PDF + email (mocks only; email real in dev), D30 current-cost, COMPRAS-20 history, -03 fallback removed.
- L8 (backend): handoffs 49 §6–§7 + 57 (statement file names, archived excluded from /search, CUSTOMER_ARCHIVED 409, POST /delivery-zones + 409) and 50 §8–§10 (server margin without IVA, PRODUCT_HAS_* 409 codes, kardex saleId\/saleFolio) ready. Wiring: zones → envíos-48 worker; products\/sales → new worker. Customers statement download names (customers area) → pending small follow-up.
- T13 handoff 48 + 57 zonas — commit 84842773 (2051 tests). D24 collect, D25 skip, ENVIOS-01 403 mapping, management gated by create:DeliveryRoute, ownRouteOnly, carrierBlocked, occupiedRoute wording, POST zones + 409. OWNER DECISIONS: driver cash without an open till stays outside tills until handed in?; grant drivers read:CustomerPhone to see full phone?
- T13 handoff 56 cotizaciones — commit 985dde58 (1936 tests). COT-03\/05\/06\/14, D17 PIN at quote time, D16\/D18 notices, D20 API fields. Risk: APPROVAL_REQUIRED details root vs nested — check in integration.
- T13 handoff 51 + D32 — commit c8e76182 (4635 tests, type-check 0). Forgot\/reset password (token stripped from URL in router guard, memory only), 409 email, reactivate\/change password\/deactivate, bank account reactivate, recipients email, D32 WhatsApp field, L5 copy.
- L9 (backend): handoff 51 updated with strict rank rules (INSUFFICIENT_RANK, ACCOUNT_MANAGED_ELSEWHERE, USE_PASSWORD_CHANGE, SELF_EMAIL_CHANGE_FORBIDDEN, CANNOT_DEACTIVATE_SELF; role editor 404\/403). FE rank wiring worker launched.
- T14 shell compartido — commit 6870a12b (3482 related tests). ROLES-20, global-search create:Sale, AUTH-RRHH-16/-22 (expiry → /login?redirect=<safe internal> + notice; logout → plain /login), AUTH-RRHH-20 <main>, ConfirmModal single description, Spanish pager + «N ocultas», formatShortDateTime in CDMX.
- T15 follow-ups (after current workers): nested <main> in PurchaseOrderView, SupplierView, ProductEditorialView (2), CashWorkspace, Forbidden/NotFound → div/section; English UPagination in CustomerSalesHistoryPager, CustomerQuotationsTab, CustomerPaymentsTab; delivery-zones useSessionLogout should markVoluntaryLogout; customers statement file names from server (handoff 49 §6).
- T13 handoffs 50 §8–10 + 49 §6–7 + D33 — commit 97149a53 (6662 tests). PRODUCT_HAS_* reasons, kardex folio links, CUSTOMER_ARCHIVED, server PDF names, D33 «Nombre para clientes» in «Precios de venta», carrierBlockedMessage + «Sin paquete (reparto propio)». TO CHECK in T12 browser: price list «Eliminar…» may DELETE with the product price row id instead of globalPriceListId (possible pre-existing bug).
- L10 (verifier mxayuo78, 2026-12-05): auth security 4\/6 pass. MUST-FIX: (1) reset token reaches sessionStorage\/console via vite:preloadError before redirect completes → replaceState at capture + path-only chunk recovery; (2) admin passwordMutation keeps password in mutation state. SHOULD-FIX: password recovery endpoints in authFreePaths + session-expiry exemption for recovery routes. Fix workers launched (rank worker for #2; new worker for #1 + should-fix).
- T13 handoff 55 RRHH\/tablero — commit c272949e (1389 tests, type-check clean). NOTE: part of this work landed inside c8e76182 (parent's broad `git add src\/features\/admin` while the worker was mid-task); history not rewritten. Not done: daily chart tabs for Descuentos\/Devoluciones\/Envíos.
- T15 limpiezas — commit a3efac9c (2364 tests, type-check clean). Follow-up idea: forced 401 logout of an inactive user (useSessionLogout) shows no message — consider «Tu cuenta ya no tiene acceso a esta sucursal».
- T13 rank rules + verifier must-fix #2 — commit 09b19f82 (2273 admin tests, type-check clean). Blocked: GET /tenants/:id/roles permissions for member rank inference.
- Verifier must-fix #1 + should-fix — commit 49e05bc8 (107 focused tests, type-check 0). Side effect: chunk reload drops query strings on every page.
- Re-verification (mxazj0p7): items 1–4 PASS. Advisories fixed in 8cc2668a: create-user password no longer in TanStack cache (RED→GREEN, 406 tests), <meta name=referrer content=no-referrer>. Minor edge left: first visit to /reset-password/ with trailing slash or different case falls back to /login (no leak).
- L11 (backend): D6 roleIds[] for branch members (handoff 51 §8) — sent to the member-rules worker. Backend in progress: D3 read:ProductCost, D16, D18; then D31.
- L12 (backend): D3 read:ProductCost (only Manager by default); /products omits cost keys without it. Sent to handoff-58 worker (products gate) and member worker (role label).
- T13 final member\/role rules + D6 + read:ProductCost label — commit 7816dd68 (2297 admin tests). Blocked: per-holder permissions on GET \/admin\/roles to disable role edits per holder.
- T13 handoff 58 part 2 + D3 — commit 2cd8c57e (8551 tests, type-check clean). Archive\/restore + «Estado» filter, PRODUCT_ARCHIVED, actor «por <nombre>», skippedAt, cancelNote, sentAt, cost via read:ProductCost (write-only cost input for editors without it). Follow-up: add ProductCost to APP_SUBJECTS; \/search still lists archived (backend).
- L13 (backend): D16\/D18 16500ace (quotes apply ADVANCED\/BUY_X_GET_Y\/ORDER_DISCOUNT; PROMOTION_CAPACITY_PARTIAL; 409 PROMO_CAPACITY_RE_QUOTE; \/search hides archived) and D31\/D11 d4992047 (voucher\/other payments, cash channels, sales filter). Pending backend: Admin › Métodos de cobro rows Vales\/Otro + physical DELETE of unused; quote→sale cents fix. FE wiring worker launched.
- L14 (backend 2026-12-05): backend audit DONE on backend local main b695ecef (no push), suite 21,610 OK, deployed on dev :3003 from main with 157 migrations + grants script. New: payment method categories voucher/other + DELETE …/:id/permanent (409 PAYMENT_METHOD_IN_USE); quote→sale opens at exactly the quoted total (split lines). D11 normalization script NOT run in dev.
- OWNER DECISIONS pending (collected): CAJA-13 renumber old corte folios; ROLES-18 rename system roles to Spanish; PRODUCTOS-06 «Starter» family; old duplicate brands/categories cleanup; expired order promotion honored on conversion?; IEPS inside margin?; vacations Saturday + state holidays?; driver can start own route (needs new permission)?; driver cash without open till; drivers get read:CustomerPhone?; run D11 payment-method normalization script in dev/prod?
- T13 D16\/D18\/D31\/D11 — commit 39a7c823 (5683 tests). Remaining: admin category duplication, delivery-routes stop payment types + catalog tiles.
- Vales\/Otro follow-ups — commit a166627b (1296 tests, type-check clean). NOTE: `pnpm lint` runs with --fix; it rewrote ~40 unrelated files during T12a — reverted with git checkout (only lint-made edits). Lint auto-fixes inside POS dirs may have been included in 39a7c823 (1-line lint fixes).
- T12a final: full suite 1357 files \/ 22218 tests PASS, type-check 0, build 0, oxlint on 380 changed files: 1 error fixed (SupplierForm escape).
- T12b browser smoke vs backend main b695ecef (odd/evidence/audit-fixes/report.md): 11/12 PASS, 0 wave-1 regressions. SMOKE-01 (pre-existing, Medio) fixed in db2df6b8: price list delete used the product price row id → now global id + warning + handled error (RED→GREEN, products 3585 tests, type-check 0). Open: SMOKE-02 sessions opened before read:ProductCost grant need re-login (refresh doesn't update permissionCodes); SMOKE-03 corte lists a cancelled sale like a normal sale (backend).
- L15 (backend 2026-12-06): SMOKE-03 (corte marks cancelled sales + refund state, handoff 53) and SMOKE-02 (/auth/refresh returns current permissions, handoff 51) in progress on backend branch fix/audit-smoke-followups. FE follow-up when it lands: show «Cancelada»\/refund in corte; store refreshed permissionCodes.
- T16 (2026-12-06) SMOKE-02\/03 FE wiring on branch fix/audit-smoke-followups (backend main f66eb95b, handoff 51 §9, 53 §6).
- T16 verified: SMOKE-02 security verify PASS (4\/4), full suite 1359 files \/ 22242 tests PASS, type-check 0, oxlint 8 changed files clean. Merged to local main.
