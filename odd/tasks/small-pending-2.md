# Small pending items after the mobile tables merge

## Specs
- S1 Owner (2026-11-28, verbatim): «hay que hacer los pendientes chicos hermano.» Items from the parent's report: delete the unused `CustomerMobileCard.vue`; update the stale `test:responsive:conformance` harness (expects things that no longer exist).
- S2 `CustomerMobileCard.vue` unused since mobile-tables T3 (odd/tasks/mobile-tables.md L4): only its own spec imports it.
- S3 `pnpm test:responsive:conformance` fails on stale expectations (mobile-tables L3): dt01 cases «DT-01 dashboard owner must resolve exactly once; found 0» (looks for `#hound-dashboard-panel-main-panel`) and «undeclared request GET /notifications/unread-count». Update the harness to the current app (selectors, declared requests) without weakening what it checks; fix real regressions if any appear.

## Tasks
- [x] T1 S2 Delete CustomerMobileCard.vue + spec — parent
- [x] T2 S3 (harness updated; product findings remain) Repair the responsive conformance harness — worker
- [ ] T4 L2 findings: P3 regression, P1/P2/P6/P8 accessibility, P4 scroll hint, P7 320px name column, P5 SKU (ellipsis + full text on hover; harness accepts truncation with accessible full text), promotion-alerts suite update — worker
- [ ] T3 Full suite, merge — parent

## Log
- L1 Owner S1. T1: grep showed only `CustomerMobileCard.spec.ts` imports the component; both deleted.
- L2 T2 (worker mx07n7f7-12-hhor): conformance 64/64 failing → 21 failing / 43 passing; all stale expectations fixed without weakening checks (lazy route owner wait; declared app-shell GET /notifications/unread-count in fixtures/app-shell.ts; products table vs phone rows by width; redesigned notifications page; exact toast locator; focus ring via ::after/::before). harness 50 passed, type-check:responsive clean. Remaining 21 = product findings: P1 EmptyState «Reintentar» 112×32 (<44px, 12 tests); P2 pager page-size button 119×36 (4); P3 REGRESSION phone rows show skeletons during background refetch (`AppDataTable.vue:384` fetching treated as loading → `:1418`), desktop keeps rows (2); P4 table side scroll at 768/1024 without hint (pre-existing); P5 SKU cut to one line in the name cell (design ellipsis vs harness «no cut key data») — owner decision; P6 table ⋮ no focus ring at 768/1024; P7 320px long product name column 77px, focused name off-screen; P8 notifications sticky save bar covers focused switches. Also promotion-alerts.spec.ts likely stale (removed accordion).
- L3 Owner (2026-11-28, structured question): fix «P3 esqueletos al buscar», «Accesibilidad: P1, P2, P6, P8», «P4 pista de scroll y P7 nombres a 320 px», «Actualizar la suite de alertas de promociones»; SKU «Cortado con «…» y completo al pasar el mouse (Recomendado)» — «Mantiene las filas parejas; el texto completo aparece en el tooltip y en la ficha.»
- L4 Owner (2026-11-28, verbatim): «Me voy a ir a dormir, asi que hazlo todo de corrido sin mi validacion visual, haz tu la validacion con playwrite validando que todo se vea bien y cumpla con tu system design, a menos que necesites una decision de negocio mia, parate, de lo contrario, todo mergealo a main despues de que consideres que esta listo.» → parent validates with Playwright (responsive suites + screenshots checked against design/system.md) and merges to local main when green; stop only for business decisions.
