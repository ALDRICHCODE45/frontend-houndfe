# Customer credit (FE for backend handoff 72)
Branch feat/customer-credit in worktree ../frontend-houndfe-worktrees/customer-credit, built on feat/reserved-stock (shared charge flow and manager approval dialog; merge after it). Backend done, merged on its local main 42ef6718 and serving on dev :3003. Contract: odd/handoffs/72-credito-clientes.md (authoritative).

## Specs
- S1 Owner (2026-12-09, overnight): «coordinate con el backend ... para que tu implementes el frontend y el implemente el backend de esas features.» Order: «Apartado → traspasos → crédito → granel».
- S2 Owner criterion quoted in the handoff: «configurable y flexible. Con los valores por defecto nada cambia hasta que la sucursal lo configure.»
- S3 Handoff 72 is authoritative, including its suggested copy (quoted there verbatim): pos-settings defaultCreditDays (15), defaultCreditLimitCents (null = sin límite), creditOverLimitPolicy ALLOW|WARN|ALLOW_WITH_PIN|BLOCK (default WARN), creditOverduePolicy OFF|WARN|ALLOW_WITH_PIN|BLOCK (default OFF), creditRemindersEnabled (false), creditReminderOffsetsDays ([-3,0,7]); null policies → 400. Customer creditEnabled / creditLimitCents / creditDays / creditNote, editing needs update:CustomerCredit (403 CUSTOMER_CREDIT_FORBIDDEN); credit block {enabled, limitCents, days, openDebtCents, overdueDebtCents, availableCents, source} with read:Sale or read:CustomerCredit. Charge: creditWarning, dueDateWarning, 422 CREDIT_DISABLED / CREDIT_LIMIT_EXCEEDED / CREDIT_OVERDUE with pinOverrideAllowed → retry with creditApproval (approvers ?purpose=CREDIT_LIMIT, permission approve:CreditLimitOverride); 409 CONCURRENT_UPDATE_CONFLICT retry with a new Idempotency-Key; wrong PIN counts toward the approver lock. Default due date from customer days, else branch days. Notifications credit.overdue and credit.bot_over_limit (customerId, saleId, folio).
- S4 Permissions never roles; neutral Mexican Spanish; no checkboxes; follow design/system.md (being expanded by the UX audit).

## Tasks
- T1 S2–S4 branch credit settings, customer credit fields and credit block (list, detail, POS customer pick), charge warnings/422/PIN, due date default, notifications — worker
- T2 «Mi perfil › PIN» must allow approvers with approve:ReservedStockOverride or approve:CreditLimitOverride (today only validate:PriceOverride; verify gap from reserved stock) — same worker
- T3 live Playwright on dev (grant read/update:CustomerCredit, approve:CreditLimitOverride to the dev Manager role)

## Log
- L1 (2026-12-09): handoff 72 copied (314 lines, T1+T2 complete).
- L2 (2026-12-09): 6c6d816e credit + reserved stock fixes (12745 tests PASS, type-check 0). Verify PASS S1–S4 and all 5 reserved-stock findings; MEDIUM tab/draft switch doesn't drop the approval chain; LOW ZERO_TOTAL after reserved/credit re-send falls through; untested verdict branches; stale doc comment approval-pin.api.ts:2. Backend 7841f1b4: raw customer credit fields on GET/POST/PATCH /customers/:id (§4), charge check order (§13), approvalTarget ZERO_TOTAL|RESERVED_STOCK|CREDIT_LIMIT|LINE (+lineId, lineIds) on every charge PIN failure (§14; also 70, 67, 44), update:Customer + update:CustomerCredit confirmed (§3). Handoffs 72/70/67/44 refreshed in odd/handoffs.
- L3 (2026-12-09): verify fixes committed (12952 tests PASS, type-check 0): tab/draft switch drops the chain; approvalTarget routes each PIN failure to its own step (only that approval or those lines dropped); ZERO_TOTAL after reserved/credit re-send opens the $0.00 step; credit form reads stored root fields; chain-only verdict tests; doc comment.
