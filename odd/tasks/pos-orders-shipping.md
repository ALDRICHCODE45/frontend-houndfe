# POS orders («Pasar a pedido») with shipping providers — POS side

Owner wants a «Pasar a pedido» option next to «Pasar a cotización» in the sale: orders not delivered at the counter, shipped by carrier (Skydropx / Envíos Perros), own delivery route, or picked up later in store, managed in-system as much as possible.
Backend contract: `houndfe-backend/docs/proposals/pos-orders-shipping-contract.md` v1 (§11 overrides §10 overrides §1-§9). Backend delivers in slices 1-7 to main/dev :3003; the POS builds on each slice. Chatbot: no changes in v1.

## Specs

- S1 Owner request (verbatim): «actualmente dice: "Pasar a cotizacion" pero quiero que tambien exista otra opcion de "pedido", que no se va a entregar en ese momento en el punto de venta, y quiero que se pueda manejar el envio lo mas que se pueda dentro del sistema, que te pregunte que proveedor quieres, skydropx o envios perros, poder configurar los datos que pide cada proveedor, la direccion de envio (que se tomaria del cliente originalmente), etc.. si hay mas cosas que se puedan hacer dentro del sistema, mucho mejor..»
- S2 Provider choice (D1): the POS shows ALL rates of both providers, cheapest preselected, cashier chooses. Unavailable providers are shown as unavailable, not as a failure of the whole quote.
- S3 Payment (D2): carrier = fully paid (goods + shipping) before buying the label; own route may keep a balance collected on delivery, as today.
- S4 Scope (D3): full cycle — quote, choose, label with PDF, tracking, cancel with refund, pickup request.
- S5 Credentials only in server .env (D4); the POS shows each provider's connection status (and balance when available) and origin warnings.
- S6 Modalities (D5, D5b): carrier, own route (respecting zones), and store pickup later («recoger en tienda después»: order held for the customer, balance paid on handover; due date informative, overdue list, no auto-cancel — Q2). Zones (Q1): FREE/SURCHARGE offer own route + carrier; CARRIER_ONLY/DENIED/no zone carrier only; pickup always.
- S7 Shipping credit (D6/Q6): same backend rule as the chatbot ($120 per unit with final unit price > $500, provisional also on SURCHARGE); a manager can adjust the shipping charge with a reason (update:ShippingCharge, audited).
- S8 Stock deducted at order creation (D7).
- S9 Label extras (D8, D8b): Carta Porte SAT codes; format thermal 4x6 or letter per purchase, POS remembers last per branch (Q9); optional insurance per order with declared value, cashier decides whether it is charged to the customer (Q5).
- S10 Cost increase at purchase always warns and asks to confirm (Q4); store absorbs the difference. Missing customer email uses the store email (Q3) from shipping origin (contactName, contactEmail, rfc, Carta Porte defaults added to the origin screen). Package override manager-only with reason (Q8).
- S11 Orders screen: list/filter orders by method and shipment status, with backend-computed actions (buy label, reprint, cancel, request pickup, refresh tracking, reconcile, handover, collect balance).
- S12 Design first: owner chose «Propuestas de diseño primero» for the modal «Pasar a pedido», the «Pedidos» screen and the origin configuration.

## Tasks

- T1 Design directions on the canvas (S1-S12): `design/pos-orders-shipping/`. Route: worker (context backstop). DONE — owner chose B (02-espacio-de-pedido.html). Commit: see L7
- T2 Provider status + origin fields + colonia picker (backend slice 1, handoff `odd/handoff/34-pos-orders-slice1-providers.md`, contract copy `odd/handoff/pos-orders-shipping-contract.md`). Design: 06-envios-configuracion.html. Route: worker (context backstop). Commit: c8d376d7 (2387+/40-; slice boundary: T2 alone). Independent verify PASS S5/S9/S10 (354 tests, type-check exit 0); minor follow-ups: warnings hidden when provider list empty, unknown provider code shown raw, no hint that `custom` env is treated as production. Live check (owner session, 2026-12-01): Proveedores tab shows Envíos Perros connected/staging $5,000.00 (backend confirmed /v3/balance returns "5000.00" pesos — correct) and Skydropx connected/staging $1,000.00 (matches panel). Colonia picker live check PASS (CP 03100 → Del Valle Centro / Insurgentes San Borja). T2 DONE.
- T3 «Pasar a pedido» order workspace (direction B, 02-espacio-de-pedido.html): fulfillment, quotes, selection, insurance, charge adjustment, package override (backend slice 2, handoff `odd/handoff/35-pos-orders-slice2-quote.md`). Charging the order waits for slice 3 (422 ORDER_CHARGE_NOT_AVAILABLE until then). Route: worker. Commit: —
- T4 Charge as order, handover, Orders list + order block in sale detail (slice 3). Commit: —
- T5 Labels: buy, cost-change confirm, download label/policy, reconcile (slice 4). Commit: —
- T6 Tracking events + refresh (slice 5). Commit: —
- T7 Cancel + pickup request (slice 6). Commit: —

