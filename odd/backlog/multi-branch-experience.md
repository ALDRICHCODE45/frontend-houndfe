# Backlog: multi-branch experience (sucursales sin fricción)
Status: idea to discuss with the owner; NOT scheduled. Must be implemented («se tiene que implementar si o si»).

## Owner (verbatim, 2026-12-07)
«igualmente anota para despues una idea que tengo en la cabeza y que se tiene que implementar si o si, y es que hoy en dia pulpos tiene las sucursales como un filtro mas, un campo mas en el produco y puedes filtrar, pero no es como nosotros que literalmente tenemos todo en distintos "sistemas" (es un decir) dentro del sstema, es como cambiar de "entorno" y eso puede ser una ventaja grande o introducir mucha friccion al usuario en comparacion a lo que ya estan acostumbrados mis clientes.. Estoy convencido de que debe de existir la posibilidad de "duplicar" o "mover a" otra/s sucursales diferentes recursos, hacer transpasos de ciertas cosas a otras sucursales, etc.. al final del dia, los "tenants" de este sistema no son mas que sucursales para el mismo cliente, nada mas y hay que platicar de todo lo que se podria hacer y que puede ayudarle mucho al cliente para reducir la friccion y que esa "separacion" que el sistema actual hace de las sucursales se siente como una ventaja en lugar como friccion que resolver.. me sigues?? anotalo por favor.»

## Context
- Today each tenant = one branch of the same client, isolated like a separate environment (switch branch to see its data). Brands/categories are already global (backend, 2026-12-06). Clients come from Pulpos, where the branch is just a field/filter.
- Related backlog: Pulpos data import; label printing (odd/tasks/barcode-assignment.md «Later»).

## Ideas to discuss (agent notes, not decisions)
- Copy / move resources to one or more branches: products (with prices, variants, barcodes, images), promotions, price lists, payment methods, roles, settings (POS, shipping, chatbot hours, work calendar).
- Stock transfers between branches (send/receive, in transit, kardex on both sides).
- Cross-branch views for owners: consolidated sales, stock per branch for a product, customers shared or per branch, global search across branches (permission-gated).
- «Apply to all branches» pattern already exists for chatbot settings (ChatbotSettingsAllBranches): generalize it.
- Templates: create a new branch from an existing one.
- Permissions per branch vs. cross-branch permissions (owner rule: permissions, never roles).

## Owner clarification (verbatim, 2026-12-11)
«No no no, veo que te estas confundienso demasiado sobre lo que te plantee, La idea NO ES QUE UNA SUCURSAL FUNCIONE como un campo o un filtro, eso es incorrecto, la idea es que cada sucursal se encuentre aislada de la otra (como ahora) pero reducir la friccion al maximo para poder tener cosas "compartidas" o los mismos recursos en distintas sucursales, por ejemplo, crear productos en multiples sucursales al mismo tiempo pero tal vez con un stock distinto en cada una, poder "mover" ventas o mover usuarios a otras sucursales tal vez porque se equivocaron y estaban en la sucursal distinta, identificar todos esos casos a los que mi cliente se podria enfrenter y pensar en la mejor forma de resolverlos, LA IDEA PRINCIPAL SERIA QUE CADA SUCURSAL SE OPERE DE FORMA INDEPENDIENTE, PERO QUE EL SISTEMA TE OFREZCA FORMAS SUMAMENTE INTUITIVAS Y FACILES DE OPERAR DISTINTAS SUCURSALES (INCLUSO TODAS) AL MISMO TIEMPO, me sigues?? que la friccion sea minima. no se si me explico...»

Rule: isolation stays (each branch operates independently); the goal is low-friction multi-branch operations on top of it. The branch is NOT a field/filter.

## Owner answers (verbatim, 2026-12-11)
- Products: «El tema es que planteas aqui solo cieras cosas con "relacion", pero quiero que seas un poco mas detallado y que tengas en cuenta SIEMPRE en todas tus preguntas, que en este sistema vale mas la personalizacion que la bipolaridad, no es una cosa u otra, si el cliente puede elegir libremente esa es la mejor opcion, entonces.. cuando se crea un producto, un usuario con los permisos correctos (en las dos sucursales) y que pertenezca a mas de una sucursal, puede decidir si crear exactamente el mismo producto en la otra sucursal o si quiere editar algunos campos para esa sucursal, y cuando el usuario decide que si, entonces ese producto queda con la "relacion" que mencionas?? y cada vez que el usuario edite ese produco (cualquier campo posible de edicion) en cualquier sucursal, le preguntara si quiere editarlo tambien en la otra sucursal, estoy en lo correcto?»
- Customers: «El mismo principio.. pero en este caso creo que es un poco distinto.. porque estamos hablando de clientes.. yo creo que debe ser separados por sucursal, al final de cuentas si hay dos "Roberto" en dos sucursales distintas, cuando queramos sacar reportes de "que cliente nos compro mas este semestre" no vamos a poder saber bien, en cambio si son por sucursal y lo podemos "copiar" lo que creo es que se pueden abrir posibilidades interesantes, al momento de que se copie "el cliente", la ui del sistema deberia de decirle al usuario que es el mismo de "x" sucursal porque se copio, en cambio, si un dia un usuario crea un cliente con el mismo "numero de telefono" o el mismo "correo" que ya existe en un cliente de otra sucursal, le pregunta.. "oye, este correo o este numero ya existe en un cliente en 'x' sucursal, son clientes distintos o son el mismo??" y en los dos casos, deberia de ser visible si es distinto o el mismo cliente.. esto es solo una ida.. ayudame a pulirla.»
- Move sale: «Corrige todo (Recomendado)» — returns stock to origin, deducts at destination, moves the cash movement; audited with reason.
- Start with: «Productos en varias sucursales».

