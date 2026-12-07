# Smoke test: owner decisions, T1–T6 (browser, dev backend :3003)

- Date: 2026-12-06, 20:49–21:16 CDMX (02:49–03:16 UTC on 2026-12-07)
- Build: `dist/` (built with `pnpm build --mode development`), served with `pnpm preview --host 127.0.0.1 --port 4173`. Preview and driver were stopped at the end.
- Driver: `scripts/server.mjs` + `scripts/do.mjs`, copied from `odd/evidence/audit-fixes/scripts` (port 9345, BASE 127.0.0.1:4173). Also `scripts/login.js` and `scripts/api.js` (read-only API checks that use the app's own token, which is never logged).
- Users (from /tmp/houndfe-r2-smoke.json): R2 Gerente (Manager), R2 Cajero (Cashier), R2 Repartidor (repartidor). Passwords and tokens are not in any file (scanned; `net.log` redacts tokens).
- Raw evidence: `net.log` (every API call; bodies for non-GET calls and errors), `console-errors.json`, `01-role-manager-expanded.txt` (full text of the expanded role editor). Screenshots are in `shots/`.
- No source code was changed. No WhatsApp actions. No emails sent. I did not click «Correo» on the stop and did not send any quotation.

## Results

| # | Item | Result |
|---|------|--------|
| 1 | Role permissions editor | **PASS** |
| 2 | Personal › Días laborales | **PASS** (one minor UX note) |
| 3 | Online store settings without 403 | **PASS** |
| 4 | Quote → sale with an expired promotion | **PASS** on C-202612-000012 (SENT). C-202612-000011: expected behavior (the draft was re-priced on read) |
| 5 | Repartidor: start, collect, cash in hands, close, hand over | **PASS** on the new seed (A-202612-000031). Bug found with the legacy sale A-202612-000030 (404) |
| 6 | Gerente custody list | **PASS** |
| 7 | Cajero receives the driver's cash | **PASS** |
| 8 | Console errors / failed requests | **PASS with notes**: one app-caused recurring 403 (`/sales/payment-methods` for the repartidor) |

### 1. Roles › permissions — PASS
Gerente → Admin › Roles → «Manager» (opens read-only: «Lo que puede hacer el rol Manager. Solo lectura.»; Gerente has only read:Role, «Roles 1 de 5»).
- Area order: «Ventas y clientes», «Productos e inventario», «Caja», «Envíos y entregas», «Chatbot», «Compras», «Personal», «Administración», «Configuración». The modules inside each area follow the S5 order, for example Ventas y clientes: Resumen de ventas, Ventas, Comentarios en ventas, Cotizaciones, Promociones, Clientes, Comprobantes de pago, Reembolsos, Pedidos por reposición.
- No technical codes: the expanded text (`01-role-manager-expanded.txt`) has 0 matches for `action:Subject` patterns or subject names (`Product`, `manage`, `DriverCash…`, `batch_delete`).
- «Acceso total a …»: 19 labels (for example «Acceso total a ventas», «Acceso total a roles»). «Gestión completa»: 0.
- Chatbot: «Configuración del chatbot 2 de 3» is under «Chatbot» («Ver configuración del chatbot», «Editar configuración del chatbot», «Aplicar configuración del chatbot a todas las sucursales — No puedes otorgar permisos que tú no tienes»).
- «Rutas de reparto 5 de 5» contains «Iniciar mis rutas asignadas — Iniciar solo las rutas en las que uno mismo es el repartidor asignado. Requiere también «Ver rutas de entrega».»
- New module «Efectivo de repartidores 3 de 3» (in Envíos y entregas): «Entregar efectivo de ruta», «Recibir efectivo de repartidores», «Ver quién tiene efectivo de ruta».
- Search «caja» returns: Caja › Cajas, Turnos de caja, Entregas de efectivo, Supervisión de cajas; Envíos y entregas › Efectivo de repartidores (Entregar / Recibir) and Configuración de envíos (matches «cajas estándar»).
- At 390 px there is no horizontal overflow (scrollWidth 390).
- Screenshots: `shots/01-roles-manager-collapsed-1440.png`, `01-roles-ventas-acceso-total-1440.png`, `01-roles-rutas-iniciar-1440.png`, `01-roles-rutas-iniciar-390.png`, `01-roles-chatbot-1440.png`, `01-roles-personal-1440.png`, `01-roles-configuracion-1440.png`, `01-roles-search-caja-1440.png`, `01-roles-search-caja-390.png`.
- Note (outside the role editor, not a fail): the sidebar groups still read «RR.HH.» and «Sistema», and the sidebar link reads «Catálogo online». Only the role editor was renamed to «Personal», «Configuración» and «Tienda en línea».

### 2. Días laborales — PASS
Gerente → RR.HH. › Colaboradores → «Días laborales» (sheet).
- Default notice on load: «Esta sucursal aún no tiene calendario guardado — Mientras tanto, las vacaciones se cuentan de lunes a viernes, sin los días festivos de ley.»
- The days are chips (buttons with `aria-pressed`). The sheet has 0 checkboxes (`input[type=checkbox]`, `[role=checkbox]`). Initial state: Lun–Vie pressed, Sáb/Dom not pressed.
- «Días festivos de ley 2026»: Año Nuevo 1 ene, Día de la Constitución 2 feb, Natalicio de Benito Juárez 16 mar, Día del Trabajo 1 may, Independencia 16 sep, Revolución 16 nov, Navidad 25 dic. «Año siguiente» → 2027: 1 ene, 1 feb, 15 mar, 1 may, 16 sep, 15 nov, 25 dic.
- Added a rest day: 12 dic 2026, «R2 Smoke Día de descanso», and «Se repite cada año» is a `role="switch"` (aria-checked true; shows «Desde 2026 en adelante — Sí»).
- Saved Mon–Sat: `PUT /admin/employees-work-calendar?year=2027` 200 `{"workingDays":[1,2,3,4,5,6],"companyRestDays":[{"date":"2026-12-12",…,"recurring":true}]}`. Toast «Calendario guardado». After a reload, Mon–Sat and the rest day were still there.
- Restored: Sábado off, rest day removed, saved → `PUT …?year=2026` 200 `{"workingDays":[1,2,3,4,5],"companyRestDays":[]}`. After a reload: Lun–Vie, «Sin días de descanso propios.»
- Minor UX note: the date picker popover stays open after you pick a date. It closes when you click into «Nombre». See `02-dias-laborales-datepicker-1440.png`.
- Screenshots: `02-dias-laborales-open-1440.png`, `02-dias-laborales-year-2027-1440.png`, `02-dias-laborales-add-rest-1440.png`, `02-dias-laborales-before-save-mon-sat-1440.png`, `02-dias-laborales-saved-toast-1440.png`, `02-dias-laborales-after-reload-1440.png`, `02-dias-laborales-chips-390.png`, `02-dias-laborales-restday-390.png`, `02-dias-laborales-restored-mon-fri-1440.png`.

### 3. Online store settings — PASS
Gerente → Sistema › «Catálogo online» → `/system/catalog-settings`. `GET /tenants/ced6cc10…/catalog-settings` returned 200. The page opens with «Catálogo online — Decide si tus clientes ven el catálogo, con qué precios, cómo se muestra el stock y a qué WhatsApp escriben.» and its sections (Publicación, Precios que ve el público, Stock en el catálogo, WhatsApp de la sucursal) and «Guardar». I changed nothing. Screenshots: `03-catalog-settings-1440.png`, `03-catalog-settings-390.png`.

### 4. Quote → sale with an expired promotion — PASS (C-202612-000012)
- **C-202612-000011 (DRAFT): expected behavior (the draft was re-priced on read, COT-14), not a bug.** Opening `/pos/cotizaciones/1f851c74…` sent only GET requests. The server re-priced the draft on that GET (items `updatedAt` = GET time). The page showed «Actualizamos precios y promociones de esta cotización — Algún precio o promoción cambió desde la última vez.», and the line now has «Semana de la mascota: 15% de descuento −$8.70», total $49.30, instead of R2 Promo Vencida. I did not convert it. Screenshots: `04-quotation-before-1440.png`, `04-quotation-repriced-on-open-1440.png`.
- **C-202612-000012 (SENT, frozen):** the page shows «Enviada», «R2 Promo Vencida 2 −$71.20», total $106.80, «Solo lectura.» Clicking «Convertir en venta» opens «¿Convertir en venta? — Se abre una venta con los precios y descuentos cotizados…». Confirming sends `POST …/convert-to-sale` → 409 `EXPIRED_PROMOTIONS`, and the dialog shows:
  > «Estas promociones ya vencieron — Vencieron después de hacer la cotización. Elige cómo convertirla en venta: R2 Promo Vencida 2 · Venció el 6 dic 2026 — Respetar el precio cotizado (La venta queda con el precio cotizado. Los descuentos vencidos pasan como descuentos manuales y pueden pedir la autorización de un gerente.) — Quitar las promociones vencidas (La venta se cobra sin esos descuentos, así que el total puede subir. Las promociones vigentes se mantienen.)» Buttons: «Cancelar», «Quitar las promociones vencidas», «Respetar el precio cotizado».
  
  (expiredAt 2026-12-07T02:57Z = 6 dic 20:57 CDMX, so the date is right.)
- **Option used: «Quitar las promociones vencidas»** (a 40 % manual discount would likely need the manager PIN). Retry: `POST …/convert-to-sale {"honorExpiredPromotions":false}` → 201. The app went to `/pos/ventas/nueva` with tab «Venta 1»: «Premios Pedigree Dentastix Raza Mediana 7 piezas 2 × $89.00 = $178.00», «Total a cobrar $178.00» (no discount). Quotation → CONVERTED_TO_SALE, saleId `b7131d90-8caf-4bfd-b0b0-96f5e2e481d4` (draft, not charged).
- Screenshots: `04b-quotation-sent-before-1440.png`, `04b-convert-step1-1440.png`, `04b-expired-promos-dialog-1440.png`, `04b-expired-promos-dialog-390.png`, `04b-sale-opened-1440.png`.

### 5. Repartidor flow — PASS (route fed0f1a1…, sale A-202612-000031)
- `/pos/rutas-de-entrega`: «Mis rutas activas · Efectivo en tus manos $0.00 · Por iniciar · Ruta del 6 dic · Borrador · 0 de 1 entregadas …».
- Route detail → «Iniciar ruta» → «¿Iniciar la ruta? La ruta pasará a Activa…» → «Sí, iniciar» → `POST /delivery-routes/fed0f1a1…/start` 200 → «Activa · Iniciada 6 dic, 21:04».
- «Ver detalles» shows the phone («Teléfono del cliente: +525512345678», a tel: link), so read:CustomerPhone works. «Cobrar» → Efectivo, amount prefilled «78.00», note «No tienes caja abierta: el efectivo queda registrado a tu nombre. Entrégalo en caja.» → «Confirmar cobro» → `POST …/stops/2e6a1f37…/payments {"payments":[{"method":"cash","amountCents":7800}]}` 200 (paymentStatus PAID). Toast: «Cobro registrado: la venta quedó pagada».
- List: «Efectivo en tus manos $78.00 · Desde 6 dic, 21:04 · Entregar efectivo».
- The UI has no separate check-in button. «Marcar entregada» is the check-in (`POST …/check-in`). On the last stop it completes the route: «Confirmar entrega» → 200 `status: COMPLETED, pendingCashCents: 7800`. The banner reads **«Todavía tienes $78.00 por entregar — Entrégalo a un cajero con caja abierta. Tu gerente ve este pendiente.»** Nothing was blocked.
- «Entregar efectivo» → «Por entregar: $78.00 · Efectivo que entregas (prefilled 78.00) · Nota (opcional)» → `POST /driver-cash/handovers {"declaredCents":7800}` 200, PENDING → «$78.00 esperando a que un cajero lo reciba — Entrega registrada. Un cajero con caja abierta debe recibirla.»
- After the cashier received it: «Efectivo en tus manos $0.00 — No tienes efectivo de rutas por entregar.»
- Screenshots: `05-rutas-list-por-iniciar-new-1440.png`, `05-rutas-list-por-iniciar-390.png`, `05-route-detail-draft-new-1440.png`, `05-iniciar-ruta-confirm-1440.png`, `05-route-started-new-1440.png`, `05-stop-details-1440.png`, `05-cobrar-78-new-1440.png`, `05-cobro-done-new-1440.png`, `05-efectivo-en-tus-manos-78-1440.png`, `05-efectivo-en-tus-manos-78-390.png`, `05-marcar-entregada-confirm-1440.png`, `05-route-completed-warning-1440.png`, `05-route-completed-warning-390.png`, `05-entregar-efectivo-form-1440.png`, `05-entregar-efectivo-done-1440.png`, `05-entregar-efectivo-done-390.png`, `05-repartidor-after-receipt-1440.png`.
- First attempt on the legacy seed (route 0934489d…, sale A-202612-000030): see bug B1. Screenshots: `05-route-detail-draft-1440.png`, `05-route-started-1440.png`, `05-cobrar-*-1440.png`, `05-cobro-done-1440.png`.

### 6. Gerente custody list — PASS
`/pos/rutas-de-entrega`, panel «Efectivo en manos de repartidores»:
- Before the collection: «Total por entregar: $0.00 — Ningún repartidor tiene efectivo pendiente de entregar.» (`06-custody-before-collect-1440.png`, `-390.png`)
- After the collection: «Total por entregar: $78.00 · R2 Repartidor · Desde 6 dic, 21:04 · $78.00» (`06-custody-after-collect-1440.png`, `-390.png`)
- After the handover: «R2 Repartidor · Desde 6 dic, 21:04 · $78.00 esperando a un cajero · $78.00» (`06-custody-after-handover-1440.png`)
- After the receipt: «Total por entregar: $0.00 — Ningún repartidor tiene efectivo pendiente de entregar.» (`06-custody-after-receipt-1440.png`)

### 7. Cajero receives the cash — PASS
- R2 Cajero could not open any existing till: 5 were busy with other people's sessions and 2 were inactive. R2 Gerente created «R2 Caja smoke» (Caja › Administrar cajas › «Crear caja», `POST` 200, id `4b09b183-7e2e-41cc-9cc6-b89cef44c382`). The cajero opened it with a $0.00 float (session `3d4b0e09-5966-421d-b98f-815266a96622`).
- Before opening the till, the panel read: «Efectivo de repartidores — Abre tu caja para recibir este efectivo: entra a tu caja y a su corte. R2 Repartidor · 6 dic, 21:07 · $78.00 · Recibir», with «Recibir» disabled (`07-caja-driver-panel-no-till-1440.png`). With no handover pending: «Sin efectivo de repartidores por recibir» (`07-caja-driver-panel-empty-1440.png`, `-390.png`).
- With the till open: «Recibir» → «Efectivo que contaste $ [78.00 prefilled] · Nota (opcional) · Cancelar · Recibir en mi caja».
- Validation: with 70.00 the label changes to «Nota», the hint reads «Hay una diferencia con lo declarado o con lo que dice el sistema: escribe una nota. Lo que falte sigue en manos del repartidor.», and «Recibir en mi caja» is disabled (`07-recibir-different-amount-needs-note-1440.png`). Nothing was submitted with 70.
- Submitted 78.00: `POST /driver-cash/handovers/123162c5…/receive {"cashSessionId":"3d4b0e09…","receivedCents":7800}` 200, RECEIVED, difference 0 → «Sin efectivo de repartidores por recibir — Recibiste $78.00 de R2 Repartidor en tu caja.» (`07-recibido-1440.png`, `-390.png`)
- The till entry: the cajero's session uses a blind count, so the cajero does not see movements («Conteo ciego: no se muestran … los movimientos hasta enviar la declaración»). As the auditor (Gerente) → session «R2 Caja smoke» → «Ver movimientos»: **«Efectivo de repartidor · 6 dic, 21:14 · Efectivo · $78.00 · —»** and «Esperado en efectivo $78.00» (`07-gerente-session-movement-efectivo-de-repartidor-1440.png`, `07-gerente-session-movement-390.png`).

### 8. Console errors and failed requests
App-caused (`console-errors.json`, `net.log`):

| Screen / user | Request | Status | Notes |
|---|---|---|---|
| Route detail / repartidor (every load) | GET `/sales/payment-methods` | 403 | Bug B2 |
| Route detail / repartidor (legacy sale) | POST `/delivery-routes/0934489d…/stops/682c9ec5…/payments` | 404 `SALE_NOT_FOUND` | Bug B1 |
| Quotation C-202612-000012 / gerente | POST `…/convert-to-sale` | 409 `EXPIRED_PROMOTIONS` | Expected by contract (the browser logs it as a console error) |

Caused by my own diagnostic calls (`scripts/api.js`), not by the app: GET `/roles/0bcf9e72…` 404, `/auth/permissions`, `/me/permissions`, `/auth/abilities` 404, repartidor GET `/sales/89756bf3…` 403, gerente GET `/sales/b7131d90…` 404 (the sale is a draft).
- No page errors (uncaught JS) and no 5xx.
- Roles, Días laborales, Catálogo online and Caja (gerente and cajero) had no failed requests.

## Bugs found
- **B1 (backend, confirmed by the backend): the driver cannot collect a legacy delivery sale without `deliveryMethod`.**
  - Steps: R2 Repartidor → route 0934489d… (sale A-202612-000030, `deliveryMethod: null`) → Iniciar ruta → Ver detalles → Cobrar → Efectivo 78.00 → Confirmar cobro.
  - Result: `POST …/payments` → 404 `SALE_NOT_FOUND`. The UI shows «No encontramos la venta de esta parada.» The route still accepts that sale as a stop.
  - Backend explanation (`delivery-stop-payments.service.ts` header): collection goes through `SalesService.addPayment`, which lets staff collect only CONFIRMED POS orders that have a `deliveryMethod`. A legacy sale without one follows the owner rule → 404 SALE_NOT_FOUND. The backend will fix it. That route is now CANCELLED by the backend.
- **B2 (minor): the repartidor's route detail calls `GET /sales/payment-methods` → 403 on every load.** The repartidor role has no read:Sale/PaymentMethod. The collection still worked (cash only was tested), but the console logs a 403 on every load. Steps: log in as R2 Repartidor → open any of their routes.

## Minor notes (not fails)
- The date picker in Días laborales does not close after you choose a date.
- The sidebar still says «RR.HH.», «Sistema» and «Catálogo online», while the role editor says «Personal», «Configuración» and «Tienda en línea».
- A draft route on the repartidor's list shows a «Continuar ruta» CTA even though it was never started.
- Converting with «Quitar las promociones vencidas» opened the sale with no message saying the discount was removed (the price simply went from $106.80 to $178.00).

## Dev data changed (for the backend cleanup)
- Work calendar for tenant centro: saved Mon–Sat + rest day «R2 Smoke Día de descanso» (12 dic, recurring), then restored Mon–Fri with no rest days. **The tenant now has a saved calendar (`isDefault: false`, updatedAt 2026-12-07T02:53:26Z)** instead of the default. Both saves recalculated the existing time-off requests (the content is identical to the default).
- Quotation C-202612-000011 (1f851c74…): re-priced by the GET on open (now «Semana de la mascota 15%», $49.30). Still DRAFT, not converted.
- Quotation C-202612-000012 (99b79ac9…): CONVERTED_TO_SALE → draft sale `b7131d90-8caf-4bfd-b0b0-96f5e2e481d4` (Dentastix ×2, $178.00, not charged; open as tab «Venta 1» for R2 Gerente).
- Route 0934489d…: started by me (ACTIVE at 02:55Z). The backend has since cancelled it. Sale A-202612-000030: no payment (the 404 wrote nothing).
- Route fed0f1a1-65ed-475d-8555-afb9c3db8451: started and COMPLETED. Stop 2e6a1f37… delivered (check-in).
- Sale A-202612-000031 (140937b9…): payment `7053cd0c-be13-48a3-b5ee-b098a897220a` cash $78.00 → PAID, delivered.
- Driver custody: entry for that payment, now HANDED_OVER. Handover `123162c5-487a-4779-99a4-2e73e66e48b0` RECEIVED (78.00/78.00) into session 3d4b0e09….
- Cash register «R2 Caja smoke» `4b09b183-7e2e-41cc-9cc6-b89cef44c382` (new, active). **Session `3d4b0e09-5966-421d-b98f-815266a96622` (R2 Cajero, float $0) is still OPEN** with a DRIVER_HANDOVER movement of $78.00.
- Login sessions / refresh tokens for the 3 R2 users.

## Not tested
- «Respetar el precio cotizado» (I used «Quitar»), and the manager PIN path.
- Collecting with card/transfer at the stop, and a receipt with a different amount (only the validation was checked; nothing was submitted).
- Creating or editing a role with the new modules (Gerente only has read:Role).
- Cancelling time-off gated by delete:EmployeeTimeOff (part of T3).
- The custody list and the Caja panel at 390 px after the receipt (the 390 shots cover before/after the collection and the receipt in Caja).

## Housekeeping
`shots/tmp.png` and `shots/07-tmp.png` are scratch screenshots, and `scripts/node_modules` is a symlink to the repo's node_modules. They were left in place (no deletions allowed); they are safe to delete.
