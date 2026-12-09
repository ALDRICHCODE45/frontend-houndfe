# HoundFe global design rules

Use the accepted Caja visual language as the shared foundation, standardize table-based screens first, and use v0 for carefully scoped design exploration. Preserve existing behavior throughout migration. This document defines the design contract; it does not implement or approve a system-wide code rollout.

## Current application rollout

The HF design system is live app-wide. `App.vue` installs `hf-theme hf-ui hf-app`
on `body`, so routed content and body-targeted teleports (dialogs, sheets, menus)
share the same `--hf-*` roles and Nuxt semantic aliases. Audit closure and
coverage are recorded in [`hf-ui-complete-audit.md`](../odd/tasks/hf-ui-complete-audit.md).

The Coco shade scales in `src/assets/main.css` stay only because Nuxt UI resolves
its `primary`, `secondary`, `neutral` and `action` colors through them
(`vite.config.ts`); screens never paint with them. No legacy brand vocabulary
remains: `--brand-*` and `--light-*` are not defined anywhere. The Nuxt semantic
aliases are app-wide too: `.hf-ui` binds `--ui-primary` to `--hf-action`,
`--ui-warning` to `--hf-warning` and `--ui-error` to `--hf-danger`
(`houndfe-ui.css`), so `color="primary"`, `color="warning"` and `color="error"`
follow the HF roles on every screen without a feature marker. Likewise
`rounded-xl`/`2xl`/`3xl` draw the 12px card radius everywhere (`main.css`,
`houndfe-ui.css`); features never re-define the radius scale
(`radius-guard.spec.ts`).

Guards keep it that way: native controls (`native-controls-guard.spec.ts`, no
native `<select>` or date/time inputs), field borders (`hf-field-border-guard.spec.ts`,
`hf-soft-field-borders.spec.ts`, rest on `--hf-border`) and legacy palette
(`legacy-palette-guard.spec.ts`, no `coco-*`, `--brand-*`/`--light-*` or raw Tailwind
palette utilities outside `main.css` and the always-light catalog, and no
`--brand-*`/`--light-*` definition anywhere). «Selección sin
checkboxes» is done: switch rows, radio cards, selectable rows, toggle chips,
segmented controls and round row marks replace checkboxes everywhere (board
`design/system.html`, «Selección y formularios»).

Feature markers still own layout, spacing and specialized variants; preserve
destructive/status semantics and existing handlers.

## Quick path

1. Classify the screen: table-based workspace or specialized workflow.
2. Record its existing behavior and choose only the table capabilities it already uses.
3. Design against the shared rules below; use v0 to explore representative compositions when useful.
4. Obtain user visual acceptance before applying the reference to application code.
5. Implement a bounded presentation change and verify the preserved contracts.

## Authority and boundaries

- The user-approved retail direction and existing `--hf-*` foundation are the starting point. Do not reintroduce older conflicting color roles from historical redesigns. For migrated surfaces, this document governs over the historical amber/zinc/Outfit defaults in root `DESIGN.md`.
- Adapting an already accepted composition is not a redesign. Preserve its sections, ordering, density and interactions while updating semantic tokens and controls. A new v0 proposal is needed only when a separate composition redesign is requested; do not generate one merely to migrate the palette.
- Caja is a visual reference, not a dependency for other features. Do not import `cash-visual.css` into unrelated screens or copy its financial context rail everywhere.
- The rules apply to future migrated surfaces. Existing screens are not compliant merely because this document exists.
- Numeric guidance marked **target** is a proposed shared standard, not a claim that every current component already implements it. Validate it on representative screens before broad rollout.
- Most screens should share table composition. Venta and Dashboard need specialized composition, not a forced table layout.
- No new library, blanket Nuxt UI removal, API change, business-state rewrite, publication, or global theme switch is authorized by this document.
- User-facing application copy remains neutral Mexican Spanish. Keep established domain terminology.

## 1. Visual foundation

The existing opt-in foundation is [`houndfe-theme.css`](../src/core/shared/design-system/houndfe-theme.css). Components use semantic roles rather than local palette literals.

| Role                | Existing light value                                   | Existing dark value        | Rule                                                         |
| ------------------- | ------------------------------------------------------ | -------------------------- | ------------------------------------------------------------ |
| Page                | `--hf-page`: `#f5f6f8`                                 | `#0e1520`                  | Quiet canvas behind content                                  |
| Surface             | `--hf-surface`: `#ffffff`                              | `#192332`                  | Consistent panels, cards, and tables                         |
| Muted surface       | `--hf-surface-muted`: `#e7eef7`                        | `#202e43`                  | Secondary grouping, not arbitrary accent backgrounds         |
| Main text           | `--hf-ink`: `#24313d`                                  | `#edf2fa`                  | Body and operational data                                    |
| Heading             | `--hf-heading`: `#173968`                              | `#edf2fa`                  | Clear hierarchy                                              |
| Supporting text     | `--hf-muted`: `#576574`                                | `#adbcd0`                  | Readable explanations and metadata                           |
| Border              | `--hf-border`: `#dce2e8`                               | `#354459`                  | Quiet separation                                             |
| Action / foreground | `--hf-action`: `#2442f6` / `--hf-on-action`: `#ffffff` | `#91b0ff` / `#132344`      | Always use the matching foreground                           |
| Selection           | `--hf-active` / `--hf-active-soft`                     | Theme-specific equivalents | Persistent selection, distinct from hover                    |
| Field               | `--hf-field` / `--hf-field-border`                     | Theme-specific equivalents | Field background / hover and emphasis boundary (rest is `--hf-border`) |
| Focus               | `--hf-focus`                                           | Theme-specific equivalent  | Visible keyboard focus                                       |
| Gold                | `--hf-gold` / `--hf-gold-soft` / `--hf-gold-ink`       | Theme-specific equivalents | Restrained brand accent, not a default status color          |
| Warning             | `--hf-warning` / `--hf-warning-soft`                   | Theme-specific equivalents | Semantic warning; do not use decorative gold as warning text |
| Success             | `--hf-success`                                         | Theme-specific equivalent  | Semantic success accompanied by text                         |
| Danger              | `--hf-danger`: `#b42318` (+ `-soft`, `-border`)        | `#ffb4ab`                  | Destructive actions, danger status, errors; see Patrones     |

Destructive and error states use `--hf-danger`, with `-soft` and `-border` for status surfaces (AA pinned in both themes); informational states keep their existing roles until a complete mapping is defined. Do not invent their palette in individual screens.

Light and dark modes are designed as a pair. Never fix one mode by making the other unreadable. Menus, tooltips, dialogs, sheets, and other teleported content need an explicit theme boundary; ancestor-scoped tokens alone do not prove coverage.

## 2. Typography, spacing, and geometry

| Topic            | Rule                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typeface         | Geist (OFL, bundled from `@fontsource/geist`) through `--hf-font`, with the existing system fallback; `--shell-font` and `--font-sans` follow it. Manrope and Inter are retired. Loading failure must leave the interface usable. Weights: 400 body, 500 medium labels, 600 names, titles and badges; 700 is not used for names or titles. |
| Page title       | Target: 28–32px, weight 600, line-height around 1.25. One dominant heading per workspace.                                                                         |
| Section title    | Target: 16–18px, weight 600. Do not imitate a second page title.                                                                                                  |
| Operational text | Target: 14–16px. Table text must remain readable at normal zoom.                                                                                                  |
| Supporting text  | Target: 12–14px; never use tiny text to squeeze important information into a layout.                                                                              |
| Spacing          | Target scale: 4, 8, 12, 16, 24, 32px. Related controls use smaller gaps; separate tasks use larger gaps.                                                          |
| Cards / panels   | Existing foundation: 12px radius. Use border and restrained elevation rather than nested decorative cards.                                                        |
| Controls         | Existing foundation: 6px radius and 44px minimum height. A wrapper must not create a second input box.                                                            |
| Density          | Lists (`AppDataTable`) offer three row densities chosen by the user in the «Columnas» panel: Compacta 40px, Normal 48px, Cómoda 64px (default); see Patrones, Table layout. The user asked for premium tables (2026-11-07), and the chosen direction (artboard 01) includes the density control. Compacta and Normal hide only the secondary line, never data columns, and controls keep their 44px hit areas outside the row (the row ⋮ is 36px in compact rows). Forms and detail tables keep standard density with no toggle. |
| Icons            | Contextual Lucide icons, consistent sizing. Fonts and icons are bundled locally (`@fontsource/geist`, `@iconify-json/lucide` registered by `localIcons` in `vite.config.ts`, literal `i-lucide-*` names only); the app makes no runtime third-party requests (`local-assets-guard.spec.ts`). Decorative icons are not additional actions. Icon-only controls need accessible names.                                |

Page width follows the task: data-heavy tables may use available width; forms may use a readable bounded column. Caja's 1320px page limit and 280px rail are local composition choices, not global constraints.

## 3. Shared component rules

