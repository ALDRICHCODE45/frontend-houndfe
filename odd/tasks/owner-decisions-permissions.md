# Owner decisions 2026-12-06 — frontend
Branch feat/owner-decisions-permissions. Implements the frontend side of the owner answers in odd/tasks/audit-fixes.md L15–L17. Backend handoff sent to the backend session (items 1–11). Do not merge to main until the owner reviews.

## Specs
- S1 Permissions: «lo que importa que este en espanol, bien ordenados y que se entienda perfectamente de cara al usuario son los permisos, ya que los usuarios van a tener que crear sus propios roles asignandoles permisos a los usuarios que creen, los permisos deben ser lo mas intuitivos posibles».
- S2 Quote→sale with expired promotion: «seria bueno que el usuario eliga si se respoeta o no, al final de cuentas quiero que mucas cosas sean muy flexibles, que no sea blanco o negro». (Needs a backend flag.)
- S3 Vacations: working days configurable per branch + the company's own rest days on top of the legal holidays. (Needs a backend endpoint.)
- S4 Drivers: new permission «Iniciar mis rutas asignadas» (own route only); cash «en manos del repartidor» until handed to a cashier's open till; the default Repartidor role sees the customer's phone. (Needs backend.)
- S5 T1 design (agent-owned UX, derived from S1; the owner reviews it before the merge):
  a. Never show the technical code (e.g. `product:read`) in the role editor. Search may still match it.
  b. Group backend subjects into business «modules» (one collapsible row each), in workflow order inside each area (never alphabetical):
     - Ventas y clientes: Resumen de ventas [Analytics]; Ventas [Sale, SalePromotion, PriceOverride]; Comentarios en ventas [SaleComment]; Cotizaciones [Quotation]; Promociones [Promotion]; Clientes [Customer, CustomerPhone]; Comprobantes de pago [ReceiptEvidence]; Reembolsos [SaleRefund]; Pedidos por reposición [Backorder].
     - Productos e inventario: Productos [Product, ProductCost]; Inventario [InventoryJournal, InventoryAdjustment]; Marcas [Brand]; Categorías [Category]; Listas de precios [GlobalPriceList]; Tienda en línea: fichas de producto [ProductEditorialDraft]; Fotos y archivos [File]; Claves del SAT [SatKey].
     - Caja: Cajas [CashRegister]; Turnos de caja [CashSession, CashIn, CashOut, CashCount, CashClosing]; Entregas de efectivo [CashHandover]; Supervisión de cajas [CashSessionAudit, CashVerification].
     - Envíos y entregas: Rutas de reparto [DeliveryRoute]; Zonas de entrega [DeliveryZone]; Guías y cobro de envío [Shipment, ShippingCharge]; Apoyo de envío [ShippingSupport]; Configuración de envíos [ShippingSettings].
     - Chatbot: Solicitudes del chatbot [ChatbotRequest, ChatbotConversation, ChatbotRequestAssignment, ChatbotEscalation]; Decisiones pendientes [HumanDecision]; Configuración del chatbot [ChatbotSettings, ChatbotSettingsAllBranches] (moved here from «Sistema»).
     - Compras: Proveedores [ProcurementSupplier]; Órdenes de compra [ProcurementPurchaseOrder, ProcurementOrderConfirmation, ProcurementOrderCancellation].
     - Personal (was «RR.HH.»): Colaboradores [Employee]; Documentos [EmployeeDocument]; Contactos de emergencia [EmployeeEmergencyContact]; Sueldos y compensaciones [EmployeeSalary]; Ausencias e incapacidades [EmployeeTimeOff, EmployeeTimeOffMedical].
     - Administración: Usuarios [User, TenantMembership]; Roles [Role]; Sucursales [Tenant]; Métodos de cobro [PaymentMethod]; Cuentas bancarias [PaymentDetail].
     - Configuración (was «Sistema»): Tienda en línea [TenantCatalogSettings]; Punto de venta [PosSettings]; Notificaciones [NotificationConfig].
     - A subject without a module becomes its own module (label = subject label) at the end of its area; an unknown area stays «Otros», last.
  c. Inside a module: subjects in the order listed above, then actions in this order: read, create, update, validate, publish, export, delete, batch_delete, manage («todo» last).
  d. `manage` labels read «Acceso total a <x>» instead of «Gestión completa de <x>»; keep each description's meaning (and the export:Customer caveat).
  e. Plain-language fixes: read:File «Ver fotos y archivos» / «Ver las fotos y documentos cargados.»; delete:User description without «base»; CashClosing read «Ver cortes de caja»; CashVerification create «Verificar el conteo del cajero»; CashSessionAudit read «Ver los turnos de todos los cajeros»; TenantCatalogSettings «tienda en línea» instead of «catálogo online». Do not change factual claims otherwise.

