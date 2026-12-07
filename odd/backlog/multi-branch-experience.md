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