Design rule (owner): personalization over either/or — when the client can choose freely, that is the best option. Apply to every question.

## Owner answers, round 2 (2026-12-11)
- Linked customers' credit and store credit: «Configurable por el negocio (Recomendado)» — a setting decides per-branch or shared between linked customers; default per-branch.
- User without access to the branch where the phone/email exists: «Nombre y sucursal, nada más (Recomendado)» — may link, sees no history/data of that branch.
- «Aplicar también en» on linked product edit: «Por sucursal, con detalle opcional (Recomendado)» — pick branches; «ver detalle» excludes single fields.
- Initial stock when creating in several branches: «Una fila por sucursal en el alta (Recomendado)» — empty means 0.

## Agreed design (agent proposal accepted by the owner, 2026-12-11)
Products: «También crear en» chips (only branches where the user belongs and may create products); per branch «Igual que aquí» (default) or «Personalizar» (any field); stock always per branch; result is linked products («En 3 sucursales», jump between them). Every edit asks «¿Aplicar también en…?» listing changed fields, warns when a branch has its own value; per-user preference: ask (default) / always all / never; branches without permission stay untouched and are reported. Also: link existing products (SKU/barcode suggestions, bulk, useful for the Pulpos import), bulk «Copiar a», unlink, variants/archive ask too.
Customers: per branch; «Copiar a» creates a linked copy («Mismo cliente que en Centro»), choosing what is copied (data, addresses, pets, notes). Phone/email match in another branch asks: «Es el mismo» (link + offer its data) / «Es otro cliente» (marked distinct, visible, never asked again) / «Decidir después» (possible-duplicates inbox). Reports count linked customers as one person with per-branch breakdown. Linked edits ask like products.

## Owner (verbatim, 2026-12-11)
«BTW: la ui de todo esto tiene que tener un excelente nivel, aplicando reglas de ux/ui importantes con investigacion previa tuya sobre estandares en el mercado. Si, coordina asi con el backend, y arranca con las propuestas de diseno.»

## Market research (2026-12-11, agent)
- Shopify: one product, stock tracked per location; product form «Inventory → Edit locations» with starting quantity per location; POS product screen shows stock at other locations to save the sale. (help.shopify.com multi-managed-inventory; changelog 2019-02-18)
- Square: one item across locations; price override per location set from «Price (…) → Add price override», multi-select locations in one step, review modal; list shows «Varies by location»; overrides grouped by location. (Square support 8242)
- Lightspeed S-Series: «create items in all linked locations» — a single owner-only checkbox (all-or-nothing). We go further: per-branch choice + per-branch overrides.
- Odoo multi-company: shared product with company-specific fields; UX advice: keep the current company context obvious and flag fields that vary per company.
- Duplicate handling (HubSpot-style frameworks, DuplicatePanel pattern): search-before-create as the user types; say WHY each candidate matched (phone/email); offer open / link / «not a duplicate»; scheduled detection only surfaces candidates, never acts; users fear breaking data → design for reassurance (show the outcome before confirming).
- Bulk/cross-store edits (PIM, Shopify bulk editors): preview every pending change (record, field, old → new) before committing; audit trail per change; «restore inheritance» for overridden fields.
Takeaways for HoundFe: branch context always visible; «Varía por sucursal» indicator on fields that differ; per-branch rows with defaults = «Igual que aquí»; diff preview (old → new per branch) in «Aplicar también en»; specific action labels (no «Aceptar»); never block the save of the current branch on other branches' failures; per-branch result summary.

## Move a sale to another branch — owner decisions (2026-12-14)
Owner asked first: «con lo que ya esta decidido, que, segun tu es mover una venta a otra sucursal cierto? antes de continuar directamente, dime como funcionaria la features». Agent explained the flow (detail ⋮ «Mover a otra sucursal…», member + per-branch permission in both branches, mandatory reason, preview of products/stock/customer/money/folio, all-or-nothing, «Movida a/desde …» trail in both histories and kardex; complex sales — invoice, returns/refunds, cancelled, abonos/credit, store credit, shipping with a bought label, lots/bulk — blocked with the reason in words). Answers:
- Money: «Se mueve a una caja abierta del destino (Recomendado)» — leaves the origin till with its record and enters an open till of the destination that the user picks; no open till there → cannot move until one is opened.
- Folio: «Nuevo folio en destino + rastro (Recomendado)» — next folio in the destination; the origin folio stays as «Movida a Norte» with a link; no folio disappears.
- Products not linked in the destination: «Ofrecer copiarlo ahí mismo (Recomendado)» — create a linked copy (no stock) or pick an existing one to link, then move.
- Not enough stock in the destination: «Permitir con aviso (Recomendado)» — moves anyway, destination may go negative, the preview says so.
Earlier decision (2026-12-11): «Corrige todo (Recomendado)».
