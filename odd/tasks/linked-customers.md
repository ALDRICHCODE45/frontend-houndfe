# Linked customers across branches
Customers stay per branch (isolated); this adds «Copiar a», duplicate detection by phone/email with a visible «mismo / distinto» decision, linked edits that ask like products, a possible-duplicates inbox, and a business setting for shared credit/store credit.
Backend contract: docs/frontend-handoff/76-clientes-vinculados.md in ../houndfe-backend (pending). Background, owner quotes and market research: odd/backlog/multi-branch-experience.md. Patterns to reuse: design/system.md «Patterns from linked products across branches».

## Specs
- S1 Isolation (owner, verbatim): «LA IDEA PRINCIPAL SERIA QUE CADA SUCURSAL SE OPERE DE FORMA INDEPENDIENTE, PERO QUE EL SISTEMA TE OFREZCA FORMAS SUMAMENTE INTUITIVAS Y FACILES DE OPERAR DISTINTAS SUCURSALES (INCLUSO TODAS) AL MISMO TIEMPO» · «que la friccion sea minima».
- S2 Personalization (owner, verbatim): «en este sistema vale mas la personalizacion que la bipolaridad, no es una cosa u otra, si el cliente puede elegir libremente esa es la mejor opcion».
- S3 Customers per branch, copy and duplicates (owner, verbatim): «yo creo que debe ser separados por sucursal, al final de cuentas si hay dos "Roberto" en dos sucursales distintas, cuando queramos sacar reportes de "que cliente nos compro mas este semestre" no vamos a poder saber bien, en cambio si son por sucursal y lo podemos "copiar" lo que creo es que se pueden abrir posibilidades interesantes, al momento de que se copie "el cliente", la ui del sistema deberia de decirle al usuario que es el mismo de "x" sucursal porque se copio, en cambio, si un dia un usuario crea un cliente con el mismo "numero de telefono" o el mismo "correo" que ya existe en un cliente de otra sucursal, le pregunta.. "oye, este correo o este numero ya existe en un cliente en 'x' sucursal, son clientes distintos o son el mismo??" y en los dos casos, deberia de ser visible si es distinto o el mismo cliente».
- S4 Agreed design (owner accepted 2026-12-11): «Copiar a» creates a linked copy («Mismo cliente que en Centro»), choosing what is copied (data, addresses, pets, notes). Phone/email match in another branch asks: «Es el mismo» (link + offer its data) / «Es otro cliente» (marked distinct, visible, never asked again) / «Decidir después» (possible-duplicates inbox). Linked edits ask like products.
- S5 Privacy (owner): «Nombre y sucursal, nada más (Recomendado)» — a user without access to the other branch sees only the name and branch; may link, sees no history/data there.
- S6 Money (owner): «Configurable por el negocio (Recomendado)» — a business setting decides whether credit and store credit are per branch or shared between linked customers; default per branch.
- S7 UI quality (owner, verbatim): «la ui de todo esto tiene que tener un excelente nivel, aplicando reglas de ux/ui importantes con investigacion previa tuya sobre estandares en el mercado.» and «recuerda que tambien tienes que validar que todo se vea bien, que sea excelente a nivel de ux/ui y que siga tu system design».
- S8 Delivery bar (owner, verbatim): «si ya lo probaste completamente tanto con tests como con playwrite en profundidad, cubriste edge cases, etc.. si, adelante.»

## Tasks
- T1 S1-S7 design proposals in design/linked-customers/ (recommended direction + phone/states, reusing linked-products patterns) — writer — no commit
- T2 S3-S5 implementation — blocked on backend doc 76; split into work units by backend phase
- T3 S6 shared credit/store credit setting — blocked on backend doc 76

## Log
- L1 (2026-12-12) Owner: «Con lo que sea hermano, si las desiciones ya estan tomadas y no necestias ninguna desicion de producto mia, adelante con lo que sea.» Agent chose linked customers (decisions S3-S6 already taken, see odd/backlog/multi-branch-experience.md). Branch feat/linked-customers in worktree ../frontend-houndfe-linked-customers. Report-only defaults the agent takes (owner may override): the possible-duplicates inbox lives under Clientes; the shared-money setting lives in Sistema with the other business settings; reports «cliente que más compró» counting linked customers as one person is out of this feature (reports module), noted for later.
