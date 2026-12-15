# T3 staff side: live check (2026-12-15)

Setup: FE `feat/move-user-customer`. Vite ran from the repo root on 127.0.0.1:5194 with `VITE_API_BASE_URL=http://localhost:3003`, the dev backend with doc 80 phase 1 (ac1f8096). User manager@houndfe.com, member of Centro, Norte, Sur and Integration Baseline. Only «Prueba …» data was created, and no existing record was edited.

## Live and verified
- **S8, create a user with «Sucursal»:**
  - `GET /admin/users/create-options` filled the chips. «Sucursal Centro · aquí» came preselected, and each chosen branch got one roles list with nothing preselected.
  - Trying to create with no roles said «Elige al menos un rol en Norte.» on the branch that was missing them.
  - Created «Prueba Muc Uno» (prueba.muc.uno@huellitas.test) in Centro (Vendedor) and Norte (Cajero). The server answered `POST /admin/users` with 201 and body `memberships[]`. The toast read «Usuario creado · prueba.muc.uno@huellitas.test · en Centro y Norte».
  - Creating the same email again showed «Ya existe un usuario con ese correo» with the hint «Si es la misma persona, agrégala como miembro desde Sucursales › Miembros.»
  - No horizontal overflow at 390 or 1440.
- **S6, the row ⋮:** with live `move:User` and 4 memberships, the menu read «Editar, Cambiar contraseña…, Ver reporte de ventas, Mover a otra sucursal…, Desactivar…».
- **S10 #5:** the roles screen shows «Mover empleados a otra sucursal» with its description, which says both branches are needed. The «Acceso total a usuarios» note is visible only where the editor can grant `manage:User`. Otherwise the row shows the existing «No puedes otorgar permisos que tú no tienes» instead of the description.

## Not live yet (unit-tested only)
- **Phase 2:**
  - Eligibility, preview and the move itself: `GET /users/:id/move/eligibility` answers 404. The panel now says «Mover empleados todavía no está disponible en el servidor. No se cambió nada.» A 404 that carries a domain code still says the person left.
  - `MEMBERSHIP_MOVED`.
- **Phase 4:**
  - `GET /admin/users?moved=out` answers 400 (whitelist). «Movidos a otra sucursal» shows «Este filtro todavía no está disponible».
  - `GET /users/:id/moves`.

## Screenshots
- `s8-create-{dark,light}-{1440,390}.png`, `s11-moved-{dark,light}-{1440,390}.png` and `s6-menu-{dark,light}-{1440,390}.png` are the light/dark × 1440/390 sweep.
- The `s8-create-*` sweep files were taken before fc39a7f0, so they do not show the missing-roles message after a first attempt with profile errors.
- Five screenshots that were captured in light theme had "dark" in their names and were renamed to `-light-`: `s2-panel-phase2-not-live`, `s6-row-menu`, `s8-create-missing-roles`, `s8-create-two-branches` and `s11-moved-filter-not-live`, all at 1440. Screenshots are excluded from git (`.git/info/exclude: odd/evidence/**/*.png`) and stay local; only this note is versioned.

# Phase 2 live check (2026-12-15, backend e358d02d)

Setup: the same Vite (127.0.0.1:5194 → :3003), with manager@houndfe.com acting from Centro. A second browser context (390 wide) was logged in as the «Prueba» user who was moved. Screenshots are in `live2/`.

