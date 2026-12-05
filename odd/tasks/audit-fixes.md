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

- T1 ventas — POS/sales, POS/refunds. worker mxatf7yq. commit: —
- T2 caja — POS/cash-register. worker mxatf7yr. commit: —
- T3 cotizaciones/promociones/reposición — POS/quotations, POS/promotions, backorders. commit: —
- T4 productos — POS/products, inventory. commit: —
- T5 clientes — POS/customers. worker mxatf7ys. commit: —
- T6 envíos/rutas — shipping/**, delivery-routes (incl. Origen map picker). worker mxatf7yt. commit: —
- T7 compras — procurement. commit: —
- T8 rrhh/tablero/perfil — admin/employees, analytics, profile (auth moved to T9). commit: —
- T9 admin/sistema/roles/router/auth — admin/*, system/**, router, navigation, auth, shared error utils. worker mxatf7yu. commit: —
- T10 catálogo público + pantallas chatbot — features/catalog, chatbot (UI only). commit: —
- T11 backend coordination — sent 2026-12-05 (D# + §4.2, no deploy/push). status: waiting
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