- **Buttons:** primary emphasis for the main action in a task region; secondary and tertiary actions remain visually quieter. Destructive actions retain their existing confirmations and guards.
- **Inputs:** visible label, one field surface, readable helper/error text, and a clear focus indicator. A placeholder is not a label.
- **Soft rest borders (every field, light and dark).** A text field, textarea, select, select menu, date, number, tags or search box rests on a 1px `--hf-border`, shows `--hf-field-border` on hover and the 2px `--hf-focus` ring on focus; focus wins over hover. `--hf-danger` marks an invalid field (`aria-invalid="true"` or Nuxt `color="error"`), at rest too. A disabled field keeps its disabled look and does not react to hover. The source is the adapter, not the screen: `vite.config.ts` gives every Nuxt field (`UInput`, `UTextarea`, `USelect`, `USelectMenu`, `UInputMenu`, `UInputNumber`, `UInputDate`, `UInputTime`, `UInputTags`, `UPinInput`) the `hf-field-control` hook on the element that owns its `ring-accented` boundary, and `houndfe-ui.css` sets that ring color per state. A native or hand-built field in a feature follows the same three states, and `hf-field-border-guard.spec.ts` fails if a stylesheet rests a field on `--hf-field-border` again. **Exception:** checkbox, radio, switch and other non-text control outlines (and outline buttons) keep the stronger `--ui-border-accented` boundary. WCAG 1.4.11 asks 3:1 for the boundary that identifies a non-text control; a text field may rest soft because its label, placeholder and `--hf-field` background already identify it. **Off switch:** every unchecked switch inside `.hf-ui` (`[role='switch'][data-state='unchecked']`) rests on a `--hf-surface-muted` track with a 1px `--hf-muted` inset outline and a `--hf-muted` thumb, set once in `houndfe-ui.css`; the default accented track nearly matched the dark card and failed 3:1. An on switch keeps the action fill. Features do not restyle switches (`hf-switch-off.spec.ts`).
- **Date fields:** use our calendar component (`UInputDate` with a `UCalendar` popover), never the browser's native `<input type="date">`. A field commits only a complete, real calendar date as its exact `YYYY-MM-DD` string through the shared `calendarPartsToDateString` (`src/core/shared/utils/mexicoCityCalendar.ts`); a cleared, partial or impossible value never commits and snaps back to the last committed date. No JS `Date` is constructed, so no time zone can shift the day. References: `SellerReportDateRangeFilter.vue`, `BranchSalesSummaryFilters.vue`.
- **Cards:** group meaningful content, not every individual label or input. All equivalent surfaces use the same semantic background in both modes.
- **Badges:** communicate status with text and color. Selection and financial status must not become visually interchangeable. New work uses `StatusBadge` (dot + tinted background, `urgent` variant); see Patrones.
- **Dialogs and sheets:** keep existing close, submit, keyboard, focus-restoration, and unsaved-change behavior. Visual restyling must not replace accessible primitives with static markup. Apply the feature's theme marker to the actual teleported dialog content, not only its trigger or positioning wrapper. Shared wrappers must use an existing explicit public opt-in; a missing boundary is a migration gap, not permission to change every consumer.
- **Nested popups:** each select, filter menu, row menu and page-size menu needs its own owned content/listbox boundary. A themed dialog or toolbar does not prove coverage of its nested teleports. Verify the installed primitive's prop/attribute path as well as the public contract; stubs and selector fixtures alone do not establish root ownership.
- **Image thumbnails open whole:** a product thumbnail that crops or shrinks the image is a `<button>` named `Ver imagen completa` (`cursor: zoom-in`, 2px `--hf-focus` ring, inset when the frame clips) that opens `ProductImageLightbox`: a centered `hf-theme hf-ui` modal with the image `object-contain` up to 80vh, a hidden dialog title, and Esc, scrim and close button to dismiss. With no image there is no button. Reference: `ProductSummaryPanel.vue`, `ProductImageStripTile.vue`.
- **Product images (compact strip, variant thumb popover):** artboard `design/product-images/01-tira-compacta.html`. The Presentaciones «Imágenes» card is no big drop zone or grid: the main photo (168px, 136px on phones) leads, the rest sit in one strip of 88px tiles (104px on phones, the whole row slides sideways) that ends in a dashed «Agregar» tile (on phones a full-width «Subir fotos al producto» button instead). With variants, toggle chips `Todas · Producto · <variante>` with counts (`role="group"` «Mostrar fotos de», `aria-pressed`, check icon) filter the strip **and** choose where new photos go; in «Todas» each tile carries its destination label and uploads go to the product. Files dropped anywhere on the card upload there, under an overlay «Suelta para subir a …». «Principal» is never color only: the `StatusBadge` info on the lead, a star with sr text («Principal de Talla S») on a tile. Each photo's ⋯ (32px, 44px hit area; on hover/focus, always on touch) holds Ver imagen completa, Marcar como principal and, after a separator, Eliminar… with a `ConfirmModal`. Each file shows its own progress (`role="progressbar"`, «64 %», «En cola»; one upload at a time) and the header count reads «Subiendo 2 de 3…» (`role="status"`); a file that fails keeps a «No se subió» tile plus an inline danger alert naming it, with Reintentar (send failure) or Elegir otra (rejected format/size) and Descartar, never only a toast. Read-only (no update and delete rights): «Solo lectura», no «Agregar», ⋯ or drop; a click opens the whole photo. A failed load is an inline alert with Reintentar, never an empty card. In the variants table each saved row leads with a 44px thumbnail (main photo plus a count badge; dashed + when empty) that opens a 420px popover (a bottom sheet below 640px) with that variant's own photos, the same tiles and states, «Agregar» and drop to that variant; the row ⋮ item is «Fotos» (readable without update rights) and opens the same popover. It never offers to choose existing product photos, reorder or move photos between destinations: there is no backend for them. References: `ProductImageGallery.vue`, `VariantImagesPopover.vue`, `useImageUpload.ts`, `product-images.css`.
- **Shared presentation opt-ins:** when an existing wrapper needs a theme boundary, an optional `portalClass` may forward to its native `ui.content`. Omission must preserve the previous `ui` value and all native defaults; do not substitute a new empty object. Keep existing width, mobile-sheet geometry, loading, focus and event behavior. Intermediate wrappers must forward to the real teleport owner. Test both opt-in and absent-opt-in behavior before adopting the option in a feature.
- **Responsive drawers:** inspect both breakpoint branches of a wrapper. Theme the native dialog content, not just an inner slot container, while preserving each branch's height, inset, radius, reduced-motion classes and prior `ui` defaults. Keep lifecycle event forwarding intact: a mobile cart closing before a payment sheet opens is workflow sequencing, not a styling detail.
- **Independent nested forms:** a reused form that already owns an accepted theme boundary keeps that boundary. Do not silently repaint another module's form or merge its validation/state to make an enclosing workspace look uniform; any distinct redesign needs its own authorization.
- **Effective child colors:** a portal marker supplies roles but does not replace literal child utilities. Inspect the reached header, active controls and their count badges, prices and secondary labels. Pair solid action backgrounds with `--hf-on-action`, including dark-mode and nested badges; preserve stock/error semantics. Use a feature-owned child boundary so the correction cannot repaint other consumers.
- **Global card theme:** the app-wide `UCard` root in `vite.config.ts` is `rounded-lg overflow-hidden shadow-sm bg-default`, and `bg-default` resolves to `--hf-surface` through `.hf-ui` (`--ui-bg`), so cards follow light and dark. For form and detail sections still prefer `HfSectionCard` (`src/core/shared/components/form`), which also owns the section header, spacing and border role; table pages use `hf-table-surface`.
- **Legacy forced paint:** an important legacy utility cannot be repaired with ordinary scoped CSS. When a shared control explicitly opts into the new theme, select its semantic presentation conditionally while omission keeps the old classes. Do not add blanket important overrides or recolor unreachable workflow steps merely because their source appears nearby.
- **Toolbar select filter:** a single-choice list filter (status, type) is `ToolbarSelectFilter` (`src/core/shared/components/DataTable/ToolbarSelectFilter.vue`), never a native `<select>` or a bare `<label>`. It is a `USelect` (size `sm`, `aria-label` = its title, 44px trigger) inside `FilterSectionCard`, so mobile gets a titled section in the Filtros sheet and desktop (md+) sits inline beside the search on the same row, as in Products. Pass `portal-class` with the feature's HF hook so the listbox is themed, and `test-id` for specs. The view owns the value and the default: wire `active-filter-count` (1 only away from the default) and `@clear-filters` (reset to the default) on the table or toolbar. Do not add feature CSS that moves `.hf-toolbar-filters` onto a second row. The inline layout is a class contract of `DataTableToolbar` and the select: the search (`w-full sm:max-w-sm`) and `.hf-toolbar-filters` (`min-w-0 flex-1`) share one `sm:flex-row` region, the actions are its sibling on the right (`md:flex-row md:justify-between`), the section card is `md:contents`, and the select is `md:w-44 md:shrink-0`, so it can never be squeezed out of the card. Specs pin it (`ToolbarSelectFilter.layout.spec.ts`); the real-browser check is that the filter's box lies inside the table card and the primary action sits on the search row. References: `PurchaseOrderView.vue`, `SupplierView.vue`; specs `ToolbarSelectFilter.spec.ts`.
- **Editor overlay width:** a create/edit slideover is a right-side `USlideover` whose `ui.content` carries `hf-theme hf-ui hf-form-overlay <feature>-portal`. Nuxt UI caps it at `max-w-md`; a form that needs line cards or a wide table widens that cap explicitly with one `max-w-*` class on the same `ui.content` (purchase orders: `max-w-3xl`, 48rem), never above `max-w-4xl` (56rem). A record with lines or sections is a *record workspace* and takes the 48rem width as its standard (see Patrones, Wide record-workspace slideover). Content must never stretch to the viewport: line length stays scannable and a label stays near its value. A width class that exists only in a `.vue` file is generated by Tailwind's source scan, so verify the width in a real browser at 1440 (see **Evidence servers**).
- **Transition action bar:** actions that move a record between states (confirm, cancel) live in one bar at the top of the editor body, before the form or read-only block: a `<section aria-label="Acciones de la orden" class="order-transition-bar">` (12px radius, `--hf-border`, `--hf-surface-muted`) with the buttons first, left-aligned, and the explanation directly under them as a `role="status"` paragraph. The explanation is always present and says the most useful thing: what is missing (`order-help`), unsaved changes (`order-warning`), or what the action does. Drafts (with the form) and read-only orders share the same bar and the same `data-testid`s; it is absent when no transition is available. Reference: `PurchaseOrderView.vue` (`order-transition-bar`).
- **Evidence servers:** `@tailwindcss/vite` scans for utilities from the Vite root. A throwaway dev server whose root is not the project (`odd/evidence/**/start-runtime-server.mjs`) must add `@source` for `src/` (a pre plugin appends `@source "../";` to `src/assets/main.css`); otherwise every utility that only appears in a `.vue` file (`md:flex-row`, `sm:max-w-sm`, `max-w-3xl`) is missing and the screenshots show a broken layout that production does not have. Before blaming a component, compare the screenshot with the production build.
- **Read-only description lists:** a record shown without edit rights (closed, frozen or permission-limited) is a `<dl>`, not the form with disabled controls. Group label/value pairs in rows; when a record can be shown read-only in more than one state (draft, confirmed, cancelled), one component renders all of them, status included, and server diagnostics appear as readable warnings routed to the field or line they belong to (never raw codes or ids). A read-only view has no buttons, inputs or selects of its own. Lay the pairs out as groups (`<div class="order-detail"><dt/><dd/></div>`, valid inside a `<dl>`): label above value on mobile, two columns from md, with long values (record, location, note) spanning the row (`order-detail-wide`). Line figures are a compact grid (`max-content` label column plus a value column capped at 14rem, right-aligned), never `justify-content: space-between` across the whole width. References: `PurchaseOrderReadonly.vue`, `SupplierView.vue` (`supplier-readonly`).
- **Money in read-only views:** show server decimal strings through `formatDecimalMoney(amount, currency)` (`src/core/shared/utils/currency.utils.ts`): es-MX, **exactly 2 fraction digits** on screen (extra precision rounds half-up for display: `128.125` reads `$128.13`), an unparseable value returned unchanged. The exact value stays available: `decimalMoneyTitle(amount, currency)` returns it (`$128.125`) for the element's `title` **only where the displayed amount was rounded** (`formatDecimalMoneyExact` gives the same text without that condition). It is display-only: never recalculate, and keep the wire string for any request and in data. Money cells are right-aligned with `font-variant-numeric: tabular-nums` (`order-money`); an absent amount reads `—`. Use `formatCentsMXN` only for integer cents.
- **Disabled primary control:** `.hf-primary-control:disabled` (and `[aria-disabled='true']`) is styled once in `houndfe-ui.css` with neutral muted tokens (`--hf-page` fill, `--hf-muted` label, `--hf-border` edge), opacity pinned to 1 and `cursor: not-allowed`. The fill is the neutral page tone, not the blue `--hf-surface-muted` wash, which made a disabled primary read as an enabled soft button in light mode. A solid Nuxt primary without the hook (`button.bg-primary`) gets the same treatment, with the edge drawn as an inset hairline so its size does not change (`hf-disabled-primary.spec.ts`). In dark mode the label is dimmed to `color-mix(in srgb, var(--hf-muted) 60%, var(--hf-page))` (about 4:1): the plain muted label (about 9.6:1) on the page-tone well read exactly like the enabled outline button beside it. Do not fade the primary with `opacity`: it drags the light dark-mode action and its label toward the dark surface (about 3.6:1 at 0.6) and Nuxt UI already applies `disabled:opacity-75`. Feature CSS must not set its own disabled opacity on primaries; a variant background (for example a destructive confirm) is scoped with `:not(:disabled)` so a disabled variant falls back to this treatment. Reference: `purchase-orders-visual.css`.
- **Confirmation summaries:** a dialog that confirms a state transition (confirm, cancel) shows what is affected in a compact `<dl>`: counterpart, location, line count and up to 5 lines as `product · variant — quantity unit`, then `y N renglones más`. It uses readable names only (no ids) and never computes totals; amounts, if any, come from the server. Keep the existing footer, retry on an uncertain result and focus restoration. Reference: `PurchaseOrderSummary.vue`.
- **Feedback:** distinguish initial loading, background refresh, empty data, no filter matches, failure, and success. Do not invent a new retry or operation merely to fill a visual state.
- **Motion:** optional, restrained, and compatible with reduced motion. No animation may delay an operational action.

## 4. Canonical table workspace

Use one recognizable composition, with capabilities selected by the feature rather than enabled everywhere:

**All table pages follow the Products composition:** put the title and subtitle on the page background, outside and above the separate data-workspace surface. Use the shared `hf-page-header`, `hf-page-title` and `hf-page-subtitle` roles, a consistent left alignment, and the same header-to-surface spacing (`gap-6`). Do not wrap both the page heading and table in one card or add another enclosing card. The `hf-table-surface` contains the existing toolbar, feature context, table/card data and footer; preserve each feature's control order and capabilities. This rule applies to table and alternate card modes, not creation/detail forms. Adopt it as modules are changed; it does not authorize an immediate global repaint.

1. **Page header:** title, at most one short subtitle, and existing page-level actions, outside the data surface. Do not duplicate the same primary action in the header and toolbar.
2. **Toolbar:** search and existing filters, followed by relevant table controls and actions. Keep active filters understandable and their clearing behavior unchanged.
3. **Optional context:** existing tabs, summaries, or selection actions only when the workflow has them.
4. **Data surface:** column header, rows, state feedback, and existing row actions.
5. **Footer:** existing totals, page size, result range, and navigation; preserve their actual meaning and query ownership.

The current shared boundary is [`AppDataTable.vue`](../src/core/shared/components/DataTable/AppDataTable.vue), with [`DataTableToolbar.vue`](../src/core/shared/components/DataTable/DataTableToolbar.vue), pagination, and bulk-action components. Prefer adapting existing presentation surfaces over building a second table engine.

### Variants to validate against actual consumers

This is a coverage matrix, not a claim that every screen has been audited or that every capability should be added.

| Use case                          | Shared presentation                                                           | Contract to preserve                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Simple administrative list        | Header, search, rows, existing actions                                        | Existing columns, search scope, navigation, permissions                                     |
| Filtered operational list         | Shared toolbar with feature-specific filters/tabs                             | Filter values, combination rules, reset behavior, URL/persisted state where present         |
| Server-paginated list             | Shared footer and loading feedback                                            | Query parameters, page indexing, page-size behavior, totals, debounce and sorting ownership |
| Selectable list / bulk operations | Selection indicators and contextual action region                             | Stable row identity, selection scope, cross-page semantics, eligibility and confirmations   |
| Rich cells                        | Consistent image, primary text, supporting text, status and numeric alignment | Original values, fallbacks, units, full-detail access and feature-owned formatters          |
| Expandable or grouped rows        | Clear expansion/group hierarchy                                               | Existing expansion state, nested actions, aggregate meaning and loading ownership           |
| Wide analytical table             | Legible numeric columns and contained horizontal scrolling                    | Required columns, exact precision, totals; the user's own pinning, widths and visibility    |
| Mobile cards / alternate display  | Same hierarchy and tokens, feature-owned card content                         | Same data/actions/error states; existing display-mode and breakpoint behavior               |

Before implementation, map actual table consumers to this matrix and record exceptions. Missing cases extend the matrix with evidence; they do not justify speculative props or a universal configuration language.

### Table details

- Align names and descriptive text left; numbers and money right; use tabular numerals for comparisons.
- Preserve currency, units, precision, timezone, and existing domain formatters. Styling is not permission to recalculate values.
- Use restrained dividers and readable column headings. Make sortable columns identifiable only where sorting already exists.
- Distinguish hover, keyboard focus, selection, disabled actions, and status. Row hover alone is not selection.
- Keep identifiers, totals, and essential actions discoverable. Long notes may wrap or have a deliberate full-content path; do not silently truncate information.
- Keep row-action locations consistent: the Acciones column is last and holds only the ⋮ `RowActionsMenu` when a row has more than one action. Moving an action into the menu must not remove required access or change its meaning (see Patrones, Row actions menu).
- Every list on `AppDataTable` gets the full column layout: drag reorder, pin left/right, resizable widths, visibility, density and the «Columnas» panel, saved per user and list (see Patrones, Table layout). This replaces the old «do not add them to every table» rule: the user asked that every table in the system be drag and drop, pinnable on either side and resizable (2026-11-07). Small tables inside forms or details stay simple with the same styling.
- Keep failure distinct from empty results in table and card modes. Background refresh is not an initial empty loading screen.
- On narrow screens, contain wide-table scrolling inside the data region rather than overflowing the page. Retain the current table/card choice unless a separate interaction change is approved.
- Table and card modes must preserve the same values, eligible actions, permissions, status meanings and failure/empty distinctions. Preserve the existing mode persistence, breakpoint behavior and filter/query ownership; changing presentation is not permission to reset saved preferences or fetch a different data set.
- Targets: readable 14px table text, comfortable vertical padding, and 44px touch hit areas. Validate compact layouts with actual content, long labels, selection controls, and row actions.

### Existing creation/detail workspaces

When creation and detail already share a route-switched workspace, treat them as one presentation boundary and verify both routes. Preserve the existing section order, customer/product interactions, fields, validation, action eligibility and totals; do not force that workspace into the table composition or split state merely to restyle it. Keep its existing sticky regions and bounded or full-width layout according to the current task. Child dialogs and sheets remain part of the same migration inventory.

Evidence: `QuotationDetailView.vue` serves both `/pos/cotizaciones/nueva` and quotation detail; `QuotationsListView.vue` provides persisted table/card modes and feature-owned filters. These are existing contracts, not requests to add this architecture to other modules.

## Patrones

Reusable UI patterns approved on the purchase-order artboards: list `02-propuesta-lista`, open order `04-propuesta-orden` and mobile `05-propuesta-movil` (`design/ui-clarity-orders/`). Each pattern says what it is, when to use it and where it lives. The artboards are the visual source of truth; the code references are the foundation delivered with them. Documentation is not evidence that a screen already follows a pattern: screens adopt them as they are changed.

### Text diet

The screen must answer "what do I read, what do I do next?" at a glance. Four rules decide what text earns its place:

1. **No permanent help paragraphs.** A paragraph that explains the screen, a state or a button does not ship. If it is needed, shorten it to a label or move it to the element it explains.
2. **Help lives next to what it blocks.** A disabled primary action is explained by the checklist right above it (see Issue checklist), a field in error by its own message. Nothing explains a thing that is not in front of the user.
3. **Counts only near the limit.** A character counter appears from 90% of the maximum (`1,850 / 2,000`, 12px, weight 600, `--hf-warning`, `--hf-danger` at the limit, `aria-live="polite"`) and is absent before that.
4. **One primary action per view.** One solid `--hf-action` button per page, slideover or card; everything else is outline, ghost or lives in a ⋮ menu. A primary is never repeated in header and toolbar.

Say each thing once: a pending item appears in the checklist, not also in a banner, a tooltip and a paragraph.

### Balanced color

Surfaces are neutral: `--hf-surface`, `--hf-surface-muted` and `--hf-border`. Color is reserved for three jobs: **status** (badge tones), **urgency** (warning/danger tints and markers) and the **single primary action**. A view with more than one solid colored element, or a decorative colored panel, has too much color. Links use `--hf-action` with an underline; gold stays a brand accent.

### Typography