| S# | Check | Result |
|---|---|---|
| S6 | ⋮ «Mover a otra sucursal…»; eligibility asked once when the panel opens (`01`) | PASS |
| S6/S4 | Person blockers in words on Super Admin, read only: SUPER_ADMIN, INSUFFICIENT_RANK, OPEN_TILL with «Ir a Caja»; per-destination INSUFFICIENT_RANK on its card; primary «Revisar de nuevo» (`17`) | PASS, after fix c3d27ea9 (the destination INSUFFICIENT_RANK was not in words before) |
| S3 | Roles picked by hand, none preselected; «Ya está en Norte … reemplazan» and «Hoy en Norte tiene Cajero» (`02`, `20`) | PASS |
| S4 | 2 and then 3 «Prueba» drafts; per-group and per-item selectors; one draft reassigned to Prueba Muc Uno; ORPHANED_WORK shown as a sentence (`03`, `05`) | PASS |
| S2 | «Sale de Centro» (default) and «Se queda en las dos» previews; a stay commit keeps the person in the Centro list, toast «Sigue en Centro y ahora también entra a Norte» (`04`, `18`, `19`) | PASS |
| S2 | Commit: one POST `/users/:id/move` with an `Idempotency-Key`, 201; the person leaves the list; toast «Prueba Muc Tres quedó en Sucursal Norte · Salió de Centro. 3 se quedaron a su nombre.» (`07`, `12`) | PASS |
| S11 | 409 CONFLICT `changed:["openWork"]` (a new draft created after the preview): «No se movió nada … Cambió el trabajo pendiente», «Cambió» on section 3; «Revisar de nuevo» kept the reason and roles and showed 3 drafts (`11`) | PASS |
| S7 | MEMBERSHIP_MOVED → «Te movieron a Sucursal Norte» → `POST /auth/refresh {refreshToken, targetTenantId}` 200 → `GET /auth/me` 200 → reload → banner «Ahora estás en Sucursal Norte · Te movieron desde Sucursal Centro. Aquí puedes: Cajero y Receptor.» (`08`, `09`, `14`) | PASS after 4 fixes (below) |
| S7 | Expired access token: a forged expired JWT went through the proactive refresh, which answered 403 MEMBERSHIP_MOVED, then the notice, the switch and the banner (`13`, `14`) | PASS |
| S7 | Move to nowhere: moved Centro→Norte, then the Norte membership removed; `movedTo: null` → «Ya no estás en ninguna sucursal» → `/login?notice=sin-sucursal` with the sentence (`15`, `16`) | PASS |

Fixes found live:
- ec6cc77c: `/auth/me/permissions` answers 200 `[]` to a moved person, so the session ended on /403 with no notice. An empty permission list now probes `/auth/me` (in the store and once per token in the router guard).
- 5f6151f2: the auth layout nests a second UApp, which drew the notice twice. Now only one instance shows.
- 7f3770f4: after «Continuar» from /403, the app goes to `/` of the new branch instead of reloading /403. The banner only mounts in the dashboard layout.
- 17b6cd02: the banner said «desde Sucursal Norte». The origin is now read before the switch.

Notes:
- Some backend `message` texts use voseo, for example «Super tiene permisos que vos no tenés.» and «No te podés mover a vos.». The FE shows its own copy for every known code. It shows the server text only for OPEN_TILL / CASH_IN_HANDS details and for unknown codes.
- `/users/:id/moves` and `moved=out` are phase 4 and were not checked.
- A notice that appeared late during the expired-token run was a test artifact: a synthetic `focus` event does not trigger refetches, so the notice waited for the next poll.

Leftovers on dev:
- Users, all `@huellitas.test`, password PruebaMuc123!:
  - Prueba Muc Uno: Centro and Norte.
  - Prueba Muc Dos: moved to Norte; drafts 89f8b47e… (reassigned to Prueba Muc Uno), e0adf7b9…
  - Prueba Muc Tres: moved to Norte; 3 drafts 7f64138a…, 8e145857…, ba0827b3…
  - Prueba Muc Cuatro: moved to Norte, then its Norte membership was removed; it belongs to no branch.
  - Prueba Muc Cinco: moved to Norte with Cajero and Receptor.
  - Prueba Muc Seis: in both Centro and Norte (Receptor).
- Draft sales: the empty «Prueba» drafts listed above, all in Centro.
- StaffMove rows for those moves.

# Phase 4 live check (2026-12-15, backend 80335f2c)

The same setup as the phase 2 check. Screenshots are in `live4/` (`live4/duplicates/` holds earlier captures of the same views).

