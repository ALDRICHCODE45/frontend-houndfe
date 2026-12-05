# Audit brief (shared by every area auditor)

Spec: `odd/tasks/system-audit.md` (read it whole, until `## Log`). This brief is the operating contract.

## Environment (do not change it)

- App: the running build preview **http://localhost:4173** (built `--mode development`, API http://localhost:3003). Never run `pnpm build`, `pnpm preview`, `pnpm dev` or anything that rewrites `dist/` or stops :4173. Never restart or reconfigure the backend.
- Backend :3003 on the owner's **dev DB with disposable data**. Creating, editing and deleting data through the UI is allowed.
- Admin (super admin, no OTP in dev): credentials in `/tmp/houndfe-audit/admin.txt` (line 1 email, line 2 password). Read it at runtime from your script; never print, copy or commit it.
- Browser: Playwright (`@playwright/test` is installed; `import { chromium } from '@playwright/test'`). Log in through the real `/login` form. Desktop 1440×900 for every screen, plus 390×844 for the main screens of your area. Light theme by default; spot-check dark.

## Hard limits

1. **Do not fix anything.** No edits under `src/`, `e2e/`, config or any other repo file outside your allowed surfaces. Every problem becomes a finding.
2. **WhatsApp:** never press anything that sends a message to a customer: «Enviar plantilla», live chat «Enviar», «Enviar respuesta», «Atender»/«Atender de nuevo», resolve/approve/reject actions on chatbot requests, rescheduling a scheduled conversation, changing a hold deadline («Le avisamos al cliente…»). Open the screens, read them and audit the UI; stop before the send. Mark these as «No probado (envía WhatsApp; lo prueba el owner)».
3. **Email is REAL** (Resend). Every email address you type (users, customers, quotation recipients, notification settings) must be `nocheblanca92+audit-<area>-<n>@gmail.com`. Never type any other real-looking address.
4. **Shipping carriers are sandbox** (Skydropx sb-pro, Envíos Perros staging, confirmed by backend 2026-12-05): buying labels, pickups and insurance is allowed. If a screen shows a production provider or real charge, stop and report.
5. Name everything you create with the prefix **«Audit»** (users «Audit Cajero A4», customers «Audit Cliente 1», products «Audit Producto 1», roles «Audit Rol …»). Log every created record in your findings file (section «Datos creados») so the backend can clean them up.
6. Users you need for permission checks: create them through `/admin/users` (and roles through `/admin/roles`) as admin, with the `+audit` email alias and a password you choose; keep passwords only inside your script dir under `/tmp/houndfe-audit/<area>/`.
7. Run no test suite. Spend effort on using the product.

## Method (per feature)

For each screen/action of your area: read the intended behavior (spec files named in your task), use it step by step in the browser as a real employee would, then compare **«Qué debería hacer»** vs **«Qué hace»**. Cover: happy path, validation and error messages, empty states, permissions (what a user without the permission sees: hidden button, 403, disabled), persistence after reload, totals/money math, dates/timezones, mobile 390, loading states, copy (Spanish, clear, no jargon), accessibility basics (focus visible, labels), visual consistency with the rest of the app. Screenshot every finding.

## Outputs (only inside your allowed surfaces)

- Scripts: `odd/audit/scripts/<area>/`. Screenshots: `odd/audit/shots/<area>/<id>.png`.
- Findings: `odd/audit/findings/<area>.md`, in Spanish:
  - Header: área, pantallas cubiertas, usuarios usados, fecha.
  - `## Resumen`: counts by severity; what works well (short).
  - `## Hallazgos`: one block per finding:
    - `### <AREA>-<NN> · <título corto>`
    - **Severidad**: Crítico (pierde dinero/datos, bloquea operación) · Alto (función rota o engañosa) · Medio (funciona con fricción/confusión) · Bajo (detalle visual/copy)
    - **Tipo**: Funcional | UX/UI | Permisos | Datos
    - **Dónde**: ruta + elemento
    - **Pasos para reproducir**: numerados
    - **Qué debería hacer**: + fuente (spec file:line o «criterio UX»)
    - **Qué hace**: observado, con valores exactos
    - **Evidencia**: `shots/<area>/<id>.png`
    - **Responsable probable**: Frontend | Backend | Chatbot | Por definir (+ por qué)
  - `## No probado`: what and why.
  - `## Datos creados`: every record with its name/id.
- Meeting-guide material: `odd/audit/guia/<area>.md`, in Spanish for **non-technical** business people (no code, no endpoints, no jargon): what this part is for, how it connects with the other parts, what you can do, and **«Cómo hacerlo»** step-by-step (button names exactly as on screen), who can do it (which role/permission in plain words). Only features and how to reproduce them.

## Report back (≤ 600 words)

Counts by severity, the 5 most important findings (ID + one line), what was not tested, created data, files written.

## Notes added during the audit

- Login is rate-limited (HTTP 429) when several auditors log in at once: log in once per user, save the Playwright `storageState` under `/tmp/houndfe-audit/<area>/`, reuse it, and retry with backoff on 429. A 429 is not a finding unless the message is misleading (already reported as ROLES-14).
- Other auditors' «Audit …» users, roles, registers and records appear in lists; ignore them, never edit them.
- Already reported (reference, do not re-report): ROLES-01 permission editor English labels; ROLES-06 /pos/ventas/nueva reachable with read:Sale only; ROLES-15 opening /pos/cotizaciones/nueva creates a quotation; VENTAS-01 cash defaults to «Sin caja»; VENTAS-02 cashier cannot discard tabs; VENTAS-03 counter sales cannot be cancelled; VENTAS-04 partial card payment with debt rejected.
- Sale drafts (/pos/ventas/nueva tabs) are per USER: every auditor logged in as Super Admin shares the same tabs. Make sales/quotes/orders with your OWN «Audit» user for your area, never as the shared admin, and never touch a tab you did not create.
