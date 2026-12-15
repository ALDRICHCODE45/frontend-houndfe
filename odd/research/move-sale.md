# Research: moving a sale recorded in the wrong branch

Task: `odd/tasks/move-sale.md` T1 (S1–S8). Backend contract: `../houndfe-backend/docs/frontend-handoff/79-mover-venta.md` (proposed). Done 2026-12-14 by the agent; every claim below comes from the page cited next to it, read on that date. Where a product has no such feature, it says so. IDs (R1…, U1…) are the ones the boards in `design/move-sale/` cite.

## 1. What established systems do

| ID | System | Can a finished sale change location? | What they do instead |
|---|---|---|---|
| R1 | Shopify POS | **No.** | Merchants asking to move POS sales made while logged into the wrong location get no solution; the threads stay unanswered or unresolved (2021, 2023, 2024). One poster notes they can fix stock with inventory adjustments at both locations, but the sales history of the right location will still look empty. Shopify only lets you change the **fulfillment** location of order lines that are not fulfilled yet (2023). |
| R2 | Square | **No.** | «A transaction in Square cannot be edited once it is completed, including the business location»; the advice is to refund it and charge again while signed in to the right location, and the processing fees of the first charge are not returned. Logged as a feature request (2018, again 2025). «Cross location orders» only route a **new** order to another location for pickup or shipping. |
| R3 | Lightspeed Retail R-Series | **Only before payment.** | «Moving sales» lets an unpaid sale (or special order / layaway) started in location A be completed in location B; a modal asks which location's inventory is deducted and recommends the location that completes the sale. Refund advice: «whenever possible, refund the original sale». |
| R3b | Lightspeed Retail X-Series (formerly Vend) | **No move.** | «Selling across stores» splits the record on purpose: the payment and sales record stay with the outlet where the customer paid, the inventory is deducted from the location that provided the item. Enabled per location by an Admin. |
| R4 | Odoo Point of Sale | **No move documented.** | Paid orders can be refunded from the POS (order-based refund with negative quantities). Orders belong to a POS session; no doc describes moving an order to another shop. |
| R5 | Loyverse | **No move.** | Back Office «cancel receipt» (needs the «Cancel receipts» permission): returns items to stock, removes the receipt from reports and from open and closed shifts, shows who cancelled and when. It is **irreversible**, does not refund card payments, and is refused while the receipt has an active refund (cancel the refund first). Fixing the store means cancelling and ringing it again. |
| R6 | Clover | **Nothing found.** | Each location is a separate merchant (own merchantId); the help center covers switching between locations in the dashboard. No documented way to move a transaction between them was found. |
| R7 | Microsoft Dynamics 365 Business Central | **Reverse and re-post.** | «Correct» on a posted sales invoice cancels it, posts a corrective credit memo automatically and creates a **new invoice with a different number**; the original is marked Canceled. **Blocked** once the invoice is partially or fully paid (then a manual credit memo), and when it was posted from a sales order. |
| R8 | SAP Business One / S/4HANA | **Reverse and re-post.** | Cancellation creates a separate cancellation document with the next number; the source document is never deleted (B1 glossary). S/4HANA reverses documents with a reversal document that mirrors each item. |
| R9 | NetSuite | **Locked after fulfillment.** | Location is set per line at fulfillment; community answers say a partially fulfilled line's location cannot be changed because the fulfillment is a commitment to that location (NetSuite Professionals archive, community source). |
| R10 | QuickBooks Online Advanced | **Re-label only.** | «Reclassify transactions» changes the class or **location** of many transactions in one step, with listed limitations (inventory adjustments, payment accounts, transactions with items only change class). It is an accounting label change: no stock, cash drawer or numbering effects. |
| R11 | Jira (move a work item to another project) | **Yes, as a guided move.** | Needs permissions in both places («Move Issues» and «Create Issues»); started from the item's ••• menu; the user is asked only about what does not exist in the target (status, required fields: «you will only be prompted… for required custom fields… that are missing values»); then «Review your changes and click Move». The item gets a new key in the target project. |