| S# | Check | Result |
|---|---|---|
| S11 | «Movidos a otra sucursal» lists Cinco, Cuatro, Dos and Tres (and Siete after its move) with «Movido a Sucursal Norte · fecha · por Manager Centro»; light/dark × 1440/390; no overflow (`01-*`) | PASS |
| S11 | Search by name or email only: a field «Buscar por nombre o correo…» with the hint «Aquí solo se busca por nombre o correo.»; «muc.tres» left only Prueba Muc Tres. The rest of the table's filters do not appear in this view (`01-*`) | PASS (feature added test-first, 5215761e) |
| S11 | Read-only history of a moved person: «Movido a Sucursal Norte · por … · fecha», «Solo lectura: ya no es miembro…», then «Historial de sucursales»: «Movido de Sucursal Centro a Sucursal Norte · Salió de Centro. Roles: Vendedor → Cajero. · Motivo: …» (`02-*`) | PASS |
| S11 | «Historial de sucursales» in the edit panel of Prueba Muc Seis: «Se quedó en las dos. Roles en Norte: Receptor.» (`03-*`) | PASS |
| S7 | A new move (Prueba Muc Siete, through the panel, one POST with 201). In the second context: notice → `POST /auth/refresh` with the target branch → `/auth/me` → `/auth/me/permissions` 200 → banner «Te movieron desde Sucursal Centro. Aquí puedes: Cajero.» (`04`, `05`). The empty-list fallback and its tests stay. | PASS |
| — | STAFF_MOVED: the manager sees «Empleado movido a otra sucursal · Prueba Muc Siete: de Sucursal Centro a Sucursal Norte, por Manager Centro · Motivo: …» labeled «Empleado movido», as a button that opens nothing (no ids). Siete sees «Te movieron a Sucursal Norte» in Norte (`06`, `07`) | PASS (94ad0b64) |
| — | CUSTOMER_MOVED (produced by the customer writer's move, only read here): «Cliente movido a otra sucursal · … 3 cotizaciones pasaron con folio nuevo …», labeled «Cliente movido», links to `/pos/customers/<id>` (`07`) | PASS (94ad0b64) |

Response shapes on :3003 match the readers: `/users/:id/moves`, the `moved=out` rows and the read-only detail (`readOnly: true`, `roles: []`).

New dev leftover: Prueba Muc Siete (prueba.muc.siete@huellitas.test / PruebaMuc123!), moved from Centro to Norte as Cajero, with its STAFF_MOVED notices.

# Independent-verify fixes (2026-12-15)

Screenshots are in `verify/`.

- **HIGH, logout from the notice (dbba1c3f):**
  - Live: Prueba Muc Siete was moved back from Norte to Centro with an open session. The access token was set to an expired one, and the switch request with the target branch was blocked so the switch failed. «Cerrar sesión» then ran a renewal that answered 403 MEMBERSHIP_MOVED.
  - Result: `/login`, with access token, refresh token and user all `null` in storage, still on `/login` 3 s later. No loop. PASS (`03`, `04`).
  - The ordinary refresh-failure logout is unchanged (pinned in logout-fence.spec).
- **Copy:** the notice now says «Lo que ya guardaste se conserva. Los cambios sin guardar en esta pantalla se pierden al continuar.» («…al salir.» for the move to nowhere). The panel says «…pasa a Norte; lo que ya guardó se conserva.» (822354a8).
- **Notice drawn over/through:** it was a capture taken mid-fade, with the dialog at opacity 0.84 while 3 animations were still running (`01`). Once the animations finish: opacity 1, z-index 111, and the dialog is the top element at its center (`02`). Not a stacking bug.
- **Router (a2d80302):** a MEMBERSHIP_MOVED permissions failure no longer renders the protected page. An in-app navigation stays where it was; the first navigation of a fresh load lands on /403. Unit-tested only.
- **Permission name (e0bd6b00):** taken from the roles screen label of move:User, «Mover empleados a otra sucursal».
- **/auth/me probe (1231f1f3):** once per session token.
- **Native select (b4f3d46d, then fd follow-up):** the pending-work pickers are now HfCombobox. The native-controls guard passes. Live at dark 1440 and light 390: the list opens on top of the panel with the server's candidates, and picking one updates «1 pendiente · 1 se reasigna» (`05`).

Dev leftovers from this round:
- Prueba Muc Siete moved back from Norte to Centro, which adds one StaffMove row and its STAFF_MOVED notices.
- No move committed from the Prueba Muc Uno panel; it was only opened.
