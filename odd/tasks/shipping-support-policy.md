# Configurable shipping support policy («apoyo de envío») — POS side

The fixed $120-per-piece shipping credit becomes a configurable, versioned policy shared by the POS and the chatbot, with fast per-order presets in the POS, a free-shipping upsell and a report.
Backend proposal: `houndfe-backend/docs/proposals/shipping-support-policy.md` v1 (§11), summarized in L3. Backend slices 1–3 can ship now; 4–5 wait for the chatbot.

## Specs

- S1 Owner request (verbatim): «sinceramente ni si quiera ellos estan seguros de cual es la regla fija, y eso es porque no la hay.. es la verdad, a veces hay mas apoyo, a veces menos, a veces se decide en el momento, etc.. entonces lo que quiero es hacer que esto se pueda configurar, que sea muy moldeable, tal vez en algun aparatado de configuracion tener valores "predeterminados" que se ocupen muy seguido pero poder cambiarlos.. y aqui hay que pensarlo y hacerlo bien porque el chatbot tambien esta incluido en esto claro..»
- S2 Rule types configurable as default: per piece ($X per piece with final price > $Y), free shipping from an order total, percentage of the shipping cost, fixed amount per order (plus none).
- S3 Several active rules: the largest support wins (MAX), never summed. Support never exceeds the shipping cost; optional max per order (empty at first).
- S4 Applies to carrier and/or own-route surcharge, configurable; seeded version 1 = both (today's behavior).
- S5 Same policy for POS and chatbot. The chatbot escalates to a person when out of normal, with configurable limits (order total above $X, support above $Y), empty at first.
- S6 Who configures: a new permission (owner rule: «el usuario que tenga el permiso (nuevo permiso), esto debe ser asi en todo el sistema, no hay (o no deberia haber) nada en el sistema que se pueda hacer con un "rol" especifico, solo con permisos.»).
- S7 POS per-order adjustment presets: «Envío gratis», percentage, amount, «Volver al predeterminado», with mandatory reason and audit (server-side presets).
- S8 Upsell «te faltan $X para envío gratis» in POS and chatbot when a free-shipping rule exists.
- S9 Report of support granted in v1 (period, channel, rule).
- S10 Policy is versioned; changing it never alters existing quotes or sales; history with actor; preview «¿cuánto apoyo daría?».
- S11 Design first (owner chose «Diseños de la pantalla de apoyo de envío»).

## Tasks

- T1 Design directions on the canvas (S1–S11): `design/shipping-support-policy/`. Route: worker. DONE — owner chose A (01-reglas-y-prueba.html). Commit: d6093158
- T2 Policy settings screen (GET/PUT/versions/preview) — backend slice 1; design 01-reglas-y-prueba.html (direction A), mobile from 06. Route: worker (built against handoff 40). Commit: see L10. Live check pending.
- T3 POS order summary: support breakdown, presets, upsell — backend slice 2. Commit: —
- T4 Report screen — backend slice 3. Commit: —

## Log

- L1 2026-12-03 owner: see S1. Context: pending «antes de salir a producción» about whether the $120 credit applies to surcharge zones.
- L2 Owner decisions via structured questions: types S2; same config POS+bot; bot escalates with configurable limits; new permission (S6 verbatim); Q1 MAX; Q2 surcharge configurable; Q3 max per order optional empty; Q4 bot limits empty; Q5 report in v1; Q8 upsell in bot and POS. FE Q6: server-side presets.
- L3 Backend proposal v1 (summary, not read directly): one active versioned immutable policy per tenant; rules[] NONE | PER_PIECE {amountCents, minUnitPriceCents} | FREE_FROM_TOTAL {minOrderTotalCents} | PERCENT_OF_COST {percent} | FIXED_PER_ORDER {amountCents}; combine MAX; appliesTo {carrier, ownRouteSurcharge}; maxPerOrderCents?; botEscalation {orderTotalAboveCents?, supportAboveCents?}. Endpoints GET /shipping/support-policy, GET …/versions (actor), POST …/preview, PUT (publishes new version), GET …/report?from&to&groupBy=day|channel|rule. Permissions read:ShippingSupport / manage:ShippingSupport (no role default). Quote options gain support {policyVersion, breakdown, cappedBy, freeShippingRemainingCents}; order.shipping too. PUT /sales/:id/shipping-charge accepts {preset: FREE|PERCENT|AMOUNT|DEFAULT, value?, reason} exclusive with chargeCents (update:ShippingCharge). Chatbot: SHIPPING_CHARGE human decision, support {policy, label}; deploy bot first. Version 1 seeded with $120 per piece > $500.
- L4 Owner: «Diseños de la pantalla de apoyo de envío» before implementing.
- L5 Owner approved backend implementation (branch feat/shipping-support-policy, contract v1 e56eadbb). Slice 1 in progress (model, engine, seed v1, permissions, GET/PUT/versions/preview; POS and bot results identical to today). Handoff 40 pending. Slices 4–5 wait for chatbot acceptance deploy.
- L6 T1 design: design/shipping-support-policy/ 01 A reglas y prueba (recommended), 02 B frases y simulador, 03 C resumen y borrador guiado, 04 POS resumen y ajuste, 05 reporte, 06 móvil y estados. Assumptions to confirm with backend: preset AMOUNT = support amount (matches backend formula); test order allowed with read-only permission?; both «Aplica a» off = Sin apoyo; report row «Ajuste de gerente» and «pedidos sin apoyo». Canvas opened by parent. Awaiting owner choice.
- L7 Backend contract §12 confirmed: preview needs only read:ShippingSupport and accepts optional draft `policy`; appliesTo both false accepted with warnings ["NO_SUPPORT_APPLIES"]; canonical «Sin apoyo» = rules [{type:"NONE"}] ([] → 400 SUPPORT_POLICY_INVALID {field:"rules", rule:"EMPTY"}); PUT requires expectedVersion → 409 POLICY_VERSION_CONFLICT {currentVersion, current}; report groupBy=rule adds MANUAL_ADJUSTMENT and NO_SUPPORT groups with order counts; versions {version, active, publishedAt, actor|null, note, rules, appliesTo, maxPerOrderCents, botEscalation, changes: string[] (Spanish summary)}.
- L9 Backend slice 1 deployed on dev :3003 (main e34934c4; handoff copied to odd/handoff/40-shipping-support-policy-config.md): v1 auto-created on first read; POS and bot already quote through the policy with identical results (1,296-case differential test); winningRule null when support is 0; preview draft errors prefixed «policy.»; manage implies read; no role gets the permissions by default (assign in Admin → Roles).
- L8 Owner chose direction A via canvas handoff «Implement the design artboard design/shipping-support-policy/01-reglas-y-prueba.html» (tradeoff: fixed 404 px test panel recalculating with the draft; publish = save bar + confirm with diff; history in a side panel; on tablet the test panel drops below). Handoff reported in_progress.
- L10 T2 built: tab «Apoyo de envío» (rules, Aplica a, tope, bot limits; fixed 404 px preview ≥1280 px, below on tablet/phone; save bar + confirm with changes + note; 400/403/409 rebase; Historial slideover); CASL ShippingSupport (parent added the AppSubject union line). shipping+guards+authorization 97 files / 1144 tests exit 0, type-check 0. Follow-ups: route /sistema/envios is guarded by read:ShippingSettings only — users with only ShippingSupport can't open it (needs any-of route/nav permission, shared router change); skipped design bits: sample chips, history «Ver», phone «Probar» sheet.
