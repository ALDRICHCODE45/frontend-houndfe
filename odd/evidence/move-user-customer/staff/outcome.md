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