Geist, through `--hf-font` (`--shell-font` and `--font-sans` follow it; Manrope and Inter are retired). Weights scale: **400** body, **500** medium UI labels and menu items, **600** names, titles, column headings, badges and money, **700 is not used for names or titles** (bold names drop one step). Figures use `font-variant-numeric: tabular-nums` (`.hf-figure`). Sizes: page title 28–32px, detail title 22px (17px on mobile), section 16px, body 14px, secondary 13px, badge and meta 12px.

### Page header

Page background, outside the data surface: the title, and **at most one short subtitle** (`hf-page-header`, `hf-page-title`, `hf-page-subtitle`). If the title says it, there is no subtitle. No eyebrow, no explanation, no design notes. Reference: artboard 02, `houndfe-ui.css`.

### Shell palette

The shell has **no palette of its own**. `unified-shell.css` declares its `--shell-*` names as aliases of the `--hf-*` foundation (`--shell-page` = `--hf-page`, `--shell-card` and `--shell-chrome` = `--hf-surface`, `--shell-ink` = `--hf-ink`, `--shell-muted` = `--hf-muted`, `--shell-border` = `--hf-border`, `--shell-muted-surface` = `--hf-surface-muted`, `--shell-action` = `--hf-action`, `--shell-active` = `--hf-active-soft`, `--shell-on-action` = `--hf-on-action`), in one rule for the root, the teleported portal and the toast. The light and dark values come from `houndfe-theme.css` and flip with `.dark`, so the chrome and every routed screen share the same blues by construction. The Products-only bridge (`.products-visual` and `.hf-shell-products-portal`, which remapped `--hf-*` onto a second set of hex values) is deleted, and so is `--shell-table-head`. New shell code uses `--hf-*` directly; do not add hex to `unified-shell.css`. Pinned by `unified-shell.spec.ts` (aliases, no hex, no `--hf-*` remap) and `toast.rendered.spec.ts`.

### Navbar breadcrumb

The shell breadcrumb shares one row with the menu and icon buttons, so it never wraps: every crumb is one line and a long name truncates with an ellipsis (full text in `title`). On mobile (< 768px) only the current page shows; ancestors and chevrons hide. Below `lg` the menu toggle is the only sidebar control: the desktop collapse button (`hf-shell-collapse`) hides, so the page name keeps the room. Reference: `DashboardLayout.vue`, `unified-shell.css` (`hf-shell-breadcrumb-item`, `hf-shell-breadcrumb-ancestor`); spec `unified-shell.breadcrumb.spec.ts`.

### Toolbar

One row inside the table surface: search (`sm:max-w-sm` on desktop, full width on mobile), then the filters, then `Columnas` and the primary action at the far right. When the row runs out of space the search gives way first, down to a 12rem floor (`min-w-48`); the filters keep their width (`shrink-0`) and the actions never shrink or slide over the filters (`hf-toolbar-actions shrink-0`, `DataTableToolbar.vue`). A single-choice filter shows its name inside the control (`Estado · Todas`, 208px wide) instead of a separate label, and it **stays on the search row** from md: layout belongs to `DataTableToolbar`, and no feature stylesheet may grid `.hf-toolbar-filters` onto a second row (the products scope did, and the "Todos" select wrapped; `ToolbarSelectFilter.layout.spec.ts` now fails if another feature does it). The prefix is built by `ToolbarSelectFilter` from its `label` prop, so no consumer repeats it; it shows from md up, because on mobile the titled section of the `Filtros` sheet already names the control (spec `ToolbarSelectFilter.spec.ts`). **The refresh button leaves the toolbar** (artboard 02): `showRefresh` is off by default in `DataTableToolbar` and `AppDataTable`, the error state's `Reintentar` is the retry, and background refresh shows in the table. A consumer that passes `show-refresh` explicitly keeps its button.

**Mobile (< md) is two rows.** Row 1 is the search, full width. Row 2 is ONE row: `Filtros` on the left (with its count badge) and the actions on the right, with the primary last, at the right edge, **always with its label and icon** (`+ Nuevo producto`, or a short label such as `Nuevo`). There is no icon-only primary, and no separate row for the refresh or for `Filtros`. **A list with no filters has no `Filtros` button**: `AppDataTable` forwards `#filters` and `#actions` to the toolbar only when the screen provides them (an always-present wrapper rendered an empty fragment, so roles, users, tenants, members, payment methods and details, and customers showed a button that opened an empty sheet); spec `AppDataTable.toolbarSlots.spec.ts`. Section headings inside the filters sheet are quiet sentence-case text (`DataTableFilters`), never uppercase. Order of the right cluster: refresh (only if asked for), `Columnas`, the `#actions` slot, then the primary. With no filters the cluster sits alone on the right. The row never wraps; a long label truncates. Reference: `DataTableToolbar`, `ToolbarSelectFilter` (see Toolbar select filter above), artboards 02 and 05; spec `DataTableToolbar.spec.ts` (mobile two-row layout).

### Table row

| Part | Rule |
| ---- | ---- |
| Primary text | The record's name, weight 600, `--hf-heading`, one line with ellipsis (`.hf-row-primary`). Held by a real `<button>` or link so assistive tech has a target. It is a **text button, not a 44px control**: `.hf-row-primary` sets `min-height: 0` and no box or padding, because the hit area is the whole row (clickable row), and it keeps a 2px `--hf-focus` ring since it is the row's tab stop. A feature must not give it the 44px control height. |
| Secondary line | One line under the primary, 13px `--hf-muted` (`.hf-row-secondary`): the note or description, never a second name. |
| Clickable row | The whole row opens the primary target. In a table, pass `:row-open="open"` to `AppDataTable`: it adds `.hf-clickable-row` (pointer, 45% muted hover tint) to body rows and calls `open(row)` on a plain primary click, ignoring interactive children (`isInteractiveTarget`), modified or secondary clicks and text selection. Rows get no `tabindex`; keyboard access stays on the primary button. Unset, the table is unchanged. Cards (`#mobile-card`) bind `useClickableRow().rowProps(item)` themselves. The per-feature delegation (a wrapper `@click` that finds the row by index or id, plus local `tbody tr` hover CSS) is **no longer the pattern**; do not copy it. Focus is a 2px inset ring (`.hf-clickable-row:focus-visible`). Reference: `AppDataTable.rowOpen.spec.ts`, `PurchaseOrderList`, `SupplierList`. |
| Figures | Right-aligned in table cells, tabular (`.hf-figure`); absent amount reads `—`. The right alignment is scoped to `td`/`th` (`td .hf-figure`, `td.hf-figure`): the same class in a stat card or a summary panel only gives tabular numerals and follows the card's own alignment (spec `hf-figure-scope.spec.ts`). |
| Dates | Short and muted (see Money and dates). |
| Acciones column | Last, 64px, header visible only to assistive tech, **only** the ⋮ menu (`RowActionsMenu`). Never two buttons in this column. Its column keeps `meta: { class: { th: 'w-16', td: 'w-16 text-right' } }`; the core CSS reserves exactly 4rem for it and never clips or overlaps the menu. |
| Name column | The record's name has priority width. `AppDataTable` marks the **first data column after the selection column** (never `select` or the Acciones column, and hidden columns are skipped) with `hf-col-primary`; `meta: { primary: true }` on a column overrides the default. Its default width is 256px (bounds 160–1200px) and it takes the free space of the surface until the user sizes it; then the free space goes to the last centre column the user has not sized (`columnLayout.utils.ts`, `AppDataTable.vue`). Classes the column already declares in `meta.class` are kept. Helpers: `primaryColumn.utils.ts`; specs `AppDataTable.primaryColumn.spec.ts`, `hf-data-table-fit.spec.ts`. |
| Widths and fit | **Fixed layout with per-column widths** (the user asked for resizable columns, 2026-11-07; the old auto-layout fit with `max-width: 0`, a 7rem floor, a 40% name column and «up to 8 columns with no horizontal scroll» is retired). The table is `table-layout: fixed`; every cell reads `var(--hf-col-w-<id>)` and the table `--hf-table-w` (min 100%), so a user width holds exactly and never follows content (`houndfe-ui.css`). Defaults (`columnLayout.utils.ts`): selection 48px, Acciones 64px (its declared `size` wins), name 256px, a `w-N` header class N×4px, else the declared `size`, else 128px; other columns resize within 80–640px unless they declare `minSize`/`maxSize`. **At default widths the table fits:** when the defaults exceed the surface, the columns the user has not sized shrink proportionally toward max(their minimum, 96px) (`SHRINK_FLOOR`), the name column toward 160px, measured border-safe. **Horizontal scroll** (`overflow-x: auto`, `overscroll-behavior-x: contain`, inside the surface) appears only when user widths or those minimums exceed the surface. Cells truncate inside their width with an ellipsis and 12px inline padding; put long text in `.hf-row-primary`/`.hf-row-secondary`. Pinned cells are opaque (Nuxt paints them at 75%, which showed neighbours through the ⋮). Say each fact once: an age column and a date line under another cell are the same fact, so keep one. A status badge in a narrow cell shrinks to the cell and its label ends in an ellipsis, dot or urgent icon kept on its line (`hf-table-header-polish.spec.ts`), so keep badge labels short; that ellipsis is only the fallback for a column the user narrowed. A badge never hides its action words: when a label can exceed its column, the column grows, the label is shortened, or the badge takes `wrap` (two lines, full label as `title`; `ReceiptList.vue` «Revertida · pagada (reclamar reembolso)»). Rule: `design/system.md` «Status badge in a narrow column». Pinned by `hf-data-table-fit.spec.ts`. |
| Save state | A saved record's primary save stays disabled until there are edits, wherever it sits (header, mobile bar or save bar); creating a record is unchanged. |
| Segmented control | A sliding-pill segmented control keeps its full width (`width: max-content`) and scrolls inside its container, so the pill stays under the active option. |
| Dialog buttons | Stacked dialog buttons are 44px tall below `sm` (`min-h-11 sm:min-h-0`). |
| Unfixable error | An error that retrying cannot fix uses the error state with no button: a title saying what happened and one line saying who fixes it (for example the editorial `EDITORIAL_STATE_UNREADABLE`). While a page shows a read error, its header keeps only its title. |
| Who and when | A row whose twins differ only by person and time names them as one secondary line under the name, not as an extra column (cash sessions: «Ana Cajera · 31 oct, 08:05 – 19:45»). Custody cards say who sent the money and from which register on the date line and show the sender's note when there is one. A missing name or time shows nothing, never a placeholder or an id. |
| Height | Row height follows the user's density (Table layout): Cómoda, the default, is 64px with a secondary line (cell padding 10px vertical, so a two-line cell is about 64px, never 90px+); Normal 48px and Compacta 40px show the primary line only. 40px column headings in muted 13px/600 in every density. |
| Header | **One neutral style for every table**, set once in `houndfe-ui.css` (`.hf-data-table`): a faint wash of `--hf-ink` over `--hf-surface` (`--hf-table-head`, 4%), `--hf-muted` 13px/600 headings, sort buttons that inherit the heading style. The old band painted `--hf-surface-muted` (a blue wash) with the navy `--hf-heading`, and the Products-only shell bridge swapped in a second blue, so Products never matched sales, customers or quotations. No feature stylesheet sets a `thead` or `th` colour for `AppDataTable`; pinned by `hf-data-table-header.spec.ts`. Plain `<table>`s inside forms and details take the same header from `.hf-plain-table` (see Table layout, Plain tables). |
| Pagination | `Mostrando 1-4 de 4` is one line (`whitespace-nowrap`, never shrinks); the page-size menu and the pager take the rest of the row. Spec `DataTablePagination.spec.ts`. |

The clickable-row contract: a click or Enter from an **interactive child** (the ⋮ menu, a link, a checkbox, an input, anything marked `data-row-ignore`) never opens the row; neither do secondary clicks, modifier clicks or a click that ends a text selection. Enter opens only when the row itself has focus. When the primary cell holds its own button, pass `{ focusable: false }` so the row is not a second tab stop. Wiring: `v-bind="rowProps(item)"` on a `<tr>` or card, or `onClick`/`onKeydown` from the composable inside UTable's `@select`. Reference: `useClickableRow.ts`, artboards 02 and 05.

### Table layout (premium tables)

The user asked (2026-11-07) that every table be drag and drop, pinnable left or right, resizable and «mucho más premium»; the agreed direction is artboard 01 of `design/premium-tables/` plus the totals row and view tabs of 02. Every `AppDataTable` list gets all of it; small tables inside forms or details stay simple with the same styling. Source of truth: `src/core/shared/components/DataTable/` (`README.md`), `houndfe-ui.css`, `useTablePreferences.ts`, `useTableViews.ts`.

