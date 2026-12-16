# Research: moving a staff user or a customer to another branch

Task: `odd/tasks/move-user-customer.md` T1 (S1–S9). Backend contract: pending (handoff 80). Done 2026-12-15 by the agent. Every claim below comes from the page cited next to it, read on that date in a headless browser (DuckDuckGo results, then the page itself). Where a product has no such feature, it says so; «not verified» marks what could not be confirmed. IDs (M…, C…, U…) are the ones the boards in `design/move-user-customer/` cite. U1–U4 are the same sources as `odd/research/move-sale.md`.

## 1. Staff: what established systems do

| ID | System | Is there a «move» for a staff member? | What they actually do |
|---|---|---|---|
| M1 | Shopify POS | **No move; edit the assigned locations.** | Staff are assigned to retail locations, which «only restricts where they can use their PIN to access the POS app». The **default depends on where you create them**: «If you add the staff member through the Shopify POS app, then they … are assigned only to the location of that POS device»; «If you add them in your Shopify admin … they're assigned to all locations unless you un-assign them». Viewing orders from other locations needs its own permission («Manage orders at all locations»). The changelog says it plainly: before this feature, POS controlled «what a staff member could do, but not where». |
| M2 | Square | **No move; edit the locations of the permission set.** | «If you have multiple locations, the locations you assign to a team member determine what they can access and manage»; «A team member assigned only to Location A won't have access to data or features associated with Location B». Permissions are a set and the locations are picked for it in the same form («Assign the locations these permissions apply to and click Save»). The API models the assignment as a type plus explicit locations (`TeamMemberAssignedLocations`). Cash drawer sessions are a separate object; they start only from the POS app and end from the app or the Dashboard; nothing links ending a drawer to editing a team member (not found). |
| M3 | Lightspeed Retail X-Series | **No move; tick outlets per user.** | «Outlets: Select the outlet you want the user to have access to. If you'd like the user to access all outlets, choose Select all outlets.» Switching outlets is a permission with a checkbox per outlet. «Admins can edit the manager and cashier users, managers can only edit cashier users» (rank rule, like HoundFe's INSUFFICIENT_RANK). |
| M4 | Odoo | **No move; edit allowed companies.** | «The Companies field on a user form determines which companies a user can access», plus a **Default Company**; the user picks the active company from a switcher. Access rights are per user, not per company in that form. |
| M5 | Google Workspace | **Yes, a real «move».** | «Each user … belongs to an organizational unit that determines which features and services the user can access … you can move a user to a child organizational unit». Steps: pick the user(s) → «More › Change organizational unit». Needs its own admin privilege («the appropriate Organizational unit privilege. Without the right privilege, you won't see all the controls»). Bulk by CSV. A move changes what the person can use; it never touches their data. |
| M6 | Google Workspace, Drive transfer | **Pending work is transferred explicitly.** | «If someone leaves your company, you can transfer the files they own to someone else … Transferring files does not affect who has access to the files.» The admin picks the new owner; nothing is reassigned automatically. |
| M7 | HubSpot, deactivate a user | **Reassign before removing.** | «If the user owns any assets … you should manually remove them»; scheduling pages and round-robin rotations must be «delete[d] or reassign[ed] … so they don't get booked for meetings». The removal dialog asks to «review the advisory and take any actions necessary to reassign seats and assets» before «Continue › Confirm». Records keep the old owner until someone reassigns them; history stays («Assets will show Deactivated/Removed … as the creator»). |
| M8 | Okta | **Sessions are cut on deactivation.** | Suspension, deactivation and deletion all mean «User is no longer able to create sessions, and all active sessions in Okta are stopped». Group rules can move people between groups by attribute (not read in detail). |
| M9 | Salesforce, transfer records | **Ownership transfer with a check on the receiver.** | One record or many («Change Owner», «Mass Transfer»); «The new owner has at least the Read permission on the object». Permission to transfer is its own permission («Transfer Record»). |
| M10 | Jira | **Move with permissions in both places** (work items, not users). | Same reference as move-sale R11: moving needs permissions in the source and the target, asks only for what the target is missing, then a review screen. No documented «move a user between projects»: users get project roles per project (not verified further). |

**Conclusion (staff):** no POS has a «move»; they all model the person as **one account with a set of locations** (M1–M4) and you edit the set. That works when the mistake is caught at once, but none of them handles the consequences the owner listed: an open till, drafts, quotations, routes and requests left tied to the person in the old place. The places that do handle «what this person leaves behind» are admin suites (M6, M7): they **list the assets and make the admin pick a new owner before confirming**, and history keeps the original author. Google Workspace is the only one that calls it a move and gives it its own privilege (M5), which matches S6. The surprise in the defaults (M1: «created from the device → only that location»; «from the admin → all locations») is exactly the root cause in L2 (`/admin/users` uses the JWT branch), and the fix the market uses is to **show the location set in the create form**.

## 2. Customers: what established systems do

| ID | System | What happens to a customer in the wrong place |
|---|---|---|
| C1 | Shopify customers | Customers are store-wide, so there is no per-location move. Orders cannot change customer («You can't move individual orders between customer accounts… If you need to associate orders with a different customer account, then you can merge customer profiles»). Merge shows a review («Before you complete the merge, you have the opportunity to review and select what information the merged profile will have»), is **irreversible**, and is **refused when money is attached**: «Profiles can't be merged … Either of the customer profiles has a store credit account», also with a vaulted card, a subscription, an undelivered scheduled gift card, or an active B2B link. |
| C2 | HubSpot, merge records | Pick the primary («This is the one that will remain»), pick the property values to keep (primary preselected), then merge. «Once you've merged two records, it is not possible to unmerge them»; activities can take «up to 30 minutes» to sync; needs the «Merge records» permission. |
| C3 | Salesforce, merge accounts | Related items (activities, campaigns) are re-parented to the survivor, «with some exceptions»; the merged record keeps «Created By … and Created Date from the oldest record»; not possible from the mobile app; sharing and team rules apply to the survivor. |
| C4 | Salesforce, transfer records | Covered in M9: a transfer changes the owner and checks the receiver can read the object. |

**Conclusion (customers):** the market never moves money with a customer. Shopify refuses outright when store credit exists (C1); CRMs that merge re-parent activities and history, warn that it cannot be undone, and keep the original creation trail (C2, C3). The owner's S5 (as amended 2026-12-15 and in doc 80 §4) is the same split: **when there is no money attached, create the customer in the destination linked to the origin, archive the origin as «Movido a Norte», move open quotations with a new folio, and leave every sale where it happened (read-only from the destination); when there is debt or store credit, copy and link instead, and the money stays where it was earned**. Like Shopify (C1), orders never change owner or place.

## 3. UX rules that apply

| ID | Source | Rule |
|---|---|---|
| U1 | NN/g, confirmation dialogs | Confirm only consequential actions, state the consequences, name the button by its effect («Mover a Sucursal Norte»), no «¿Estás seguro?». |
| U2 | NN/g, wizards | Steps help novices with independent decisions; they hide information needed to compare and cost clicks. |
| U3 | GOV.UK, «Check answers» | One review right before the commit, each part changeable. |
| U4 | NN/g, error messages | Say what is wrong in words, what to do next, and keep what the user entered. |
| U5 | M6, M7 | Work the person leaves behind is **listed and handed over explicitly** in the same flow; nothing is reassigned silently, and history keeps the original author. |
| U6 | M1, M3 | Show **where** a person will have access in the form that creates them; never infer it from the device or the session. |
| U7 | C1 | When money is attached to a customer, do not move or merge it; say why in the dialog. |

## 4. Patterns to copy

1. **One account, a set of branches, roles per branch** (M1–M4) → the create form shows «Sucursal» as toggle chips, current one preselected, and a «Rol en <sucursal>» per chosen branch, empty until picked (S3, S8). HoundFe avoids checkboxes (M3's outlet checkboxes become toggle chips).
2. **A move is its own permission, checked in both places** (M5, M10) → «Mover empleado» and «Mover cliente» in origin and destination (S6); a destination without it stays visible and disabled with the permission named.
3. **Hand over pending work in the same flow** (M6, M7, U5) → the «Trabajo pendiente en Centro» section: each group (borradores, cotizaciones, ruta de entrega, solicitudes del chatbot) with «Reasignar a…» an employee of Centro or «Dejar como está»; the open till blocks (S4).
4. **Refuse the money case and offer the safe alternative** (C1, U7) → «Copiar a Norte y vincular», with the debt and store credit named and staying in Centro (S5).
5. **Review before commit with the effect in the button** (U1, U3) → same review slideover as «Mover venta» (design/system.md «Review slideover with numbered sections»).
6. **History keeps the author** (M7, C3) → completed sales, cuts and kardex rows of the person stay attributed to them in Centro; the trail shows «Movido a Sucursal Norte» with who, when, why.
7. **Tell the moved person, do not kick them out** → unlike Okta (M8), which stops sessions, S7 asks for a notice on the next action and a branch switch with no work lost; reuse the «Branch-switch banner».

## 5. Anti-patterns seen

- **Silent default location from the device or session** (M1's POS-created staff; HoundFe's L2 root cause).
- **Leaving assets owned by someone who can no longer reach them** (M7 warns about meetings still booked for a removed user).
- **Merging away a store-credit balance or debt** (C1 refuses it).
- **Irreversible merge without a review** (C1 and C2 both show a review first because there is no undo).
- **Ending sessions abruptly** (M8) for what is a correction, not a revocation.

## 6. Takeaways tied to the specs

- **S2:** a radio card pair in the dialog: «Sale de Centro» (preselected: it is a correction) / «Se queda en las dos».
- **S3:** destination roles as selectable rows, nothing preselected, live count, the primary explained while none is chosen; a role with permissions the mover lacks is disabled with the existing hint (M3 rank rule).
- **S4:** the open till (and, per doc 80, delivery cash in hand) is a blocker in words with the next step («Haz el corte de Caja 2»); the rest is a reassignment section (U5) whose default is «Dejar como está» (`KEEP`) with the `ORPHANED_WORK` warning in words.
- **S5:** two outcomes by data: move (linked copy in Norte, Centro archived, quotations with a new folio, sales stay in Centro and are read-only from Norte), or «Copiar a Norte y vincular» when debt or store credit exists (C1, U7). A possible duplicate in Norte asks «Crear nuevo» / «Usar este» with nothing preselected.
- **S6:** permission in both branches, never «solo gerentes» in copy.
- **S7:** a «Te movieron a Norte» notice on the next action, then the branch switch (opposite of M8).
- **S8:** «Sucursal» visible in «Crear usuario», current preselected, several at once (U6, M1).
- **S9:** the recommended direction is the single review panel (U2, U3), consistent with «Mover venta».

## Sources (read 2026-12-15)

- M1 https://help.shopify.com/en/manual/sell-in-person/shopify-pos/staff-management/understanding-pos-staff-management · https://changelog.shopify.com/posts/assign-staff-access-to-specific-retail-locations
- M2 https://squareup.com/help/us/en/article/8356-add-and-manage-team-members · https://developer.squareup.com/reference/square/objects/TeamMemberAssignedLocations · https://squareup.com/help/us/en/article/8344-start-and-end-a-cash-drawer-session
- M3 https://x-series-support.lightspeedhq.com/hc/en-us/articles/25534171377819-Setting-user-roles-and-permissions · https://x-series-support.lightspeedhq.com/hc/en-us/articles/25533993514907-How-to-set-permissions-for-users-switching-outlets
- M4 https://www.odoo.com/documentation/19.0/applications/general/users.html · https://www.odoo.com/documentation/19.0/applications/general/companies/multi_company.html
- M5 https://knowledge.workspace.google.com/admin/users/advanced/move-users-to-an-organizational-unit
- M6 https://knowledge.workspace.google.com/admin/drive/transfer-drive-files-to-a-new-owner-as-an-admin
- M7 https://knowledge.hubspot.com/user-management/remove-hubspot-users
- M8 https://help.okta.com/en-us/Content/Topics/users-groups-profiles/usgp-deactivate-user-account.htm
- M9, C4 https://help.salesforce.com/s/articleView?id=sf.data_about_transfer.htm&language=en_US&type=5
- M10 https://confluence.atlassian.com/jirasoftwarecloud/moving-an-issue-1442910571.html (via `odd/research/move-sale.md` R11)
- C1 https://help.shopify.com/en/manual/customers/manage-customers
- C2 https://knowledge.hubspot.com/records/merge-records
- C3 https://help.salesforce.com/s/articleView?id=sales.account_merge_considerations.htm&language=en_US&type=5
- U1 https://www.nngroup.com/articles/confirmation-dialog/ · U2 https://www.nngroup.com/articles/wizards/ · U3 https://design-system.service.gov.uk/patterns/check-answers/ · U4 https://www.nngroup.com/articles/error-message-guidelines/

Method note: no web-search tool was available; searches ran through DuckDuckGo in a headless browser and pages were read directly. Lightspeed R-Series employee locations and Jira user moves could not be confirmed on a readable page, so they are not claimed.