**Conclusion:** no mainstream POS we found lets a merchant correct the location of a completed, paid sale. Their merchants ask for it and get «refund and charge again» (R1, R2, R5). ERPs fix posted documents by **reverse and re-post**: the original stays, marked, a new document with its own number replaces it, and the operation is refused when payments or later documents depend on it (R7, R8). Jira is the closest UX analog for a guided move across separate spaces (R11). The feature the owner chose is therefore beyond the market for POS; the patterns to copy come from ERPs and Jira, and the pain to avoid is documented in the POS forums.

## 2. UX guidance for consequential, multi-effect actions

| ID | Source | Rule we take |
|---|---|---|
| U1 | NN/g, «Confirmation Dialogs Can Prevent User Errors — If Not Overused» (Nielsen, reviewed 2026) | Confirm only serious, hard-to-undo actions; be specific and state the consequences in user terms; buttons that say what happens («Delete file» / «Keep file») instead of Yes/No; no default «Yes»; heavy protection (typing a word) only for the most serious cases; offer undo where possible. |
| U2 | NN/g, «Wizards: Definition and Design Recommendations» (Budiu) | Wizards suit infrequent tasks and novices; their costs: more clicks, hard to compare or reuse information across steps, poorly interruptible, may hide information needed to decide. If used: show the list of steps and the current one, descriptive next-button labels, keep each step self-sufficient. |
| U3 | GOV.UK Design System, «Check answers» | One check page right before the confirmation for small and medium transactions; it raises confidence and gives a second chance to catch errors; each row has a way to change it. |
| U4 | NN/g, «Error-Message Guidelines» | Human-readable, precise description of the problem, constructive advice, never rely on visuals alone; keep what the user entered. |

## 3. Patterns worth copying

1. **Reverse and re-post with a link, never re-home** (R7, R8): the origin sale stays as `MOVED` with a link; the destination gets a new sale with its own folio. Matches the contract (doc 79 §1) and S4 («no folio disappears»).
2. **Block the hard cases with the reason in words** (R7: blocked once paid / from an order; R5: refused while a refund exists; R9: locked after fulfillment). Doc 79 §2 lists each code; S7 asks for words and a next step (U4).
3. **Permission in both places, started from the record's menu** (R11) → S7: ⋮ «Mover a otra sucursal…», `move:Sale` in both branches plus membership.
4. **Ask only what the destination is missing** (R11) → S5: only a product that is not linked needs a choice; linked products, a linked customer and the suggested payment method are pre-resolved.
5. **Say explicitly where stock and money land** (R3 inventory modal, R3b record vs inventory split) → S2/S3/S6: the preview names the branch for every stock and cash effect.
6. **One review before commit, with a way to change each part** (U3) and **a specific confirm label** (U1): «Mover a Sucursal Norte», never «Aceptar».
7. **Audit who and when** (R5 shows who cancelled and when; R7 marks the original) → S7: reason, person and date in both histories and the kardex.

## 4. Anti-patterns (seen in the market, to avoid)

- **Refund and charge again** (R2): loses fees, confuses the customer, breaks the history between the two records.
- **Manual stock adjustments in both branches** (R1 workaround): stock right, reports wrong, nothing links the two.
- **Re-labelling the location field** (R10): no stock, till or folio effect; fine for accounting classes, wrong for a POS sale.
- **Irreversible cancel-and-recreate by hand** (R5): two unrelated receipts and no trail.
- **«¿Estás seguro?» with Sí / No** (U1) and **a wizard that hides earlier answers** (U2) for a task whose effects depend on each other.
- **Generic failure** («Ocurrió un error») that does not say whether anything changed (U4).

## 5. Takeaways for HoundFe, tied to the specs