- **Resize:** an 8px `col-resize` handle on each header's right edge (2px line, `--hf-border` on header hover, `--hf-action` while dragging or focused) with a width tooltip («Estado · 152 px») while dragging; double-click autofits; Alt+←/→ on the header resizes by 16px (`RESIZE_STEP`); the ⋯ menu has «Ajustar ancho al contenido» and «Restablecer ancho» (disabled until the column is sized). Announced «Ancho de X: N px». The handle is out of the tab order; the header is the focus target.
- **Header and ⋯ menu:** the label is the single focus target (2px inset `--hf-focus`). On hover or focus a grip floats in the left padding and a 28×32px ⋯ over the right padding, fading the label under it; a pinned column shows a pin mark in `--hf-active`; the sort arrow shows on hover/focus and always once sorted. Menu groups, in order: Ordenar ascendente / descendente (and Quitar orden when sorted) · Fijar a la izquierda / Fijar a la derecha (Desfijar on the current side) · Mover a la izquierda / derecha (Alt+Shift+←/→) · Ajustar ancho al contenido, Restablecer ancho · Ocultar columna (never on the name column). Shift+F10 opens it from the header. Esc returns focus to the header.
- **Drag reorder:** the whole header drags; the dragged column tints (`--hf-active-soft` 70% over surface), a ghost with an `--hf-action` border follows the pointer and a 2px `--hf-action` drop line with end dots marks the target across the full height. Keyboard path: Alt+Shift+←/→ or the menu. Moves are announced in Spanish («Columna Total movida a la posición 3 de 10»).
- **Pinning:** any column pins left or right from its ⋯ or the panel; pinned cells are sticky with offsets from the current widths. The last left-pinned and the first right-pinned column draw a `--hf-border` divider and a soft ink shadow **only while content is scrolled under them** (150ms fade, none under reduced motion). Selection is locked at the left edge and Acciones (`actions`, `acciones`) at the right: never moved, pinned elsewhere or resized (`tableLayout.ts`).
- **Locked Acciones width:** the locked `actions`/`acciones` column is 64px unless the column declares a `size`, which wins (`columnLayout.utils.ts` `defaultColumnSize`; the stock table's labelled «Ajustar» declares 112). It stays locked at the right edge, never moved, resized or hidden, with its header label only for assistive tech (`sr-only` «Acciones»). Do not rename the column to escape the 64px default: a renamed column becomes an ordinary column that can move, hide and shows a lone pin mark when pinned. Spec: `AppDataTable.layout.spec.ts`.
- **Plain tables:** small `<table>`s inside forms and details stay plain and add `hf-plain-table` (`houndfe-ui.css`): the `--hf-table-head` wash, `thead th` in `--hf-muted` 13px/600, cell hairlines on `--hf-border` with none under the last row, tabular figures. Spacing and the table model stay in the feature stylesheet; no feature repaints the look. Rows hover only with `hf-plain-table--hover`, for rows that do something (the editable product tables, the chart's data table); rows that do nothing, like a sale's items, get no hover. Users: `ProductVariantsTable`, `VariantPricingTable`, `ProductPriceMarginTable`, `PriceListSection`, `SaleDetailItemsList`, `BranchSalesTrendChart`. Guard: `hf-plain-table.spec.ts`.
- **«Columnas» panel:** in the toolbar by default (`:enable-column-visibility="false"` removes it); the button reads «Columnas · 1 oculta» when columns are hidden. A 23.25rem popover: «Densidad» on top, then «Fijadas a la izquierda», «Columnas», «Fijadas a la derecha» with draggable 44px rows (↑/↓ from the grip; crossing a section pins or unpins), pin buttons (`aria-pressed`) and visibility switches (the name column is always visible), and «Restablecer columnas» in the footer (`@reset-columns`). Below md or in cards mode it opens a bottom sheet with switches only, which also choose the card fields (`#mobile-card` receives `isColumnVisible`). No drag or resize on touch.
- **Density:** a radio group «Densidad de filas» at the top of the panel: Compacta 40 / Normal 48 / Cómoda 64, the default (`tableLayout.ts` `DEFAULT_TABLE_DENSITY`). Never in the toolbar or the mobile sheet; `:enable-density="false"` removes it.
- **«Guardado en tu vista»:** with `persist-layout`, a user change of order, pinning, width, visibility or density shows a quiet success pill for about 2s under the toolbar's right edge (out of the flow) and announces it; never on load, reset or a layout change by props. A screen with saved views does not set `persist-layout` (it would contradict «Cambios sin guardar»).
- **Bulk bar:** while rows are selected, a bar fixed in the viewport, centred over its table, 24px above the safe area: count chip, optional `#bulk-summary`, the actions with the destructive one last in `--hf-danger`, and ✕ «Quitar selección».
- **Totals row:** opt-in through column `meta.total` (count, sum, custom) or a server `totals` prop; a 40px footer sticky at the bottom on the header wash, 13px/600 tabular, aligned to order, widths, pinning and visibility. The label carries its scope: «Esta página», «Selección» when rows are selected, «Total del filtro» with server totals. Hidden in cards, loading, error and empty. Used on Ventas, Compras, Caja and Reembolsos.
- **Saved views:** tabs above the toolbar (`DataTableViews`): personal, stored in this browser; «Cambios sin guardar», «Restablecer», «Guardar vista» (as new, rename, delete); a «Vista:» select below md. Views never write the URL. Ventas ships «Todas», «Cobranza», «Entregas».
- **Toolbar-less table:** with no toolbar there is no panel, so the ⋯ menu ends with «Restablecer columnas» instead of «Ocultar columna», and «Guardado en tu vista» sits at the surface's top-right corner.
- **Persistence:** the layout `{ order, pinning, sizing, visibility, density }` is versioned (`TABLE_LAYOUT_VERSION` 1; the old `{ pinning, visibility }` shape still reads) in `localStorage` under `table-preferences-<persistKey>`; views under `table-views-<persistKey>`. Every list passes a `persistKey`: **one key per list, never per record** (one for every kardex, one for every branch's members: `StockKardex.vue`, `AdminTenantMembersView.spec.ts`). Guards: `hf-data-table-fit.spec.ts`, `hf-table-header-polish.spec.ts`, `hf-columns-panel.spec.ts`, `hf-table-density.spec.ts`, `hf-table-totals.spec.ts`, `hf-table-views.spec.ts`.

### Status badge

`StatusBadge`: a dot on the left, a tinted soft background and a 600 label, 24px high, 6px radius (artboard 02). Tones: **neutral** (draft/archived/cancelled), **info**, **success** (confirmed/active), **warning**, **danger**. Colors are token pairs defined once in `houndfe-ui.css` and pinned for AA contrast in both themes. Never invent a per-feature color for a state: map the domain state to a tone in the feature. Two kinds of label are **always neutral**: a **draft** (`Borrador`) is neutral in every module (it was warm on purchase orders and blue on quotations), and a **payment method** (Efectivo, Tarjeta, Transferencia) is a plain neutral chip because it is not a state. The helper `neutralToneGuard.utils.ts` (`findNonNeutralTones(map, DRAFT_STATE_KEYS | PAYMENT_METHOD_KEYS)` for a runtime map, `scanToneMapSource` for source text) backs `neutralTone.guard.spec.ts`, which scans every source file and fails for a map that gives a draft or a payment method any other tone.

`urgent` draws more attention without shouting: a deeper tint, a border and an icon in place of the dot (no motion, no solid fill). It is spoken too (`Estado: Vencida, urgente`). Use it for states that need action now; if everything is urgent, nothing is. Next to the badge, an inline marker (`⚠ 1 aviso`: warning icon plus 12px/600 `--hf-warning` text) says there are pending items without a second badge. Selection and financial status never share a tone vocabulary by accident. The legacy `AppBadge`, `StatusDotBadge` and `DotBadge` were deleted; a neutral count (no status) is plain text on `--hf-active-soft`, like the bulk-selection count.

### Row actions menu

`RowActionsMenu`: the ⋮ icon button (44px, ghost) opens a menu; every action is an item with an icon and a label. Rules:

- More than one action on a row, card or line goes in the menu; a single frequent action may also surface, but the menu still exists for the rest.
- The `aria-label` names the row: `Acciones de la orden de Distribuidora Veterinaria del Norte, borrador`.
- Order by frequency, then **destructive last, after a separator**, in `--hf-danger` (`Descartar borrador`). Items that need confirmation end in `…` (`Confirmar…`, `Cancelar…`) and open a confirmation; destructive ones keep their confirm dialog.
- Items vary by state (draft: Continuar, Confirmar…, Cancelar…, Descartar borrador; confirmed: Ver orden, Cancelar…). A state with no action shows no ⋮.
- Keyboard: Enter/Space/ArrowDown on the button opens, arrows move, Escape closes and returns focus. Clicks and keys stop at the menu so a clickable row never opens from it.
- The teleported menu carries `hf-theme hf-ui` (plus the feature's `portalClass`).

Reference: `RowActionsMenu.vue`, artboards 02, 04 and 05.

### Money and dates

Money: server decimal strings through `formatDecimalMoney`, **2 decimals on screen, exact on hover and in data** (`title` from `decimalMoneyTitle` where rounding happened; the wire string is never changed), right-aligned, tabular, `—` when absent; the FE never sums amounts (totals come from the server). Dates in lists and meta lines are short and display-only: `formatShortDateTime` gives `3 nov, 20:43` in es-MX, and the year only when it differs from the current one (`3 nov 2025, 20:43`). Keep the wire value for requests and the full date for detail views and tooltips. Never render ids. Reference: `dateTime.utils.ts`, `currency.utils.ts`.

### Detail header

Top of the record workspace (artboard 04), in this order:

1. **Meta line** (13px muted, wraps): status badge, then `location · guardada 3 nov, 20:43`. The date part never breaks inside (`white-space: nowrap`, `.order-header-when`); the location gives way first (`.order-header-where`: ellipsis).
2. **Title** (22px/600, `--hf-heading`, tracking -0.02em, one line with ellipsis): the record's name.
3. **Actions** on the right: **one** primary button (`Confirmar orden`), the ⋮ menu for the rest (`Más acciones de la orden`, destructive last: `Descartar borrador`) and the close button. No loose secondary buttons.
4. **Step strip** underneath when the record has a flow.

On mobile the header is a bar: close, meta plus title, ⋮; the primary moves to the sticky action bar.

### Detail page scroll

Every detail page (sale, product, promotion, quotation, employee, delivery route) sits in `DetailPageFrame` (owner decision: «Todos los detalles iguales»). The frame cancels the dashboard body's padding and fills the panel; the **header** (Detail header) is pinned at the top by the flex column, flush under the navbar, its surface full width and its content aligned with the body's column; the **full-width area below is the only scroller**, so the wheel and the scrollbar work anywhere on the page, also beside the content; each page centres its content inside it (`mx-auto max-w-*`); the **footer** slot holds the sticky mobile action bar. Never make the header `sticky` (inside the padded body it is offset into a blank strip above it) and never make a `max-w-*` column the scroller (outside it the wheel does nothing on wide screens). Sticky children (a summary aside, a save bar) stick to the frame's scroller. Reference: `src/core/shared/components/DetailPageFrame.vue`; spec `DetailPageFrame.spec.ts`.

### Step strip

`Completar → Guardar → Confirmar`, an `<ol aria-label="Pasos para confirmar">`. Each step is a 22px circle (20px mobile) plus a 13px/600 label, joined by a 24px hairline. States: **done** (`--hf-success` fill, check), **current** (`--hf-action` fill), **upcoming** (outline, muted). The current step is derived from the record: pending items, then unsaved changes, then ready. A count rides on the step it belongs to (`Completar · 1 pendiente`, `(1)` on mobile, `--hf-warning` weight 500). It shows where you are; it is not navigation and does not block.

### Issue checklist

One panel (`--hf-surface-muted`, 12px radius, `--hf-border`, 13px) titled for assistive tech (`aria-label="Pendientes para confirmar"`) above the form, listing **each pending item once**, grouped by **issue family**, never by field: every cost sub-field of a line (amount, currency, unit, taxes) is one `Falta el costo`; the same goes for quantity and for product/variant references. A family spanning several lines is one item (`Falta el costo en 3 renglones`) that links to the first line; order-level issues (supplier, lines) stay single items. An item is an icon, the label and one link (`Falta el costo` + `Ir a Collar ajustable`; `Ver renglón` on mobile). The exact field is marked inside the open line editor, where it is outlined. The link expands the line if needed and focuses the field. States, in priority: pending (`--hf-warning` 600), blocked-by-save (`Guarda el borrador para validar el costo`, muted), all clear (`Lista para confirmar`, `--hf-success`). The disabled primary points at it with `aria-disabled="true"` and `aria-describedby`, so the checklist is the only explanation of why the button is off. The field itself shows `aria-invalid` with a `--hf-danger` border and ring; no repeated message.

### Wide record-workspace slideover

A right-side slideover for editing a record that has **lines or sections** (an order, a route, a quotation). Desktop width is **48rem**: one `max-w-3xl` on the same `ui.content` that carries `hf-theme hf-ui hf-form-overlay <feature>-portal`, `max-width: 100%`, over a dimmed scrim (page at 78% surface). Structure: a fixed header (Detail header), a scrolling body (20px/24px padding) and a fixed footer (Footer save state). On mobile it becomes a full screen with its own top bar and a sticky bottom action bar.

This **refines the Editor overlay width rule**, it does not replace it: a plain create/edit form keeps Nuxt UI's `max-w-md`; a record workspace uses `max-w-3xl` (48rem); nothing exceeds `max-w-4xl`. Content never stretches to the viewport. Use it when the user edits a record with lines or sections, not for a four-field form. Reference: artboard 04, `PurchaseOrderView.vue`.

### Urgency tones

Urgency is shown where the problem is, in the warm tones, and always with text:

- A row or line with a pending issue gets the **`--hf-warning-soft` row tint** (artboards 04, 05).
- The missing value is replaced by **one `Falta` marker**: triangle icon plus `--hf-warning` 600 text in the cell that lacks it (`Falta` instead of the cost). The missing part is a description, not a second visible line: `title` plus an assistive-tech-only span (`.order-missing-part`) on desktop, plain text on the mobile card (`Falta el costo`). The subtotal stays `—`.
- In a list, `1 aviso` / `N avisos` beside the status badge, read from the server's checklist item count (never recomputed; `Con avisos` only when a response lacks the count; none at 0 or on a non-draft order); urgent states use `StatusBadge urgent`.
- `--hf-danger` is for what is wrong or destructive: a field in error, the limit reached, the destructive item. Pending is warning, never danger.

### Inline line editing

Lines are **compact rows** (product with variant under it, quantity with unit, unit cost, subtotal right-aligned and tabular, ⋮), not forms. Activating a row (click or Enter, never from the ⋮) expands an **edit row** under it on a muted tint with labeled fields in one grid (quantity · cost · taxes · `Listo`; two columns with the last field full width on mobile). The product button carries `aria-expanded`, `aria-controls` and an `aria-label` that names the line (`Editar renglón 2: Collar ajustable, Chico · Azul`). `Listo` (outline) collapses it and returns focus to the line. A line with an issue opens straight from the checklist link. Per-line actions (`Quitar renglón`, destructive) live in the line's ⋮, never as a trash button on the row. `Agregar renglón` is an outline button in the section heading (`Renglones · 3`).

### Editable data table

A record whose data is a grid of **definitions by destination** (the product's catalog content: one row per datum of the family, one column for the product and one per presentation) is an editable table, not a list of forms (`EditorialAttributeTable`, artboard `design/product-content-editor/03-attribute-table.html`). Rules:

- **Rows** are the family's definitions by human label, sorted by label; never codes (`animal.target`). Definitions carry no topic metadata (their `groups` are option groups), so there are no group headers until the backend sends one. **Columns** are `Producto` plus one per presentation, and a column exists only where some binding allows its target; a cell with no binding shows a quiet `—` and says, to assistive tech, where the datum is filled.
- **Each cell edits in place** with the control of its type (`EditorialAttributeCell`): text, sí/no select, single select, a checkbox list for several options, number with unit, range with unit. A unit chosen before the value is cell-local; a single unit is implied and shown as text. Emptying a control removes the assignment instead of leaving a blank that cannot be saved.
- **State chip** (`StatusBadge`, neutral) only when the cell is not a known value: `Sin dato`, `Desconocido`, `No aplica`. The per-cell `⋯` (`RowActionsMenu`) offers `Desconocido`, `No aplica`, `Agregar evidencia` (a small popover with source and date, secondary, only on a known value) and `Quitar dato` last. In a state cell the first item is `Escribir valor`.
- **Errors sit next to their cell**: `aria-invalid` on the control, `aria-describedby` to a `--hf-danger` message under it (`role="alert"`). Save problems are mapped to the cell by value index; those that belong to no cell go in one alert above the table.
- **Keyboard**: Tab and Shift+Tab move through the controls cell by cell, Enter in a text control finishes it and goes down the same column (it never submits), the `⋯` opens with Enter, Space or ArrowDown.
- **Completeness and filter** live in the toolbar: `N de M datos` counts ROWS (a row is complete when every applicable cell has a value or an explicit `Desconocido`/`No aplica`), and the `Solo faltantes` badge is the number of incomplete rows, so both always agree. `Solo faltantes` keeps the rows that were missing when it was switched on so a row does not vanish under the cursor.
- **Mobile** (below md): each row is a stacked card (Mobile cards): the label with its `Interno`/`Requerido` markers, the state chip and ⋯ on the first line, and the control at full width below (one labeled control per presentation). There is no horizontal scroll.
- **Field style**: every cell control (text, number, single and multi choice, unit, range) shares the app field style: the same height and border token, a muted `Elige…` placeholder, and a chevron on every choice trigger.
- **Save bar**: a sticky bar flush to the bottom of the content column (`bottom: 0`, `--hf-surface`, border-top, no gap) with the save state on the left and one primary `Guardar`, disabled with the shared disabled primary while there are no unsaved changes. The content reserves space so the last row is never hidden behind it.
- **Presentation cards** sit above the table, one per presentation (`Producto` when there are no variants). Each question's label goes above its chips. One source per card (`¿De dónde sale esta información?` plus `Revisada el` with the app date picker) feeds the evidence and Fundamento of every answer. An answered card folds to one line: name, answers (truncated, full text in `title`), source · date (never truncated), `Editar` and ⋮. With several presentations only the first unfinished card is open; the others offer `Copiar respuestas de …`. Removals use `ConfirmModal`; the care review opens in a side drawer.
- **Read-only** users see the same table as words, with no controls and no menus.
- Stored data the grid cannot show (a presentation that was removed, a definition outside the family) stays in the document untouched, with the note `N datos guardados no aparecen en la tabla. Se conservan.`

### History drawer

History is secondary, so it lives behind a `Historial` button in a right `USlideover` (`w-full max-w-xl`, content `hf-theme hf-ui hf-form-overlay`), never on the page (`EditorialHistoryDrawer`). Plain words only, no cycles, revision numbers, ids or acknowledgements. Two parts: a **timeline** of what exists (`Borrador`, `Versión publicada`, each named once as plain text, no badge; `Guardado el 4 nov, 13:40` only when the date is known: the server sends none, so it is the time this session saved), and a **two-column comparison** `Publicado | Borrador` of only the fields that changed (`buildEditorialHistoryChanges`: labels, option and unit labels, presentation names). The draft side carries a 3px `--hf-action` left border, the published side the muted surface; a side with no value reads `—` (`Sin dato` for assistive tech). With nothing published it says there is nothing to compare, with no changes it says the draft equals the published version.

### Quiet refresh after a save

An acknowledged write does not install state, so the screen reads the saved draft once, explicitly, after it (`refresh(choice, { quiet: true })`). If that read fails the write still stands: the footer keeps `Guardado · 4 nov, 13:40` and adds a quiet `No se pudo actualizar la vista · Reintentar`; the page never turns into the error state and nothing suggests the save failed. A refusal (401, 403, 404) is still a refusal.

### Footer save state

The footer of the workspace (border-top, `--hf-surface`) holds the **save state** on the left and the **secondary save action** on the right: `Guardado · 3 nov, 20:43` (word in `--hf-success`, date muted) or `● Cambios sin guardar` (`--hf-warning` dot), `aria-live="polite"`, and `Guardar borrador` as an outline button. The primary action stays in the header, so saving never competes with confirming. Operational save and publication remain distinct (see Component rules). The product's content editor has no header primary, so its footer carries the single primary beside the state (`Guardar` with changes, `Publicar` once all is saved, see Publicar en Contenido); on mobile it is the sticky bar, and the product's own `Guardar cambios` is hidden on that task so the view has one primary.

### Sticky mobile action bar

On mobile the workspace's actions live in a bar pinned to the bottom of the screen (artboard 05): `--hf-surface`, border-top, 12px/16px padding, 8px gap, 44px buttons; the secondary (`Guardar`, outline) and the primary (`Confirmar orden`) have **equal widths** (a grid of equal columns: `display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr)`; not `flex: 1 1 0`, which keeps each control's own padding and leaves mixed buttons unequal) and **centered labels**. The body scrolls under it. It replaces the footer and the header primary on small screens, and never holds more than one primary.

### Mobile cards

On mobile a list row becomes a card (artboard 05): 12px radius, 16px padding. Top: the primary text as the stretched link (the whole card is the target through a `::after` overlay) and the ⋮ at the top-right (-8px margin so the 44px target stays aligned). Under it the secondary line, then the status badge and `aviso` marker, then a separated footer row with `3 renglones · $12,946.00` on the left and the short date on the right. Same data, same actions and same states as the table; use `useClickableRow` or the stretched link, not both. In the order, a line card is two rows on a three-column grid: row 1 is the name (wraps to 2 lines, clamped, never cut to a few letters) with the ⋮ at the top-right; row 2 is `12 Bolsa × $780.50` (or `12 Bolsa × ⚠ Falta el costo`) on the left and the bold subtotal or `—` on the right. The warning tint stays; the tax basis is shown only in the open editor. Secondary fields collapse into a `<details>` row with a one-line summary (`Nota y ubicación · Bodega principal, andén 3`).

### Danger color

`--hf-danger` (light `#b42318`, dark `#ffb4ab`, with `--hf-danger-soft` and `--hf-danger-border` for status surfaces) is the one red. Uses: the destructive menu item, the danger status badge, a field in error, a limit reached, a destructive confirm. Never alone (always text and, for actions, an icon), never as a fill for a primary action, and never for "pending". Contrast over every surface it sits on is pinned at AA in both themes (`hf-danger-token.spec.ts`). It replaces the ad hoc reds (`text-red-*`, `--coco-red`) as screens migrate. Inside `.hf-ui`, Nuxt's `error` role is bound to it (`--ui-error: var(--hf-danger)`, like `--ui-primary` to `--hf-action`), so `text-error`, `color="error"`, `bg-error/..` and `border-error/..` already paint `--hf-danger` in both themes, and so does the toast error accent; there is no second red. Prefer the `--hf-*` token in new code, and keep Nuxt `color="error"` buttons for destructive confirms.

### List screens

Every back-office list (products, customers, sales, quotations, promotions, routes, users, roles, tenants, members, payment methods and details, employees, suppliers, purchase orders) has **one layout**: on desktop a table, through `AppDataTable` and the Table row rules, and on mobile (< 768px) cards, through `mobile-render="cards"` plus `#mobile-card` and the Mobile cards rules. The **card grid with a `ViewToggle`** (and each feature's `use*ViewMode`) is retired and its code is deleted. A grid of cards and a table showing the same records is a second layout to learn and maintain, and it gives no task its own job. Columns follow the work: the identifier or name first, then the status, then the fields that decide the next action, then the rest. That is 5–8 columns by default; extra fields go to the detail. Money and quantities are right-aligned and tabular. Whole-row click opens the record (`row-open`), and the ⋮ is last. The only card grid left is the **public catalog**, because its products are browsed by image, which is a different job.

### Empty, no-match and error states

Each reason a list can be empty has its own words and its own next step, so it never reads as broken or as lost data:

| State | When | Content |
| ----- | ---- | ------- |
| **Nada todavía** | No records exist yet. | Title naming the noun (`Aún no hay proveedores`), one line saying what will appear, and **one** action that creates one, shown only with permission. The table header stays visible. |
| **Sin resultados** | Search or filters match nothing. | `Ningún resultado para «collar»` and `Limpiar filtros`. The toolbar and the active filters stay in place. Never show the first-use message here. |
| **No cargó** | The request failed. | A fixed human title (default `No se pudo cargar la lista`; a list may say `No se pudieron cargar los productos`) plus `Reintentar`, in `--hf-danger` text on a `--hf-danger-soft` surface with `role="alert"`. **Never a server or HTTP message as the title** (no `Error interno del servidor`, no `Network Error`): a screen passes its own noun or nothing. `Reintentar` is always there; it is the retry now that the toolbar has no refresh. Never reuse the empty design for an error (`AppDataTable` `error`). |
| **Sin acceso** | The role cannot see it. | The 403 route (`ForbiddenView`): say that the role limits the view, and give one way back. |

Each state is a title, one line and at most one button. Use a small icon (24px, `--hf-muted`), never an illustration. Loading uses skeletons with the final shape (rows in a table, cards on mobile), never a blank screen; background refetch keeps the data and shows the table's progress bar.

**`EmptyState`** (`core/shared/components/EmptyState.vue`) is the one component for all four. Centered, 24px icon in `--hf-muted` (`--hf-danger` for errors), title 15px/600 `--hf-heading`, description 13px `--hf-muted`, at most one button. The error kind adds the `--hf-danger-soft` surface and `--hf-danger-border` with `role="alert"`; the others use `role="status"`.

| Prop / event | Meaning |
| ------------ | ------- |
| `kind` | `'empty'` (default, `i-lucide-inbox`) · `'no-match'` (`i-lucide-search-x`) · `'error'` (`i-lucide-triangle-alert`) · `'forbidden'` (`i-lucide-lock`) |
| `title` | Required. Names the noun (`Aún no hay proveedores`). |
| `description` | Optional, one line. |
| `icon` | Overrides the kind icon. |
| `actionLabel` | Renders the single button; omit for none. Typical: empty → `Crear proveedor` (only with permission), no-match → `Limpiar filtros`, error → `Reintentar`. |
| `actionIcon` | Button icon (error defaults to `i-lucide-rotate-cw`). |
| `actionVariant` | `'outline'` (default) or `'solid'`. Solid only when the button is the page's create action, otherwise it competes with the page's primary. |
| `actionTestId` | `data-testid` of the button (default `empty-state-action`). |
| `actionLoading` | The action is running (for example a retry): the button shows a spinner and is disabled, and the state stays in place instead of switching to a skeleton. |
| `@action` | The button was clicked. |

**In `AppDataTable`** the states come from props, in this order of precedence for an empty, settled, successful list: `filtered` → no-match; else `emptyState` → empty; else the plain `empty` string, unchanged. A consumer `#empty` slot (or `#cards`) always wins over the shared state.

| Prop / event | Meaning |
| ------------ | ------- |
| `error`, `errorMessage` | Error state: `EmptyState kind="error"` with `Reintentar` (always); ids `table-error-state` / `cards-error-state` and `table-error-retry` / `cards-error-retry`. Emits `refresh`. `errorMessage` is the **title override** (default `No se pudo cargar la lista`): pass a human sentence such as `No se pudieron cargar los productos`, never `error.message` or the server's text. |
| `showRefresh` | Toolbar refresh button. Default `false`; the error state's `Reintentar` does not depend on it. Keep the prop for a consumer that really wants the button. |
| `emptyState` | `{ title, description?, actionLabel?, actionIcon? }`. The "nada todavía" state. Emits `empty-action` from its button. |
| `filtered` | `true` when search or filters produced the empty list. Shows no-match with `Limpiar filtros`, which emits `clear-filters`. |
| `noMatchTitle` | Title of no-match when there is **no search term** (filters only; default `Ningún resultado`, a feature can say `Ninguna venta con estos filtros`). With a search term in `globalFilter` the table itself reads `Ningún resultado para «collar»`, so a screen does not build that sentence. |

In cards mode the same state renders under `data-testid="mobile-empty-state"`.

**Skeleton rule.** While `loading` and there are no rows yet, the table renders `table-skeleton` (`aria-busy="true"`) with **the table's own geometry**: the **real header row** (string headers and `createSimpleHeader`/`SortableHeader` renderers are resolved, anything else is a bar), `min(pageSize, 5)` rows of 64px with one `animate-pulse` bar per visible column, the same cell classes and the same `hf-col-primary` floor as the real table, and **no border of its own** (the surface around it is the only border). The surface therefore does not change height or jump when the rows arrive; never the bare table. Cards mode renders three `mobile-card-skeleton` cards (`aria-busy`) shaped like Mobile cards: 12px radius, 16px padding, `--hf-surface-muted`, `animate-pulse`, with a title bar (60% width), a secondary bar (40%), a badge pill and a footer row of two bars, never empty boxes. A background `fetching` with rows keeps the data and the table's progress bar, with no skeleton.

**Skeleton color.** Nuxt's `USkeleton` paints `bg-elevated`, which inside `.hf-ui` is `--hf-surface`, so it was invisible on a white card (the sale detail, cash and dashboard skeletons read as blank boxes). The core rebinds it once in `houndfe-ui.css`: `USkeleton` (`.animate-pulse.bg-elevated`) and the `hf-skeleton` class used by the table and card bars paint `color-mix(in srgb, var(--hf-ink) 16%, var(--hf-surface))`, readable on the surface in light and dark. **A feature never paints its own skeleton color**: use `USkeleton` or `hf-skeleton` and give it a size and shape. Pinned by `hf-skeleton.spec.ts` (contrast of the wash over the surface and over the muted card, both themes).

**How to test (S10).** Every list screen has a spec for the four states, written against the real view with its data source mocked: **empty** → `.hf-empty-state` with `data-kind="empty"` and the screen's own title (and, with permission, its create action); **loading** → `table-skeleton` (or `mobile-card-skeleton` in cards mode) and no rows; **data** → the rows, with no state chrome; **error** → `table-error-state` (`role="alert"`) with `Reintentar` that refetches. Add the no-match case when the screen has search or filters (`data-kind="no-match"`, `Limpiar filtros` clears them). The reference is `AppDataTable.states.spec.ts`; the component contract is `EmptyState.spec.ts`. A browser check of the same four states at 1440 and 390, in light and dark, is the other half of S10.

### Forms and overlays

Pick the container by the size of the job: a **confirm modal** for a decision (`ConfirmModal`: title as a question, one line of consequence, the action named as a verb, a destructive confirm in `--hf-danger`); a **slideover** (`max-w-md`) for creating or editing a simple record, up to about 10 fields; the **wide record workspace** (`max-w-3xl`) for a record with lines or sections; a **page** for a long or multi-step editor (product detail, quotation, sale). Fields are labeled above the input, one column on mobile, and two columns only for short related pairs (price and currency). A required field is marked once in its label; errors appear under the field in `--hf-danger` and on submit, then live. The footer holds one primary (`Guardar`, `Crear proveedor`); `Cancelar` is unnecessary when X and Escape close the overlay.

### Selección sin checkboxes

Owner rule («no quiero que haya "checkboxes" típicos porque siento que no son accesibles para el usuario, son difíciles de clickear»): HoundFe uses **no classic checkbox**. A 16px box misses under a finger or a quick mouse, its label is often not part of the target, and a thin tick on grey is hard to read in long lists and in dark mode. Every choice is a large control whose text, description and mark are one target, with a state that reads without color. Reference board: `design/catalog-settings/04-regla-sin-checkboxes.html`; first screen built on it: Sistema › Catálogo online (`design/catalog-settings/01-ajustes-en-filas.html`).

**Shared components.** Build every pattern from `src/core/shared/components/selection/` (import from `@/core/shared/components/selection`; styles in `hf-selection.css`, colors only from `--hf-*`, specs in `selection/__tests__/`). A feature never repaints its own switch row, card, mark or chip.

| Situation | Pattern | Component |
|---|---|---|
| Turn one option on or off (applies now or on save) | **Switch row** | `HfSwitchRow` |
| Pick one of 2–5 options that need an explanation or a sample | **Radio card** | `HfRadioCards` |
| Pick several from a medium list (up to about 12) | **Selectable rows with mark** | `HfSelectableRows` |
| Filters or a few short multiple options | **Toggle chips** | `HfToggleChips` |
| Pick one of 2–4 short, self-explaining options | **Segmented control** | `HfSegmented` (`components/form/`) |
| Select rows in a table for a bulk action | **Row mark** | `HfRowMark` |
| Many options or search needed | `HfCombobox` (single or multiple) | `HfCombobox` (`components/form/`) |
| Confirm a consequence («acepto», «sí, borrar») | An explicit button or `ConfirmModal`, never a box | `UButton` / `ConfirmModal` |

- **Switch row** (`USwitch`, `role="switch"` + `aria-checked`): the whole row is the target (min 48px; label 14px/500, description 13px `--hf-muted`, switch on the right); a state word (`Activado` / `Desactivado`) when the row does not make it obvious. Disabled rows say why (`Lista interna; no se puede publicar`). Off track per the Inputs rule (`hf-switch-off.spec.ts`). `HfSwitchRow`: `v-model` boolean, `label`, `description`, `showState`, `disabled` + `disabledReason` (stays focusable with `aria-disabled`), `saving` («Guardando…», `aria-busy`), `error` with `Reintentar` (`@retry`). Profile's `PreferenceSwitchRow` is a thin wrapper over it.
- **Radio card** (`role="radiogroup"` / `role="radio"`, roving tabindex, arrows Home End): the whole card is the target; title 14px/600, description 13px, optional preview line; selected = `--hf-active-soft` background, `--hf-active` 1px border, a filled round check mark and the title in `--hf-active`, never color alone. A card that needs input (`Cantidad a mostrar`) reveals it inside the selected card. `HfRadioCards`: `items {value, label, description?, preview?, disabled?}`, `v-model`, `label`/`labelledby`, `selectedLabel` (`Seleccionado`); slots `#preview` and `#selected` (shown only inside the chosen card). Reference: `CatalogStockPresentationField.vue`.
- **Selectable rows with mark** (`role="listbox" aria-multiselectable="true"` with `role="option" aria-selected`, or buttons with `aria-pressed`): 48px rows, label left, a round check mark right (empty ring at rest), Space toggles, a live count (`2 de 5 públicas`). An empty required selection shows its error under the list. `HfSelectableRows`: `items`, `v-model` string[], `countLabel(n, total)` (default `n de total seleccionadas`, `false` hides), `error` or `#error` (linked with `aria-describedby`), `groupLabel` for a header that toggles every enabled row with a mixed state (role permissions).
- **Toggle chips** (`aria-pressed`): 36px pills (44px on mobile) with a check icon when pressed, `--hf-active-soft` / `--hf-active`; `Limpiar (n)` when any is on. `HfToggleChips`: `items`, `v-model` string[], `label`, `clearable` (emits `clear`).
  - **Many chip groups (public catalog facets):** never stack one group per row; eight stacked definitions pushed the products below the fold at 390 and 1440. On a phone every group shares ONE row that scrolls sideways (quiet 13px/600 label inline before its chips, hidden scrollbar, `contain: inline-size` so the page never widens), and `Limpiar filtros (n)` is a separate item placed before that scrolling row (never sticky or overlaid, so it never covers a group label or chip) so the way out stays visible; only the groups scroll. From 601px the groups flow side by side (label above its chips) and wrap, with `Limpiar filtros (n)` inline at the end at the chips' 36px height. Reference: `CatalogFacetFilters.vue`, `catalog.css`; spec `catalog-visual.spec.ts`.
- **Segmented control** (`HfSegmented`, `hf-form.css` `.hf-segmented`; full rule in `design/system.md` «Segmented control (consolidated rule for `HfSegmented`)» and «Segmented geometry»): the height follows the form's control height: 44px segments below md; from md `calc(var(--hf-form-control) - 6px)`, so 34px segments in a 40px form and 38px segments (44px track) in procurement, which sets `--hf-form-control` to 44px. Track `--hf-surface-muted`, 2px padding, 8px radius; selected segment `--hf-surface` with `--hf-border` and `--hf-heading` 600, no icon; arrows move and choose. The «Densidad» control in the «Columnas» panel is a separate control (`DataTableDensityControl`, `.hf-density`): 44px, selected option `--hf-active-soft` with `--hf-active` 600, no icon.
- **Row mark in tables** (`DataTable/SelectColumn.vue` wraps `HfRowMark`; pass `label` (string or `(row) => string`) and `headerLabel` so each mark is named): a round 24px mark inside a 44px hit area replaces the table checkbox, header included (empty → all → some, `aria-pressed="mixed"`); Space on the focused row selects, Enter opens, Shift+click selects a range; the bulk bar appears as today. `HfRowMark`: `checked` (`true` / `false` / `'mixed'`), `label` (`Seleccionar a Laura Méndez`), `@update:checked` and `@toggle(value, event)` for `shiftKey`; its click does not bubble to the row.
  - **On phone cards** (`AppDataTable` `mobile-render="cards"` / `display-mode="cards"` with `enable-row-selection`): the table adds the marks itself, so every list with bulk actions stays selectable on a phone. Each card gets a leading mark in its own 44px column, outside the card, so tapping it never opens the card; a «Seleccionar todos» mark (empty → all → some = mixed, over the cards on the page) sits above the list; the bulk bar appears as on desktop. Name the marks with `row-mark-label` (`(row) => 'Seleccionar a Laura Méndez'`; default `Seleccionar fila N`) and `select-all-label` (default `Seleccionar todos`). Reference: `EmployeesListView.vue`; spec `AppDataTable.mobileSelection.spec.ts`.
- **Accessibility checklist**: target ≥ 44px (the row, card, chip or the mark's area, never the painted icon alone); the label is part of the target; correct role and `aria-*`; full keyboard (Tab to the group, arrows inside radio groups, Space/Enter); focus ring 2px `--hf-focus` offset 2px, distinct from the selected look (rows flush inside a clipped list or card draw it inward, `-2px`); selected never by color only (mark, border, weight or text); 3:1 for the boundary of every non-text control; errors linked with `aria-describedby`.
- **Migration**: the existing checkbox uses (the multiple `HfCombobox` options, the table selection column, `EditorialAttributeCell` lists and about twenty feature screens) move to these patterns screen by screen; new work never adds a checkbox.

### Formularios modernos

The chosen direction for long forms is `design/content-editor-v3/02-section-cards.html` (principles in its `BRIEF.md`). It is built from the shared components in `src/core/shared/components/form/` (styles in `hf-form.css`, colors only from `--hf-*`):
- **No state chip column.** The value carries its own state: a value means it has data, a muted placeholder means it is empty, and `No lo sé` / `No aplica` show in muted italic inside the same control. `Requerido para publicar` is an amber dot by the label, never red.
- **Soft rest borders.** The global Inputs rule (section 3) started here: a control rests on `--hf-border`, shows `--hf-field-border` on hover and the 2px `--hf-focus` ring on focus, and `--hf-danger` is reserved for an invalid control. Controls are 40px from md and 44px below, with a 6px radius.
- **Grouping by meaning.** Fields live in section cards named for what they answer (`Para quién`, `Qué es`, `Fórmula`, `Contenido y empaque`, `Uso`), never in alphabetical order. A sticky index says what is left in each section.
- **Special answers inside the control.** Unknown and not applicable are offered in a footer pinned under the choice list, or as ghost actions on text fields. They never sit in a separate ⋮ or replace the field with `—`.
- **Text diet in the field.** A field at rest shows its label, its markers and its control, nothing more. The help appears on focus or from a small info button. Field actions (evidence, `Quitar dato`, the ghosts) appear on hover or focus with a fine pointer. Errors and `Requerido para publicar` always show.
- **Short text is one line.** A short text value (`Origen de la proteína: Animal`) is a single-line input in one column. Only paragraph texts take a textarea across both columns. The owner decides this from the contract: by maxLength or text kind when the vocabulary carries them, and otherwise by definition code, never by label. Contenido keeps that list in `utils/editorial-long-text.ts` (ingredients, composition, usage instructions, clinical analysis).
- **One calm save bar** at the bottom: the state on the left, `Descartar` and one primary `Guardar` on the right.

### Combobox

`HfCombobox` (Nuxt UI `USelectMenu` underneath) is the single choice control of forms, single or multiple. Use it for any list of options. For two to six short options that should all show at once, use `HfSegmented`.
- **Anatomy:** a trigger (value, chips or placeholder, plus a chevron that is always shown and laid out in the flow, never over the text), then a popover (8px radius, soft shadow) with a search input on top once there are more than 7 options (`searchThreshold`), the options, and an optional footer of `specialAnswers`.
- **Footer:** the `specialAnswers` are pinned under the options, below a 1px `--hf-border` hairline. They are always in view, because the options group scrolls and the footer does not (`hf-combobox__content--footer`). They keep their icons in muted italic and the same 36px rows and highlight. They are still options of the same list, so the arrow keys run from the last option into the footer.
- **API:** `items {label, value, disabled?}[]`, `modelValue` (string or string[]), `multiple`, `label` (aria), `placeholder` (`Elige una opción`), `invalid`, `disabled`, `id`, `describedby`, `specialAnswers {value, label, icon}[]`, `special` with `update:special`, `actions {value, label, icon}[]` with `action`, `searchThreshold` (7), and `embedded` for a compound control.
- **Footer actions:** a command that belongs to the list (`Crear categoría`, `Crear marca`) goes in `actions`: it sits in the same pinned footer, after any special answers, in `--hf-action`, and stays reachable when a search matches nothing. Picking it emits `action` and changes neither the value nor the special answer; the owner opens its own dialog. A way to clear an optional choice is a regular first option (`Sin categoría`).
- **Tokens:** trigger `--hf-field` with a `--hf-border` rest, `--hf-field-border` hover, `--hf-focus` ring and `--hf-danger` when invalid; options in `--hf-ink`, highlight `--hf-active-soft`, check `--hf-active`; chips `--hf-surface-muted`; the special label in `--hf-muted` italic.
- **States:**
  - Options are 36px with the label centered and no gap under it. Hover and keyboard highlight use `--hf-active-soft`. The chosen option carries a trailing check.
  - Multiple: every regular option ends in a round mark (empty `--hf-muted` ring at rest, filled `--hf-active` with a check when chosen; `aria-selected` stays on the option), never a box, and the trigger shows at most 2 chips, then `+N` (read as `y N más`).
  - Search is accent-insensitive. When it filters out every option it shows `Sin resultados para «…»`, and the footer stays.
  - Picking a special answer emits `update:special` and leaves the value alone. Picking a regular option afterwards clears the special answer (`null`).
- **Mobile:** 44px trigger and 44px options.
- **A11y:** the trigger is named by `label` and carries `aria-invalid` and `aria-describedby`. Arrows, Enter, Esc and type-ahead come from Reka. The content is themed `hf-theme hf-ui`, so dark mode reaches the portal.

### Unit field

`HfUnitField` is one control for a number and its unit: `[ 10 | kg ▾ ]`, or with `range`, `[ 10 – 40 | kg ▾ ]`.
- **Anatomy:** one field border, then the number input (`inputmode="decimal"`, tabular figures), an inner 1px `--hf-border` divider, and an embedded `HfCombobox` holding the units.
- **API:** `modelValue {value?, min?, max?, unit?}`, `units`, `range`, `label`, `id` (on the first input), `invalid`, `disabled`, `describedby`, `placeholder`, plus `specialAnswers` and `special` on the unit list.
- **Tokens and states:** the combobox field tokens apply. The whole control takes the focus ring (`:focus-within`). The unit area is at least 96px wide, enough for the `Unidad` placeholder, 8px and the chevron; the numbers take the rest. The unit trigger hovers on `--hf-surface-muted` and shows keyboard focus on `--hf-active-soft`. A decimal comma is accepted. A half-typed number stays as typed, and an empty or non-number entry emits `undefined`. With a special answer, its muted italic label replaces the number.
- **Mobile:** 44px high.
- **A11y:** a `role="group"` named by `label`. The range inputs are named `…, mínimo` and `…, máximo`, and the unit trigger `…, unidad`.

### Segmented control

`HfSegmented` is a short single choice shown whole, for example `¿Cómo se mide el contenido?`.
- **Anatomy:** a `--hf-surface-muted` track (1px `--hf-border`, 8px radius, 2px inset) of equal-width segments. The chosen segment is raised on `--hf-surface` (border, soft shadow, 600 `--hf-heading`); the others are 500 `--hf-muted`.
- **API:** `items`, `modelValue`, `label` or `labelledby`, `disabled`, and `columns` (default: one row with every item).
- **Mobile:** segments are 44px high and use `columns` to wrap (for example 3 per row at 390).
- **A11y:** a `radiogroup` of `radio` buttons with roving focus. The chosen segment, or the first, is the one tab stop. The arrows move and select, wrapping at the ends; Home and End jump to the ends; disabled segments are skipped.

### Section nav

`HfSectionNav` is the sticky index of a form with section cards: `sections {id, label, missing}[]`.
- **Anatomy:** one link per section with its name, then a `--hf-success` check (`Completo` for screen readers) or `falta N` (12px/600 `--hf-warning`). The current entry is `--hf-active-soft` with `--hf-active` text.
- **Behavior:**
  - A click scrolls to `#id`, smoothly, or instantly under reduced motion. It marks the entry current and emits `navigate`, so the owner can focus the card heading.
  - Scroll-spy runs on an IntersectionObserver (`root` for an inner scroller): the first section in the upper band is current.
- **Mobile:** from md it is a 200px column of 36px rows, sticky at 24px. Below md (or with `chips`) it is a row of 44px chips stuck to the top, so the index stays reachable. The artboard wraps the chips; the shared component scrolls them so they cost one row.
- **Sticky chip row:**
  - The chips scroll inside the row (`overflow-x: auto`, scroll-snap, hidden scrollbar). `contain: inline-size` plus `min-width: 0` up the grid and flex chain mean the row never widens the page.
  - Stuck, the row paints `--hf-page` with 8px vertical padding, full bleed to the scroller gutters (the owner sets `--hf-section-nav-bleed`, for example 16px and 24px from sm). It draws a bottom hairline once stuck (`data-stuck`, from an observer; the row sits at `top: -1px`).
  - Section cards carry `scroll-margin-top`: 80px under a chip row, 24px beside the column, so a jump lands the title below the sticky row.
- **A11y:** a named `nav` (`label`), an ordered list, and `aria-current="true"` on the current entry.

### Section card and field grid

`HfSectionCard` is one meaningful group: a `section` labelled by its heading (16px/600 `--hf-heading`, `tabindex="-1"` as the focus target after a jump), an optional `meta` slot on the right (12px muted, for example `Revisada el 4 nov 2026`) and the body. It has 24px padding (16px below md), `--hf-surface`, a `--hf-border` border and a 12px radius, and the cards stack 16px apart. Use `headingLevel` to match the page outline.

`HfFieldGrid` lays out its fields in 2 equal columns from md (20px row gap, 16px column gap) and 1 column below. A child with `span="full"` (long text, a segmented question) spans both columns.

### Form field

`HfFormField` is the frame of one field.
- **Anatomy:**
  - The row above the control holds the label (13px/500 `--hf-ink`, a `<label for>` with `for`, or an id'd span with `labelId` for a combobox), the markers, and an optional right-aligned hint (`40 de 80`, 12px muted, tabular).
  - Below the control is one message line, 12px: the help in `--hf-muted`, replaced by the error in `--hf-danger`. Its id is `${for ?? labelId}-message`. Pass it as the control's `describedby` whenever there is help or an error.
- **Help disclosure:** the help is not a permanent paragraph. It stays in the DOM, visually hidden (clipped, never `display: none`) and still referenced by `describedby`. It shows while the field has focus (`:focus-within`, not counting the info button's own focus) or after the info button opens it. The info button is a ghost `info` icon next to the label, 28px with a 44px hit area, named `Ayuda de Etiqueta`, with `aria-expanded` and `aria-controls`. It exists only while there is help and no error. An error is never hidden.
- **Markers:**
  - `required`: a 6px `--hf-warning` dot, with `Requerido para publicar` for screen readers. `requiredLabel` changes those words where the field is needed to save rather than to publish (`Obligatorio`, the product name). Never a red `*`.
  - `internal`: a lock and `Interno` (12px muted).
- **Special answers:** text-like fields take `specialAnswers`. They show ghost buttons on the right (24px, with a 44px hit area) that emit `special`. The hint takes the right side when both are present. Choice fields offer the same answers inside `HfCombobox`.
- **Action reveal:** with a fine pointer (`(hover: hover) and (pointer: fine)`), the ghosts and the `actions` slot (evidence, `Quitar dato`) rest at opacity 0 and show on field hover or `:focus-within`. Only opacity changes, so they stay in the tab order and appear when reached by keyboard. On touch they are always visible. An action marked `data-active="true"` stays visible as an indicator, for example the paperclip of a field that has evidence, in `--hf-active`.
- **A11y:** each ghost is named `Etiqueta: marcar como No aplica`.

### Save bar

`HfSaveBar` is the sticky bottom bar of an editable form (props `dirtyCount`, `saving`, `savedAt`, `error`, `saveLabel`; events `save` and `discard`). `saveLabel` names the primary when the form says what it does: a create form reads `Crear producto` (`Crear servicio`), with the same rules (disabled while there is nothing to save).
- **Anatomy:** `--hf-surface`, border-top, `bottom: 0`. The state is on the left (`aria-live="polite"`) and the actions on the right.
- **States:**
  - Clean: a check and `Guardado hace N min`, muted (`justo ahora`, `hace N h`, `el 4 nov`; it refreshes every 30s).
  - Dirty: an amber dot and `N cambios sin guardar` (`1 cambio sin guardar`), in `--hf-ink` 500.
  - Saving: `Guardando…`, with both actions blocked.
  - Error: the message in `--hf-danger` with an alert icon; `Guardar` stays available to retry.
- **Actions:** `Descartar` (ghost) appears only with changes. `Guardar` is the single primary (`hf-primary-control`), disabled with the shared disabled primary while there is nothing to save.
- **Mobile:** the state on one row, then the actions in equal-width columns with centered labels and 44px height (Sticky mobile action bar). `Descartar` gets a `--hf-border` outline there. Reserve space under the content so the last field is never hidden.

### Publicar en Contenido

The backend owns publishability (handoff 05, D2): the FE shows what `GET …/editorial/draft/readiness` returns and sends publish V2; it never recomputes the rules.
- **When:** readiness is read after every coherent read of the editor (load, after a save, a publish, a discard), so it always describes the **saved** draft. A readiness whose cycle, draft revision or vocabulary is not the installed one is ignored.
- **Bar:** with unsaved changes `HfSaveBar` keeps `Guardar` as the primary. Once everything is saved, a publisher sees the same bar anatomy (`EditorialPublishBar`) with `Publicar` as the single primary, enabled only with `ready: true` (`Listo para publicar`). Not ready, it is disabled and `aria-describedby` points at the checklist; no tooltip. An ambiguous failure turns it into `Reintentar publicación` (the same Idempotency-Key). Without `publish:ProductEditorialDraft`, or after a 403, there is no `Publicar`.
- **Checklist:** an Issue checklist above the cards (`Pendientes para publicar`) lists every item with the backend's `message`: product, presentation and care items first, then the data, each with `Ir a {dato}` (it switches to the item's presentation and focuses the field). With unsaved edits it says `Según lo último que guardaste`.
- **One source for all (S19):** when known data have no source, the `EVIDENCE_REQUIRED` family of the checklist and the Presentación ⋯ menu offer `Usar una fuente para todos`. It opens a right `USlideover` (`max-w-md`, `EditorialBulkEvidencePanel`): `Fuente` (the card's sources plus `Otro`, 1–1000 characters, no control characters) and `Revisada el`, prefilled from a presentation's source (with several, `Tomar la fuente de` as `HfSegmented`; the contract has no presentation-level source, so this is only a prefill), then `Se aplicará a N datos que todavía no tienen fuente.` with `Ver datos` listing them by name. `Usar esta fuente` asks through `useConfirm` («¿Todos estos datos salen de {fuente}?», confirm `Sí, usar esta fuente`) and then runs ONE normal save. Only known values without evidence change; unknown, `No aplica`, existing (even invalid) evidence, facts and the care review stay. A 400 leaves the editor as it was and says so in the panel; a 409 goes to the usual reconciliation.
- **One count:** `falta N` in the section index and the header's `Faltan N` are the live local count while there are unsaved edits, and the readiness count once everything is saved (`bySection` per section; the header counts every item, those above the cards included). A section code the page does not show counts in `Otros datos`.
- **Header state:** a `StatusBadge` beside the title: `Borrador` (nothing published), `Publicado` (no draft, or a draft equal to it; `Publicado · 4 nov` when this session published it, since the read carries no date) or `Cambios sin publicar`. Readiness `NO_DRAFT` after a publish means published, never a pending item.
- **Cuidado:** before publishing, `useConfirm` asks «Confirmo que revisé la información de cuidado.» (confirm `Publicar`); only then is `Editorial-Care-Confirmation: review-v1` sent. Never for another family.
- **Refusals:** 400 with items shows the same checklist; 400 without items is the missing care confirmation (or a request error); 409 `CONFLICT` reloads and says so; 409 `VOCABULARY_CHANGED` reloads the vocabulary and retries once with a new key. Success says `Publicado.` (toast) and reads the state and readiness again.
- **Header actions** (`Despublicar`, `Descartar borrador`, `Historial`) sit in one right-aligned group (`.editorial-actions`, `margin-inline-start: auto`) that wraps as a unit: on a narrow header the whole group moves under the title and badges instead of stranding one action on its own line.
- **Despublicar (handoff 07 §6):** a ghost header action (`i-lucide-eye-off`) for a publisher while something is published. `useConfirm` asks «¿Despublicar este producto?» (danger, confirm `Despublicar`): the product leaves the online catalog if the store shows only products with a published ficha, and the content stays as a draft. Without a draft it first runs `initialize` (Published becomes the draft), so nothing is lost; without a draft and without the edit grant the action is hidden. Problems show in an alert under the header; an ambiguous failure turns the action into `Reintentar despublicar` (the same Idempotency-Key, no second confirm); 409 `CONFLICT` and `VOCABULARY_CHANGED` reload and retry once with a new key; a 403 hides it. Success says `Despublicado.` and the header reads `Borrador`.

### Product Identidad

The product page's Identidad task follows Formularios modernos (`ProductDetailView`).
- **Sections:** three section cards, no index (fewer than 4): `Qué es` (Tipo as `HfSegmented` across both columns, Nombre across both, Unidad, Categoría, Marca, the location, Descripción with its `N de 2000` counter across both), `Códigos` (Código de barras, SKU, Clave SAT across both) and `Dónde se vende` (the three channel switches). Images and prices stay in Presentaciones.
- **Tipo:** `HfSegmented` (`Producto` / `Servicio`); the old card descriptions became one help line behind ⓘ (`Un servicio no lleva inventario.`), since the form itself shows what changes.
- **Choices:** Unidad, Categoría and Marca are `HfCombobox`; Categoría and Marca end in a `Crear …` footer action and start with `Sin …`. Clave SAT keeps `SatKeySelect` (an async server search, already on the soft field style).
- **Validation:** each field keeps its `UFormField name` (the `UForm` schema, its live validation and the task reveal on error), rendered with `:error="false"` so the error shows once, under the field, through `HfFormField`.
- **Switches:** a calm list in one card: label (14px/500) and a one-line description (13px muted) on the left, the switch on the right, `--hf-border` hairlines between rows.
- **Save:** Identidad saves from its own `HfSaveBar` at the bottom of the scroll (state, `Descartar` with a confirm, `Guardar`, or `Crear producto` in create mode). It counts changed fields of the whole product form against a snapshot taken after the load, plus the pending variants, lots and priced lists when creating, since the bar saves that same form. The header `Guardar cambios` and its mobile bar stay for Presentaciones and Inventario and hide on Identidad and Contenido, so every task has one primary. `useLeaveGuard` covers the unsaved product form.

### Confirmación y salir sin guardar

Never use the browser's `window.confirm`: it is unthemed and blocks the page. A guard spec (`nativeConfirm.guard.spec.ts`) fails on any native confirm in `src`.
- **One dialog for the app:** `ConfirmDialogHost` is mounted once in `App.vue` and renders `ConfirmModal` themed (`hf-theme hf-ui`), with the focus trap and Escape of the modal. Escape, X and the cancel button all answer «no».
- **Asking from code:** `const { confirm } = useConfirm()`, then `await confirm({ title, description, confirmLabel, cancelLabel, tone })` gives `true` or `false`. `tone: 'danger'` paints the confirm in `--hf-danger` (losing work, replacing, deleting). Asking again while a question is open answers the first one `false`. A screen that already owns its dialog markup (delete, confirm an order) keeps `ConfirmModal` inline; `useConfirm` is for a question asked in the middle of a flow.
- **Leaving with unsaved changes:** `useLeaveGuard(isDirty, { description? })` asks before a route change while dirty and holds the tab close with the browser's own prompt (the only one a page may show there); it removes the listener on unmount. In-page exits, such as closing an editor slideover, use `confirmLeave(copy)` with the same copy.
- **Copy:** title «¿Salir sin guardar?», description «Tienes cambios sin guardar. Si sales ahora, se pierden.», confirm «Salir sin guardar» (danger), cancel «Seguir editando». A feature may name what is unsaved in the description only («Tienes cambios sin guardar en el contenido.», «…en el borrador de la orden.»). Replacing local work with the server version asks «¿Reemplazar tus cambios?» with the confirm «Reemplazar».

### Select and menu items (adapter)

Every Nuxt `USelect`, `USelectMenu` and `UDropdownMenu` item inside `.hf-ui` centers its label (`align-items: center`). Nuxt lays items out as `flex items-start`, so the 44px minimum used to leave a gap under the text. The highlight (hover and keyboard) is `--hf-active-soft`: Nuxt paints `before:bg-elevated/50`, and `--ui-bg-elevated` is the surface, which made the highlight invisible. The rule is wrapped in `:where()`, so the danger row action and feature menus keep their own wash (`houndfe-ui.css`, `hf-ui-menu-items.spec.ts`).

### Record avatars and identity

A list row identifies a record by its **name** (and image, for products), never by an id or code shown as the main text (see the never-show-ids rule). Initials avatars (`EntityAvatar`) are for people only (users, employees, customers): 32px in rows, neutral `--hf-surface-muted` with `--hf-heading` initials, and no per-person rainbow colors.

### Legacy to pattern map

When a screen migrates, replace the legacy pieces as follows, then delete what is left unused. The shared legacy components named below (`StatusDotBadge`, `DotBadge`, `AppBadge`, `ViewToggle`, `useViewMode`) no longer exist, so a new screen cannot reintroduce them:

| Legacy | Pattern |
| ------ | ------- |
| `StatusDotBadge`, `DotBadge`, `AppBadge` status pills | `StatusBadge` with a mapped tone (Status badge) |
| Card grid + `ViewToggle` + `use*ViewMode` | Table on desktop and cards on mobile (List screens) |
| Inline row buttons, older dropdown row menus | `RowActionsMenu` (Row actions menu) |
| `text-error`, `color="error"`, `border-error`, `text-red-*`, `--ui-error` | `--hf-danger` (Danger color); Nuxt `color="error"` buttons only for destructive confirms |
| `coco-gold`, `coco-neutral-*`, `coco-*` shade classes; `--brand-*`, `--light-*` (deleted, no longer defined) | `--hf-action`, `--hf-surface*`, `--hf-border`, `--hf-heading`, `--hf-text`, `--hf-muted` |
| `font-bold` on names, titles and money | `font-semibold` (600); 700 is not used for names or titles (Typography) |
| Hard-coded hex or Tailwind palette colors (`bg-green-100`, `text-amber-600`) | Status tones or the `--hf-*` roles |
| Long dates, raw ISO strings | `formatShortDateTime` in lists, full date in the detail |
| Raw money strings, `toFixed` | `formatDecimalMoney` (or the feature's cents formatter when the wire is in cents) |
| Help paragraphs and per-card descriptions | Text diet |

### UX principles (research)

These principles are collected from public guidance and checked against our screens. They inform the patterns above; the patterns win when they are more specific.

- **A table answers a scanning question.** The row is the unit people act on. Order columns by job, identifier first; keep money right-aligned with the same decimals all the way down; status is a word plus color, never color alone (WCAG 1.4.1). Sources: mikeui.co *Data table UX design for B2B* (2026); NN/g data-table research.
- **Density follows time-in-screen.** All-day operators choose their row height (Compacta 40, Normal 48, Cómoda 64 two-line rows by default, 40px headings); targets stay at least 24×24px (WCAG 2.2), and our controls stay at 44px. Source: Carbon row heights; uixdraft *Admin panel UI design* (2026).
- **Active filters stay visible** with a result count and one way to clear them; a filter hidden in a closed panel makes users believe data is missing. Sources: mikeui.co; Thales Quantum *Data table filtering*.
- **Every empty reason gets its own design** (nothing yet, no match, did not load, no access); an error never reuses the empty design. Sources: mikeui.co *Empty state UX*; Cloudscape *Empty states*.
- **One clear priority per view.** On dashboards one number leads (size and position) and secondary metrics are smaller and muted; elsewhere there is one primary action. Source: uixdraft (2026).
- **Navigation by frequency.** Keep 5–7 top-level groups and at most two levels; collapsed icons need tooltips. Source: uixdraft (2026).
- **Container by job size.** A modal is for a decision, a side panel for a record and its history, a page for a long editor; an in-progress edit survives sort, filter and refresh. Sources: mikeui.co; uixdraft.
- **Modern feel comes from restraint:** neutral surfaces, one accent, consistent 8px spacing steps, soft borders over shadows, a single typeface (Geist) with a tight weight scale, tabular figures, and motion only for state changes (150–200ms). These are common traits of current SaaS back offices (Linear, Vercel, Stripe dashboards; Dribbble POS and inventory dashboards reviewed 2026-11).

## 5. Using v0 without replacing application behavior

v0 is a design collaborator for the shared table reference and specialized screens. Its output is a visual proposal, not authoritative application code.

### Brief requirements

Provide the global rules, representative composition, realistic anonymized content, light/dark and narrow-screen requirements, and the existing interaction inventory. Never provide credentials, live customer data, or other sensitive records.

A brief must explicitly require:

> Preserve all existing behavior. Redesign presentation only. Do not add, remove, or reinterpret actions, permissions, validation, calculations, filters, navigation, or data states. Use the shared semantic palette and component rules. Mark any unsupported interaction as a proposal rather than implementing it.

The reference must show normal, loading, empty, error, selected, disabled, and overflow states **where applicable**. Use representative variants rather than pretending one static screenshot covers every table use case.

### Adoption boundary

1. Compare the v0 proposal with the recorded interaction inventory.
2. Have the user accept the visual direction; visual smoke remains user-owned.
3. Translate the accepted presentation into the existing Vue components and shared tokens.
4. Reject generated replacement stores, mock business logic, new fetch layers, dependencies, or framework migrations.
5. Preserve routes, handlers, queries, permissions, validation, calculations, and persisted state; verify them through the existing public interfaces.

Accepted v0 references so far: Venta and Dashboard (section 6). Commit an accepted reference's exported source verbatim under `docs/redesign/` as one Markdown document, not loose `.tsx` files, so the React/Next sources never enter type-checking or lint.

## 6. Specialized screens: Venta and Dashboard

Both screens inherit the same colors, typography, controls, surfaces, and accessibility rules. They may have distinct composition because their tasks differ.

| Screen    | Design focus                                                             | Before any source change                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Venta     | Product discovery, cart readability, totals and payment-action hierarchy | Inventory existing search, product/variant/quantity interactions, pricing/discount/tax calculations, payment and session flows, permission gates, navigation and recovery behavior where present |
| Dashboard | Information hierarchy, scanability, chart and summary composition        | Inventory actual metrics, date/branch filters, loading/error states, role-dependent visibility, drill-down routes and existing refresh behavior                                                  |

Inventories describe actual functionality; they are not requests to introduce these features where absent. Do not change a metric definition, amount, payment step, or action availability to fit a mockup. Any proposed interaction change must be separated from presentation and explicitly approved.

### Venta: fidelity to the accepted composition

The [accepted v0 reference](https://v0.app/bdps-projects/chat/houndfe-pos-design-kJv5cfVx4pL) governs the sale-creation composition, not just its palette. Compare the complete workspace, catalog and cart separately. A token-based repaint is not a faithful adaptation when section ordering, surfaces, density or alignment still differ.

| Region | Composition contract |
| ------ | -------------------- |
| Workspace heading | Place the `Nueva venta` title on the page canvas, before the draft strip, with no uppercase eyebrow (Page header rule; the earlier `PUNTO DE VENTA` eyebrow is retired). Preserve the existing application navigation; do not replace it with the demo sidebar. |
| Workspace geometry | Keep the catalog and cart in one centered, bounded workspace. The reference bounds the workspace at 1900px and uses a 420px desktop cart above 1500px. Measure the visible cart surface, not a wrapper that includes extra padding. These are Venta-local reference dimensions, not global page limits. |
| Catalog controls | A separate 12px-radius surface contains `Catálogo de productos`, the real result count, the `Buscar producto` label, search field and category controls. Do not wrap the controls and the entire product grid inside one tall decorative card. |
| Product grid | Preserve the reference's spacious three-column desktop composition instead of adding more columns just because the viewport is wider. Its narrower desktop variant uses two columns; mobile stays within the accepted responsive workflow. Loading and loaded states share the same geometry. |
| Product cards | Use the existing 12px card radius, bordered surface, proportional media and a distinct information region. Preserve name, details, price, stock and the existing add/variant affordance. Do not shrink typography or omit actions to increase density. |
| Cart surface boundary | The desktop pane and mobile portal are layout hosts, not additional decorative cards. Let the cart own one 12px-radius surface and apply its local presentation through the same exact Venta opt-in on both hosts. Preserve omitted and unrelated opt-ins; do not use a truthy portal class as permission to activate the new composition. |
| Cart heading and pricing | Keep `Tu venta`, its real count and supporting context above a separate price-list band. Existing sale/order controls and menu actions must remain accessible, even when absent from the prototype. |
| Cart rows | Use image-led rows separated by dividers, not an extra rounded card around each item. Keep product identity, details, unit-price context, quantity and line total in the reference hierarchy. Preserve actual discount/promotion/error states and all quantity, removal and menu actions. |
| Cart summary | Preserve the sequence of eligible promotions, customer/address context, item/unit summary and clear action, subtotal/discount breakdown, dominant total and full-width `Cobrar` action. Existing availability guards and workflow sequencing remain authoritative. |
| Promotion scroll ownership | In the accepted Venta composition, eligible promotions follow the items inside the scrolling body and precede customer context. Keep customer, totals and payment controls in the fixed footer; a growing promotion list must not consume that footer. Apply this ordering only to the explicit Venta variant and preserve legacy placement and callbacks elsewhere. |
| Adapter cascade | Prove an owned declaration against the inherited adapters it competes with, in both stylesheet orders. Match actual production root/hooks and increase narrowly scoped specificity where needed; do not rely on import order, `!important`, or selectors that repaint a protected adapter. An isolated stylesheet assertion is insufficient when a legacy selector wins the combined cascade. |
| Shell-aware gutters | The dashboard shell body already pads routed pages (16px, 24px from `sm`). The prototype has no such host, so its 32px workspace gutter is the TOTAL: Venta adds only the remainder (0 below `lg`, 8px from `lg`). Never stack the reference gutter on top of the shell padding; doubled gutters squeeze the content and read as cramped. |
| One shared edge | Heading, draft strip, catalog controls and product grid start and end on the same edge; panes and the results grid add no inward inset. Declare the shared padding for all edge owners together, before their media blocks: a later equal-specificity base rule silently defeats a breakpoint and produces a stepped ("escalonada") layout. |
| Cart divider rhythm | Inside the cart, rules are either the full-bleed heading/price-list bands or inset to the 20px content edge — never alternating. Keep sale options (`···`) in the heading and the single `Vaciar` action in the summary; do not add a separate full-bleed toolbar row between customer and totals. |
| Row interaction paint | Divider rows have no horizontal padding, so a hover background hugs the content and looks broken. Do not paint row hover backgrounds in the Venta cart; interaction feedback belongs to the row's own controls. |
| Checkout paint | Nuxt `--ui-primary`/`--ui-warning` follow `--hf-action`/`--hf-warning` app-wide through `.hf-ui`, so alerts, badges and links never fall back to the legacy gold or the bright yellow that is unreadable on white; no marker remaps them. The total panel, method tiles (one horizontal line: muted icon · label · count, blue selection), payment entries and plain received/remaining rows are the shared marker-free payment sheet (`src/core/shared/components/payments/payment-sheet.css`, `hf-pay-*`), the same look in the counter checkout, the sale debt payment and «Cobrar todo» (`design/system.md`, Component rules, Payment sheet). The `.sales-pos-checkout` marker (`sales-pos-checkout.css`) only composes the counter checkout's layout (session pagination, due date and delivery groups, scrollable body, reachable footer); do not use it to paint payment pieces. |
| Catalog card actions | In Venta the card follows v0: media and name are buttons that open the product detail, and the visible full-width action (`Agregar`, or `Ver variantes` in the action color) is the only add path. The whole card is not a click target. Show identity (`MARCA · SKU`), a detail line only from a real description or the variant count (`N presentaciones`), the price or `Desde` lowest variant price, and stock only under the existing `useStock` gate (low stock in warning ink). Keep the media at the v0 1.42 ratio without a height ceiling. Other consumers (quotations) keep the whole-card select. |
| Product detail | The Venta detail uses a v0 hero (image, `MARCA · CATEGORÍA` eyebrow, name with the selected variant, description, dominant price and `Precio lista · <lista>`), a neutral fact sheet (SKU, Código de barras, Stock, Ubicación, Marca) and variants as 64px selectable choices. Opened from a catalog card, the first variant is preselected instead of an empty product price. Missing facts read `No registrado`, `Sin ubicación` or `Sin marca`; never invent them. Keep the existing footer actions. |
| Exact opt-in token | Detect the Venta opt-in only through `hasSalesEntryToken()` (`src/features/POS/sales/utils/salesEntryPortal.ts`), which matches the whole `sales-entry-portal` class token. Never test it with a substring `includes`: a class such as `not-sales-entry-portal` would receive the Venta paint. |
| Single component root | A presentation variant switched with `v-if`/`v-else` must keep one root element: place explanatory comments inside the element. A comment before the root turns the component into a fragment and silently drops inherited attributes and classes for every consumer. |
| Production detail lines | Map reference detail lines only to fields the production contract actually exposes. A cart item currently has `variantName`, not a product-description field: show the variant when available and omit unavailable description text. Do not invent a description or change the data contract to fill a demo's visual space. |

Reference geometry must be translated through the shared semantic foundation: 12px surfaces, 6px controls, readable operational/supporting text and 44px hit targets still apply. Do not copy the prototype's miniature labels, static quantities, invented stock, calculated demo totals, sample images or demo-only state selectors. Missing product imagery uses the existing production fallback; zero prices or empty promotions must not be replaced with demo data to make a screenshot match.

Scope every new presentation rule to Venta's explicit owned boundary. Reused catalog/cart components, omitted opt-ins, other modules and existing nested forms retain their defaults. Error/destructive roles must not inherit the generic action foreground. Both themes need the same hierarchy; do not introduce local palette literals or blanket overrides.

### Dashboard: fidelity to the accepted composition

The [accepted v0 reference](https://v0.app/bdps-projects/chat/ps6ftjVkTIL), exported verbatim to [`dashboard-v0-reference.md`](redesign/dashboard-v0-reference.md), governs the `/dashboard` composition and motion. Feature record: [`odd/tasks/dashboard-visual.md`](../odd/tasks/dashboard-visual.md).

| Region | Composition contract |
| ------ | -------------------- |
| Page frame | The header sits on the page canvas, never inside a card: the `Resumen de ventas` title and the period block on the right, with no eyebrow and no subtitle (Page header rule; the earlier gold-square `CONTROL DE VENTAS` eyebrow is retired). Content is a centered 1320px column of independent 12px panels with 24px gaps, closed by the page footer. No single card wraps the whole page. |
| Shell-aware gutters | Same rule as Venta: the shell body pads routed pages (`p-4 sm:p-6`) and paints the page plane. The reference's 52/40/76px gutter is the TOTAL, so the dashboard root is transparent and adds only the remainder (12/0/14px, 28/16/52px from `sm`). Painting a page background on the root draws a seam inside the shell padding. |
| Period controls | Four presets in a segmented control with a sliding indicator. The indicator moves by `translateX(index * 100%)`, which is only correct over equal-width tracks, so the presets sit in an equal-column grid. The custom range opens a popover holding two calendar fields (see **Date fields**); each field's calendar is a nested popover inside the range popover, and picking a day must not dismiss the outer one. |
| Metrics | A hero for `Ventas netas`, then five cards, then a separate refunds band (different accounting meaning, no sparkline). `Cantidad de ventas` is a count, never currency. The six sparklines read the already-fetched daily series, one backend field each, in backend order with the array index as X; a missing series renders no sparkline rather than a flat line. |
| Charts | Keep `@unovis/vue`. Its dark mode only detects its own selectors, and the app uses `html.dark`, so the `.dark` overrides are required. A Y accessor must get a new identity per metric or Unovis skips the re-render. Axis ticks are compact and rounded (`formatBranchSalesTimeseriesAxisTick`): a tick is whatever the library picks, so an unrounded label prints a cents tail. Exact values live in the tooltip and the `Ver datos en tabla` table. Build tooltip content with `textContent`, never HTML strings. |
| Motion | CSS plus `@vueuse/core` `useTransition` for number tweens; framer-motion and recharts are not dependencies. Entry is staggered once per mount; refresh dims content to 0.6 instead of blanking it. Every feature stylesheet carries a `prefers-reduced-motion` branch that removes tweens, draw-ins, staggers and slides. |
| Independent states | Summary, trend and each operational panel load, refresh and fail independently; one failure never hides a sibling. Skeletons render inside the final geometry, never synthetic numbers. |
| Panel grid | The column count follows the granted panels (`read:Sale` → two, `read:SaleRefund` → one). `repeat()` takes a literal integer: browsers drop a declaration whose track count is `min()`/`calc()`, silently keeping the wider layout. Narrow tiers select on the rendered `data-panel-count` attribute instead. |
| Stylesheet ownership | One stylesheet per block (`dashboard-visual`, `-metrics`, `-trend`, `-panels`.css) so separate work units stay disjoint and individually reviewable. |

**Evidence rule:** screenshots establish reported visual differences; the reference source establishes declared dimensions and section structure. Cropping, zoom and browser chrome can change apparent sizes, so do not infer exact CSS pixels from a screenshot alone. Public regression tests and source contracts establish bounded behavior, not rendered fidelity. The user owns real-browser flow and visual smoke checks, and a reported visual mismatch reopens acceptance even when tests pass.

**Evolving rules:** as a migrated interface exposes a recurring composition or boundary problem, add a concise rule here with its reference and applicability. Keep feature-specific dimensions in the specialized-screen section; promote a rule globally only when actual consumers justify it. Documentation is not evidence that the application already implements the rule.

## 7. Maintainability and migration

- Keep shared visual roles in the design foundation; keep feature data, queries, rules, and state in their existing owners.
- Keep Nuxt UI-specific mappings at an owned presentation boundary. Do not scatter alias overrides or palette literals across views.
- During bounded migration, an existing feature token vocabulary may remain as compatibility aliases to `--hf-*` roles inside an explicit feature opt-in. Keep legacy selectors and unmigrated consumers unchanged; do not replace a historical token layer globally. Give teleported content the same owned alias boundary, and preserve semantic error/warning/info roles rather than mapping every accent to the primary action color.
- Reuse the current DataTable components and slots when they fit. Extract a primitive only for demonstrated repeated presentation; do not create wrappers that only rename props.
- Do not copy Caja-prefixed classes into unrelated features. Promote genuinely shared styles deliberately, preserving existing consumers.
- Never turn presentation migration into an unrelated component cleanup, state rewrite, or library replacement.
- A change to a shared component can affect unmigrated consumers. Scope or gate the new presentation and verify the existing contract before broad adoption.

Recommended sequence:

1. Map existing table variants and choose representative screens.
2. Explore and accept a shared table reference with v0 against this document.
3. Implement that reference in a bounded pilot and check existing behavior.
4. Roll out by coherent module using the same pattern; record only justified exceptions.
5. Redesign Venta and Dashboard as separate bounded deliverables using v0 and explicit behavior inventories, in a user-selected order.

This sequence is a recommendation, not an implementation checklist. Venta and Dashboard have both since been redesigned from accepted v0 references; their composition contracts are in section 6.

## Acceptance checklist for each future migration

- [ ] Uses shared semantic roles in both themes, including teleported overlays.
- [ ] Uses the same typography, spacing, radii, control, and table hierarchy.
- [ ] Supports keyboard focus, accessible names, and readable status feedback.
- [ ] Checks contrast targets: 4.5:1 for normal text, 3:1 for large text and required non-text UI indicators. Token presence alone is not proof.
- [ ] Handles long text, narrow layouts, zoom, and applicable data states without losing actions or information.
- [ ] Preserves routes, events, API/query contracts, permissions, calculations, validation, persistence and selection semantics.
- [ ] Keeps existing functionality checks; adds focused regression coverage where presentation changes touch shared behavior.
- [ ] Obtains user visual acceptance; automated tests do not establish visual fidelity.
- [ ] Records any proposed behavior change separately rather than silently implementing it.

## Evidence and related documents

- [Caja pilot](houndfe-caja-pilot.md): existing opt-in foundation, adapter boundaries, font fallback and overlay limitations.
- [Nuxt UI Table reference](NuxtUI/Table.md): component documentation, not an inventory of application consumers.
- `AppDataTable.vue`: existing sorting, pagination, filters, pinning, visibility, selection models; add/refresh/clear events; table/card modes and feature slots.
- `DataTableToolbar.vue`: existing responsive filter handling and feature-owned active-filter counts.

Evidence is bounded to the shared interfaces and accepted Caja foundation. A system-wide consumer audit, v0 reference generation, source migration, browser verification, and behavior changes are not part of this document-only delivery.