## Tasks
- T1 S1+S5 permissions modules, ordering and copy in the role editor — worker — commit: see git log (feat(roles): group permissions…)
- T2 S2 expired-promotion choice on conversion — worker (handoff 60) — commit: see git log (feat(quotations): let the user honor or drop expired promotions)
- T3 S3 working-days settings UI (odd/handoffs/62-calendario-laboral.md) + cancel time-off gated by delete:EmployeeTimeOff (59 §1 row 2) — worker B — commit: see git log (feat(employees): branch work calendar)
- T4 S4 start:DeliveryRoute + driver cash custody UI (odd/handoffs/63-efectivo-repartidor.md, 59 §1 rows 3-5) — worker A — commit: pending
- T6 S1 align with 59: new action `start` and new subjects in CASL + role editor modules/copy (start:DeliveryRoute «Iniciar mis rutas asignadas», DriverCashHandover, DriverCashCustody), sale comments shown only with read:SaleComment (59 row 7), drop nothing else — worker A — commit: pending

## Log
- L1 (owner 2026-12-06): «Arrancar todo ya: backend + yo con permisos (recomendado)» — coordinate the backend and start with permissions on a separate branch; the owner reviews before the merge.
- L2 (backend 2026-12-06): labels come only from the frontend; backend keeps no catalog endpoint (FE owns S5). Backend branch feat/audit-decisions-r2: handoff 59 permissions (dead codes wired/hidden, settings gated by their real permission instead of manage:all, start:DeliveryRoute, Repartidor read:CustomerPhone), 60 expired promos (409 EXPIRED_PROMOTIONS {promotions:[{promotionId,title,expiredAt}]} + honorExpiredPromotions), 61 IEPS + «General»; then vacations per tenant (S3), then driver custody (S4).
- L3 (owner 2026-12-06, driver cash at route close): «Dejar cerrar con aviso + el gerente lo ve (recomendado)» — no block; warn the pending amount; managers always see who holds cash.
- T5 (handoff 61 §S6) FE margin divides by 1 + IVA + IEPS like the server — inline — commit: see git log (fix(products): margin without IEPS)
- L4 (backend handoffs 60/61): 60 quote conversion 409 EXPIRED_PROMOTIONS + honorExpiredPromotions (new Idempotency-Key on retry; true → expired discounts become manual discounts with manager threshold; false → removed, suppressedPromotions). 61 server margin without IEPS; «Starter: General» → «General» (labels only, codes unchanged).
- L5 (owner 2026-12-06): default «Gerente» role gets read/update:TenantCatalogSettings — «Sí, el Gerente lo trae de fábrica (recomendado)». Backend: setup screens now work with their own permission (only another tenant's tenantId stays manage:all).
- L6 (backend 2026-12-07): handoffs 59 (final permissions), 62 (work calendar per tenant, read/update:EmployeeTimeOff), 63 (driver cash custody) ready on dev :3003; copies in odd/handoffs/. Dev «Audit» data deleted and D11 applied (dev only, pg_dump backup first). Owner allowed reading houndfe-backend/docs/frontend-handoff/ for this session.
- L7 (backend 2026-12-07): dev :3003 has the work-calendar migration applied (GET 200, isDefault true); the worker's «500» came from the handoff 62 §6 note, not from a live call.
- L8 (checks 2026-12-07): T4/T6 commits 26fd9823 + 8517c019 — independent gentle-ai-verify PASS on items 1-6 (5697 tests); native review lineage review-91e60e1284abf82c approved and acknowledged (lenses risk, reliability) with advisories R1-001, R3-001, R3-002, R3-003 sent back to the T4 worker as follow-up.
- L9 (backend 2026-12-07): DRAFT quotations are re-priced on every read (COT-14), so the 409 EXPIRED_PROMOTIONS only happens for SENT quotations, which stay frozen; expected, not a bug. Smoke uses SENT C-202612-000012.
- L10 (smoke 2026-12-07): real backend bug — a driver cannot collect a stop whose legacy delivery sale has deliveryMethod null (404 SALE_NOT_FOUND from the sale-owner rule). Owner: «El repartidor cobra todo lo de su ruta (recomendado)» — the backend fixes the collection side (route ownership is the control). Also backend bug: quotations.totalCents always 0 (list filter/sort, global search total); backend fixes with a dev backfill.
- L11 (browser smoke 2026-12-07, odd/evidence/owner-decisions/report.md): items 1–8 PASS against dev :3003 (roles, work calendar, online store settings, expired promos on SENT C-202612-000012 «Quitar», driver start + $78 cash + warning + handover, manager custody, cashier receipt «Efectivo de repartidor $78.00»). FE follow-ups (T7): B2 driver route screens call GET /sales/payment-methods → 403; work-calendar date picker stays open after picking; sidebar still says «RR.HH.», «Sistema», «Catálogo online» vs the role editor; a never-started route shows «Continuar ruta»; no message after dropping expired promotions.
- T7 smoke follow-ups (L11) — worker + parent (outside-surface copy) — commit: see git log (fix: smoke follow-ups)
- L12 (final checks 2026-12-07): full suite 22460/22460, type-check 0, build --mode development 0. Preview on http://127.0.0.1:4173 for the owner's review. Dev R2 smoke data deleted by the backend.
