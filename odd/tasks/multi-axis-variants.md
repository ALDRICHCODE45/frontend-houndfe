# Multi-axis variants (FE for backend handoff 68)
Branch feat/multi-axis-variants. Products get an ordered list of free-named axes and each variant one value per axis; name composed «Chico / Azul». Backend done on its local branch feat/multi-axis-variants (232d18be), not merged and not on dev :3003 yet.

## Specs
- S1 Owner (2026-12-08): «Sí, arranca con las variantes» (answer to: «¿Arranco ya con el frontend de las variantes con varios ejes (handoff 68), mientras el backend prepara recepción de compras?»).
- S2 Handoff 68 business rules are authoritative and quoted there verbatim (odd/handoffs/68-variantes-multi-eje.md «Reglas de negocio» S1–S8): free axis names up to 50 chars, unique per product ignoring case/accents, FE suggests Tamaño, Color, Material, Estilo but any name allowed, no visible limit (backend caps at 20); one required value per axis per variant; no duplicate combinations (409 VARIANT_COMBINATION_DUPLICATE); composed name read-only.
- S3 Handoff 68 «Qué tiene que cambiar el FE» items 1–4 verbatim: types; editor with axes as free names + suggestions, one column per axis, POST axes+options for new products, axes endpoints (add with a value per variant and prefill current name for a first axis, rename, reorder by drag, remove showing the 409 message) for existing products, replace the product with the returned detail after each call; public catalog detail one selector per axis with missing combinations disabled; prefer options/name over option/value.
- S4 Suggested copy (handoff): «Ya existe una variante con esa combinación», «Ese eje ya existe en el producto», «Falta el valor de {eje}».
- S5 Owner UX preference (relayed by backend 2026-12-08): «Siempre lo más configurable y flexible: que el cliente pueda armar sus propias opciones, cambiar y revertir, aunque la curva de aprendizaje sea mayor. Evitar comportamientos fijos.» Permissions never roles; neutral Mexican Spanish; no checkboxes.

## Tasks
- T1 S2–S5 product editor (types, new product axes+options, existing product axes endpoints, composed name, errors) — worker A
- T2 S3 item 3 public catalog detail selector per axis — worker B
- T3 S3 item 4 option/value readers prefer options/name (within product surfaces) — worker A
- T4 Live Playwright once backend runs the branch on dev

## Log
- L1 Owner: S1. Backend peer message (2026-12-08) relayed the Pulpos gap roadmap (receiving O4 next) and S5; handoff 68 copied to odd/handoffs/.
- L2 (2026-12-08) dev :3003 does not serve the branch yet (product detail has no `axes`); live check waits for backend.
- L3 (backend 2026-12-08 23:52): dev :3003 now serves multi-axis (worktree /tmp/houndfe-deploy-main at 59071aa2, migration 20261222000000 applied); product detail returns axes and options. T4 unblocked.
- L4 (backend): products whose variants don't all share one option with unique values (e.g. dev showcase products created by name only, like «Arnés Acolchado») stay axes [] / options [] and work by name. Converting in the UI = adding the first axis (POST /products/:id/axes with a value per variant), which replaces each variant name with its value (handoff 68 §compat). Live test: convert «Arnés Acolchado» (prefill current names) and create a new 2-axis product.
- L5 (live Playwright 2026-12-08, preview → :3003, after 7bdf15d5 + d849b158): «Arnés Acolchado» Presentaciones shows «Agregar eje» + suggestion chips; add «Tamaño» prefilled Chico/Mediano/Grande → POST axes 201; add «Color» Negro/Rojo/Azul → 201, table one column per axis, names «Chico / Negro»; reorder with confirm «¿Cambiar el orden de los ejes?» → PUT 200, names «Negro / Chico»; public catalog /catalogo/centro/p/3dc07955… shows Color and Tamaño selectors, Negro disables Mediano/Grande, choosing Azul jumps to Grande, «Presentación Azul / Grande»; remove Color with confirm → DELETE 200, back to Chico/Mediano/Grande on axis Tamaño. FAIL: new product (/pos/products/new) has no «Agregar eje»; «Agregar variante» opens the old single fixed «Opción» select, so a new multi-axis product (S3: axes + options in POST /products) cannot be created from the UI.
