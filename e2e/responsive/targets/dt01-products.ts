import type { Locator, Page } from '@playwright/test'
import {
  stampEvidenceSurface,
  uniqueAnchor,
  type ResponsiveTargetAdapter,
} from './types'

export const DT01_OWNER = '#hound-dashboard-panel-main-panel'

/**
 * The products list picks its presentation from the width (ProductList → AppDataTable `display-mode="auto"`,
 * `mobile-render="rows"`, `mobileBreakpoint` md): the dense phone rows below 768px, the table from 768px.
 * The former table/cards view toggle (and its `products-view-mode` preference) no longer exists.
 */
export const DT01_ROWS_BELOW_PX = 768
export type DT01Presentation = 'table' | 'rows'
export const presentationFor = (width: number): DT01Presentation => (width < DT01_ROWS_BELOW_PX ? 'rows' : 'table')

/** Test ids of each presentation's list, first-load skeleton, error state and its retry action. */
export const DT01_SURFACE_IDS: Readonly<Record<DT01Presentation, { list: string; loading: string; error: string; retry: string }>> = {
  table: { list: 'table-view', loading: 'table-skeleton', error: 'table-error-state', retry: 'table-error-retry' },
  rows: { list: 'mobile-list-rows', loading: 'mobile-rows-loading', error: 'cards-error-state', retry: 'cards-error-retry' },
}

type ProductActions = { rowAction: Locator; pinnedActions: Locator; search: Locator; filter: Locator; pageSize: Locator }
type ProductStates = { error: Locator; errorRetry: Locator; loading: Locator; empty: Locator }

const ANCHOR_WAIT_MS = 10_000
const settle = async (locator: Locator): Promise<void> => {
  try { await locator.first().waitFor({ state: 'attached', timeout: ANCHOR_WAIT_MS }) } catch { /* the exact count below reports the miss */ }
}

export const DT01_PRODUCTS: ResponsiveTargetAdapter<ProductActions, ProductStates> = {
  surfaceId: 'DT-01', archetype: 'DT', route: '/pos/products', containerOwner: 'dashboard-panel',
  strategy: 'contained-table-scroll', fixtureId: 'products-stress',
  essentialFields: ['product identity/SKU', 'price/stock/status', 'product actions'],
  supportedStates: ['loading', 'fetching', 'success', 'empty', 'no-match', 'error', 'paginated'],
  preferenceKeys: ['table-preferences-pos-products'], risks: ['R1', 'R2', 'R3', 'R5', 'R6', 'R7', 'R8'],
  exclusions: [
    { assertionId: 'overlay-lifecycle', reason: 'DT-01 adapter does not open product overlays in this representative slice', followUp: 'WU-4d strict surface specs' },
    { assertionId: 'surface-state', stateId: 'selection-bulk', reason: 'Product rows disable selection and expose no bulk action', followUp: 'Batch B bulk-action evidence' },
    { assertionId: 'scroll-extremes', stateId: 'rows', reason: 'Below 768px DT-01 renders the dense phone rows: a no-horizontal-scroll list with no local scroll region, so left/right scroll extremes do not apply', followUp: 'Batch C card scroll targets' },
    { assertionId: 'sticky-pinned-alignment', stateId: 'rows', reason: 'Below 768px DT-01 renders the dense phone rows: no table header and no pinned columns, so sticky/pinned alignment does not apply (the sticky toolbar is checked as a focus-obscuring region)', followUp: 'Batch C card sticky targets' },
  ],
  stateDrivers: {
    success: { scenario: 'success', status: 'ready' }, loading: { scenario: 'loading', status: 'ready' },
    fetching: { scenario: 'fetching', status: 'ready' }, empty: { scenario: 'empty', status: 'ready' },
    noMatch: { scenario: 'no-match', status: 'ready' }, error: { scenario: 'error-5xx', status: 'ready' },
    paginated: { scenario: 'paginated', status: 'ready' },
  },
  async resolve(page: Page) {
    // The route component is lazy-loaded: wait for the shell owner to mount, then require it exactly once.
    await settle(page.locator(DT01_OWNER))
    const owner = await uniqueAnchor(page.locator(DT01_OWNER), 'DT-01 dashboard owner')
    const heading = owner.getByRole('heading', { name: 'Productos' })
    await heading.waitFor()
    await uniqueAnchor(heading, 'DT-01 Products heading')
    const anchors = {
      table: [owner.getByTestId(DT01_SURFACE_IDS.table.list), owner.getByTestId(DT01_SURFACE_IDS.table.loading)],
      rows: [owner.getByTestId(DT01_SURFACE_IDS.rows.list), owner.getByTestId(DT01_SURFACE_IDS.rows.loading), owner.getByTestId('mobile-empty-state')],
    }
    const all = [...anchors.table, ...anchors.rows]
    await settle(all.slice(1).reduce((union, locator) => union.or(locator), all[0]))
    const count = async (locators: readonly Locator[]) => (await Promise.all(locators.map((locator) => locator.count()))).reduce((sum, value) => sum + value, 0)
    const tableCount = await count(anchors.table), rowsCount = await count(anchors.rows)
    if (tableCount + rowsCount !== 1) throw new Error(`DT-01 table or rows anchor must resolve exactly once; found ${tableCount + rowsCount}`)
    const mode: DT01Presentation = tableCount === 1 ? 'table' : 'rows'
    const ids = DT01_SURFACE_IDS[mode]
    const list = owner.getByTestId(ids.list)
    await stampEvidenceSurface(owner, 'DT-01')
    return {
      target: DT01_PRODUCTS, anchor: owner, mode, preferences: DT01_PRODUCTS.preferenceKeys,
      // Toolbar controls resolve lazily: the spec enforces uniqueness and visibility when it consumes them.
      actions: {
        // Table: the row's ⋮ menu. Phone rows have no ⋮ by design; the product name button opens its detail.
        rowAction: mode === 'table'
          ? list.locator('tbody tr').first().locator('td').last().getByRole('button')
          : list.getByTestId('mobile-list-row').first().getByTestId('mobile-row-primary'),
        pinnedActions: list.locator('[data-pinned="right"]'),
        search: owner.getByPlaceholder('Buscar productos...'),
        // Table: the inline «Tipo» select. Phones: the type filter lives in the «Filtros» sheet.
        filter: mode === 'table' ? owner.getByRole('combobox', { name: 'Tipo' }) : owner.getByRole('button', { name: 'Filtros' }),
        pageSize: owner.getByRole('button', { name: /por página/ }),
      },
      states: { error: owner.getByTestId(ids.error), errorRetry: owner.getByTestId(ids.retry), loading: owner.getByTestId(ids.loading), empty: owner.getByText('Aún no hay productos') },
    }
  },
}
