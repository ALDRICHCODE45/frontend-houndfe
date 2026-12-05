# Chatbot attention settings: tabs + time focus + scheduling badge

Branch `design/chatbot-settings-tabs`. Screen `/sistema/atencion-chatbot` (`src/features/system/chatbot-settings`).
Design: `design/chatbot-settings/02-pestanas.html` (direction B, chosen 2026-12-05).

## Specs

- S1 (owner, verbatim): «no me gusta esta pantalla de configuracion de atencion del chatbot, para mi gusto es muy larga, hay que mejorarla» → owner chose «Pestañas (retomar diseño 02)»: one tab per section (Horario · Fechas cerradas · Plazos · Ventana y plantilla · Agendadas), one panel at a time; the save bar stays global; each tab shows «Modificado» dot or the count of fields to fix; «Guardar» with errors and error-list links switch to the tab that holds the field; the «Horario» tab shows a summary beside it (abierto ahora, próxima fecha cerrada, horas por semana) as local calculation.
- S2 (owner, verbatim): «cuando quiero cambiar el horario, hago click en el numero, pero no resivo feedback del frontend, nada me indica que ya estoy listo para editarlo … como un cambpo de input normal, se que lo estoy editando porque me aparece el cursor, el borde del input se ilumina, etc.. pero aqui no hay nada que me diga que ya lo estoy editando» → time fields show a focus ring on the field and a highlighted active segment while editing.
- S3 (owner chose «Quitar el aviso «Aún sin efecto»»): scheduled conversations already work in backend and chatbot (unit 14; enabled:false by default → 422 SCHEDULING_DISABLED); remove the «Aún sin efecto» badge and the «Se guarda, pero todavía no cambia al chatbot» banner from that section.
- S4 (owner chose «Pedir al chatbot el mensaje de horario real»): request sent to the chatbot session to use configured hours/nextOpenAt in the out-of-hours message. Not frontend code.

## Tasks

- T1 S2 inline — time field focus feedback. commits: bf49cd25 (ring) + this fix (segment tint !important; Nuxt outline compound `focus:bg-elevated` won the merge). Browser: 98/98 checks (odd/evidence/chatbot-settings-tabs/report.json).
- T2 S3 inline — remove scheduling «Aún sin efecto». commit: e7608012 (RED→GREEN, 364 tests)
- T3 S1 worker (context backstop) — tabs layout. commit: ac88dfa7 (folder 23 files / 401 tests; SettingsSideIndex.vue removed by parent). Slice boundary: branch is ~1,100 authored lines in 4 commits (T3 alone ~1,000, mostly specs).
- T4 S4 — done in chatbot fe05841 (merged chatbot main ead80f6; 13,165 tests + e2e 125/125 green per chatbot). Owner must push + deploy chatbot.

## Log

- L1 (2026-12-05, owner): «si claro, ahora lo entiendo, pero algo mas.. no me gusta esta pantalla de configuracion de atencion del chatbot, para mi gusto es muy larga, hay que mejorarla, y algo especialmente molesto para mi, es la configuracion del horario de atencion del chatbot, cuando quiero cambiar el horario, hago click en el numero, pero no resivo feedback del frontend, nada me indica que ya estoy listo para editarlo, solo tengo que escribir el numero y ya, pero no se que lo estoy editando, me explico??? como un cambpo de input normal, se que lo estoy editando porque me aparece el cursor, el borde del input se ilumina, etc.. pero aqui no hay nada que me diga que ya lo estoy editando.. no se si me explico..»
- L2: owner answers: redesign «Pestañas (retomar diseño 02)»; meanwhile «Arreglar el foco del campo de hora», «Quitar el aviso «Aún sin efecto»», «Pedir al chatbot el mensaje de horario real».
- L3: evidence (backend main 0301103a + chatbot main a3b65a5): scheduling live on both sides; bot out-of-hours copy hardcoded (out-of-hours-policy.ts:10-11). Engram #18019.
- L4 (chatbot, 2026-12-05): out-of-hours copy now from businessHours.nextOpenAt in branch timeZone, e.g. «En este momento estamos fuera de horario. Volvemos a atender el lunes a las 9:00 a. m.; ya dejé su solicitud y le escriben en cuanto abramos.» (>6 days: date shown; missing data: no reopen phrase). fe05841 / ead80f6, not deployed.
- L5 (2026-12-05, owner): «Pero lo de las agendas quita el texto que pusiste tambien por favor, ya que hay muchas cosas actualmente que "vienen apagadas" en el bot pero eso lo vamos a resolver en breve.» → scheduling note removed; section shows no note.
- L6: browser verification (synthetic API, :3003 down) 1440/390 light/dark: S1 tabs, S2 ring + active-segment tint, S3 no note — 98/98 pass, 0 console errors. Full suite 21017/21017, type-check 0, build 0 (before the T1 tint fix and L5; the tint fix is config-only).
- L7 (2026-12-05, owner): «eso de que solo hay 3 horarios tambien se va, los horarios los podra configurar un usuario en el sistema» → FE hint removed; chatbot told to drop its local cap of 3.