## Log

- L1 2026-12-01 owner: see S1 (full message also asked to coordinate with chatbot and backend sessions, research Envíos Perros API thoroughly; online catalog v1 is the NEXT feature after this).
- L2 Owner decisions D1-D8, D5b, D8b, Q1-Q9 via structured questions (2026-12-01); Engram topic `pos/order-shipping-providers/*`.
- L3 Envíos Perros research: public API v3 needs no paid plan in docs; prepaid balance, identity verification, token from Integrations. Owner needs step-by-step help to load credentials (pending).
- L4 Owner: «Propuestas de diseño primero (recomendado)».
- L5 T1 design: worker produced design/pos-orders-shipping/ 01 A asistente, 02 B espacio de pedido (recommended), 03 C panel lateral, 04 Pedidos, 05 detalle y guía, 06 configuración, 07 móvil y estados; design/system.md re-synced. Placeholders: insurance $45, surcharge $150, SAT 10121800/H87; own-route charge with $120 apoyo pending backend formula. Canvas opened by parent. Awaiting owner choice.
- L7 Owner 2026-12-01: «Y sobre tu recomendacion del diseno en el canvas, vamos por la B hermano.» Handoff recorded for design/pos-orders-shipping/02-espacio-de-pedido.html (implement in real stack with design/system.md tokens; report handoff in_progress/implemented). T2-T7 implement direction B (04-07 are drawn in B).
- L8 Backend guidance for T3 re-quoting (agreed): debounce ~800 ms + abort previous request; re-quote only when lines/quantities, address, declared value or package change (same fields as 409 SHIPPING_QUOTE_STALE); changing option or insurance switch is a PUT shipping-selection, no re-quote; keep old options visible as «actualizando». Skydropx quoting polls up to 30 s and is limited to 2 req/s backend-wide.
- L9 Skydropx sandbox API host confirmed from official OpenAPI (sb-pro.skydropx.com/es-MX/api-docs.json servers[0] = https://sb-pro.skydropx.com; prod = https://api-pro.skydropx.com). Owner sets SKYDROPX_BASE_URL in backend .env. Label format in Skydropx may be an ACCOUNT setting (PATCH /api/v1/settings/printing_formats): backend verifies in slice 4; if so, Skydropx labelFormat is limited to the account format, exposed in GET /shipping/providers capabilities with a typed error otherwise; Envíos Perros chooses per download. T5 UI must read capabilities before offering the format choice.
- L10 Owner: «la linea del env del backend no la tuve que cambiar, ya estaba bien.» SKYDROPX_BASE_URL was already sandbox; backend's «pro.skydropx.com» report was a substring match. Backend told to classify by exact hostname.
- L11 Backend slice 1 deployed on dev :3003 (backend main 96a844f3). Owner granted read-only access to houndfe-backend docs/frontend-handoff/ and docs/proposals/pos-orders-shipping-contract.md for this session; copied to odd/handoff/. Roles need read/create:Shipment etc. assigned in Admin → Roles (not auto-assigned on existing DBs). /shipping/locations returns 503 LOCATIONS_UNAVAILABLE until ENVIOS_PERROS token is loaded.
- L12 Incident: sales endpoints 500 (P2022 sales.deliveryMethod missing) after backend restart — slice-2 worker had regenerated the shared Prisma client. Backend fixed by running :3003 from an isolated main worktree. Not a frontend defect.
- L13 Owner: «el selector de colonias funciona bien, sin embargo quisiera platicar la posibilidad de tener ese selector en mas lados, selector de estado, municipio, colonia, y ya.. creo.. pero eso anotalo para despues, no nos desviemos.» Follow-up (not this feature): CP-driven state/municipality/colonia selectors in other address forms (customer addresses, sale address); /shipping/locations already returns state + municipality.
- L6 Skydropx credentials: production credential revoked 2026-09 (chatbot memory #9602); backend dev .env has SKYDROPX_* pointing to pro.skydropx.com (unknown if revoked one). Owner to check active credentials in panel; sandbox is a separate domain.
