# Small pending items after the mobile tables merge

## Specs
- S1 Owner (2026-11-28, verbatim): «hay que hacer los pendientes chicos hermano.» Items from the parent's report: delete the unused `CustomerMobileCard.vue`; update the stale `test:responsive:conformance` harness (expects things that no longer exist).
- S2 `CustomerMobileCard.vue` unused since mobile-tables T3 (odd/tasks/mobile-tables.md L4): only its own spec imports it.
- S3 `pnpm test:responsive:conformance` fails on stale expectations (mobile-tables L3): dt01 cases «DT-01 dashboard owner must resolve exactly once; found 0» (looks for `#hound-dashboard-panel-main-panel`) and «undeclared request GET /notifications/unread-count». Update the harness to the current app (selectors, declared requests) without weakening what it checks; fix real regressions if any appear.

## Tasks
- [x] T1 S2 Delete CustomerMobileCard.vue + spec — parent
- [ ] T2 S3 Repair the responsive conformance harness — worker
- [ ] T3 Full suite, merge — parent

## Log
- L1 Owner S1. T1: grep showed only `CustomerMobileCard.spec.ts` imports the component; both deleted.