- **S2 Correct everything:** one preview lists every effect by branch: stock back to Centro, out of Norte; money out of Centro's till, into Norte's; folio; customer. Nothing is applied until the single confirm; all-or-nothing is said in the footer («Si algo falla, no cambia nada»).
- **S3 Money:** per method rows (Efectivo $300.00, Tarjeta $189.00). Cash goes to the open till the user picks (Caja 1 · Ana López); each card/transfer payment maps to a Norte payment method, pre-selected from the suggestion and changeable (doc 79 §3). No open till → blocked with how to fix it («Abre una caja en Sucursal Norte»). A closed origin till is never reopened: the cash-out is a correction after the cut, shown in that cut as «Correcciones después del corte» (doc 79 §6). Say plainly: «Solo se corrige el registro; el efectivo ya está donde se cobró.»
- **S4 Folio:** show «A-202612-000157 (Centro) → queda Movida a Norte» and «A-202612-000031 (Norte), nueva, con la fecha original 13 dic, 18:42». Banner with links in both sales afterwards (R7, R8).
- **S5 Products:** a line not linked in Norte gets an inline choice: «Copiar a Norte» (linked copy without stock) or «Vincular con uno de Norte» with the SKU/barcode candidates and why they matched (R11: ask only what is missing).
- **S6 Stock:** warning, never danger: «Norte tiene 0; quedará en −1». The move is allowed (doc 79 §5).
- **S7 Flow:** ⋮ item → eligibility → preview → reason (3–500) → «Mover a Sucursal Norte». Blockers in words with the next step (U4). The preview token lasts 15 minutes; an expired token or a changed sale becomes «La venta cambió mientras revisabas: revisa de nuevo», keeping the reason and the choices (U4: keep the user's input).
- **S8 Quality:** one solid primary, specific labels (U1), no wizard for a task performed rarely but whose effects must be compared together (U2 disadvantages vs U3 single check page). That is why direction B is recommended.

## Sources (read 2026-12-14)

- R1 https://community.shopify.com/t/how-to-correct-sales-made-under-the-wrong-location/216592 · https://community.shopify.com/t/how-can-i-correct-location-errors-in-past-sales-data/57128 · https://community.shopify.com/t/can-i-alter-pos-location-on-sales-for-accurate-analytics/218363 · https://changelog.shopify.com/posts/adjust-fulfillment-location-and-status-at-the-order-item-level
- R2 https://community.squareup.com/t5/Archived-Discussions-Read-Only/Is-is-there-any-way-to-change-the-location-of-a-set-of/m-p/117876 · https://community.squareup.com/t5/Your-Square-Account-Information/Can-a-Payment-Be-Moved-to-the-Correct-Location-for-Tracking/m-p/779343 · https://squareup.com/help/us/en/article/7588-cross-location-orders-with-square-for-retail
- R3 https://retail-support.lightspeedhq.com/hc/en-us/articles/16524325094811-Managing-multi-location-sales · https://retail-support.lightspeedhq.com/hc/en-us/articles/229130768-Refunding-and-exchanging (search snippet)
- R3b https://x-series-support.lightspeedhq.com/hc/en-us/articles/53346224111003-Managing-selling-across-stores
- R4 https://www.odoo.com/documentation/19.0/applications/sales/point_of_sale/use.html
- R5 https://help.loyverse.com/help/how-cancel-receipts
- R6 https://docs.clover.com/dev/docs/locating-merchant-id (search snippet) · https://www.clover.com/en-US/help/set-up-multiple-business-locations (search result only; no move feature found)
- R7 https://learn.microsoft.com/en-us/dynamics365/business-central/sales-how-correct-cancel-sales-invoice
- R8 https://sap-b1-blog.com/en/glossary/reversal-postings-sap-business-one/ · https://help.sap.com/docs/SAP_ERP/ccbccb2a2c70443696cc5f7d06dfb683/f705c5536a51204be10000000a174cb4.html (search snippet)
- R9 https://archive.netsuiteprofessionals.com/t/26820916/how-to-add-a-new-line-o-a-partially-fulfilled-sales-order-wi (community, search snippet)
- R10 https://quickbooks.intuit.com/learn-support/en-us/help-article/reclassify-transactions/reclassify-move-multiple-transactions/L249lPKyg_US_en_US
- R11 https://confluence.atlassian.com/jirasoftwarecloud/moving-an-issue-1442910571.html
- U1 https://www.nngroup.com/articles/confirmation-dialog/
- U2 https://www.nngroup.com/articles/wizards/
- U3 https://design-system.service.gov.uk/patterns/check-answers/
- U4 https://www.nngroup.com/articles/error-message-guidelines/

Method note: no web-search tool was available; searches ran through DuckDuckGo in a headless browser and pages were read directly. «Search snippet» marks a claim taken from the result summary, not the full page.
