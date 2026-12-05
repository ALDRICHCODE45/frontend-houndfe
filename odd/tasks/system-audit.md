# System audit + client meeting guide (2026-12-05)

Read-only audit of the whole HoundFe ecosystem (backoffice, POS, public catalog) on local dev (FE preview :4173 built --mode development, backend :3003, dev DB with disposable data). Findings are reported, never fixed. Plus a non-technical meeting guide.

## Specs

- S1 (owner, verbatim): «quiero probar todo el sistema, quiero que tu lo pruebes, basicamente hacer una auditoria sobre todas las funcionalidades existentes actualmente en el sistema, quiero que fallas funcionalidad por funcionalidad paso a paso ocupandola y probandola, comparandola con "Que es lo que deberia hacer" contra "Que es lo que hace" en la realidad, ejecuta un reporte sobre todo, tu auditoria va a ser sobre funcionalidad y sobre ux/ui»
- S2 (owner, verbatim): «cualquier error que encuentres, no lo arregles, escribelo en tu reporte, y al final, lo arreglamos coordinandonos con los agentes respectivos necesarios»
- S3 (owner, verbatim): «es importante que no pruebes nada que tenga que ver con el chatbot, esas pruebas las tengo que hacer yo» + answer «Solo lo que manda mensajes»: backoffice screens about the chatbot (inbox, settings) may be inspected, but never trigger anything that reaches WhatsApp (no «Enviar plantilla», no live-chat messages, no taking conversations, no resolving requests that notify the customer).
- S4 (owner, verbatim): «es importante que me ayudes a crear una guia de reunion … cada apartado del "ecosistema" como se contecta entre si, que capacidades tiene, pero para personas no tecnicas, porque mis clientes no son tecnicos, en esa guia quiero que hables de funcionalidades y como reproducirlas, nada mas..»
- S5 (owner answers): environment «Local con la base de dev (:3003)»; access: «te doy las credenciales de admin en local … y tu te encargas de crear los usuarios que necesites, pero es importante que valides todo y la vista de todos los "roles" con los permisos pertinentes necesarios»; money/external actions: «usar sandbox si esta configurado» (if a provider is not sandbox, stop before paying and report).

Credentials: /tmp/houndfe-audit/admin.txt (outside the repo; never commit or print).

## Tasks

- T1 inventory — done (explore).
- T2 roles matrix — done (findings/roles.md).
- T3..Tn 11 area audits — done.
- Tr report — done.
- Tg guide — done.

## Log

- L1 (2026-12-05, owner): «Bien hermano, perfecto, mira, ahroa estoy con el chatbot haciendo algunos cambios y arreglos, lo que quiero ahora es hacer un punto de situacion de todo este ecosistema, quiero probar todo el sistema, quiero que tu lo pruebes, basicamente hacer una auditoria sobre todas las funcionalidades existentes actualmente en el sistema, quiero que fallas funcionalidad por funcionalidad paso a paso ocupandola y probandola, comparandola con "Que es lo que deberia hacer" contra "Que es lo que hace" en la realidad, ejecuta un reporte sobre todo, tu auditoria va a ser sobre funcionalidad y sobre ux/ui, cualquier error que encuentres, no lo arregles, escribelo en tu reporte, y al final, lo arreglamos coordinandonos con los agentes respectivos necesarios, es importante que no pruebes nada que tenga que ver con el chatbot, esas pruebas las tengo que hacer yo, ya que el bot en produccion solo funciona con un numero de prueba, yo le voy a mandar los mensajes y hare las pruebas respectivas, ademas de eso, es importante que me ayudes a crear una guia de reunion, ya que en un tiempo tendra una reunion con el cliente que usara este "ecosistema" y quiero estar completamente empapado de como funciona cada cosa, entonces a la par de hacer ese reporte, por favor haz tambien esa guia, cada apartado del "ecosistema" como se contecta entre si, que capacidades tiene, pero para personas no tecnicas, porque mis clientes no son tecnicos, en esa guia quiero que hables de funcionalidades y como reproducirlas, nada mas.. alguna duda??»
- L2: answers S5 (local dev; admin creds given; «usar sandbox si esta configurado»; chatbot = «Solo lo que manda mensajes»).
- L3: admin login verified against :3003 (superadmin, no OTP).
- L4: audit done 2026-12-05 — 11 areas, 260 findings (2 Crítico · 27 Alto · 120 Medio · 111 Bajo). Report odd/audit/reporte-auditoria.md; guide odd/audit/guia-reunion.md (built from odd/audit/guia-reunion/*.md); per-area findings/guia in odd/audit/findings, odd/audit/guia. Screenshots (1,706 PNG, 156 MB) stay local in odd/audit/shots (repo convention: evidence PNGs are not committed). Test data cleanup checklist: report §8.
