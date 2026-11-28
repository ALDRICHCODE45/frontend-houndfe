import { test, expect, RESPONSIVE_ORIGIN } from '../fixtures/test'
import type { Locator, Page } from '@playwright/test'
import { seedAuthSession } from '../fixtures/auth'
import { surfaceRequests, withAppShell } from '../fixtures/app-shell'
import { scenarioRoute, type ScenarioState } from '../fixtures/scenarios'
import type { DeclaredRoute, StrictNetworkController } from '../fixtures/network'
import { STRESS_ROWS, STRESS_TOKENS } from '../fixtures/stress-data'
import { DT01_OWNER, DT01_PRODUCTS, DT01_SURFACE_IDS, presentationFor, type DT01Presentation } from '../targets/dt01-products'
import { ASSERTION_EVIDENCE_RULES, RESPONSIVE_VIEWPORTS, uniqueAnchor, type ViewportCase } from '../targets/types'
import { assertBoxesWithinOwner, assertDocumentNoHorizontalOverflow, assertEssentialReachabilityAtExtremes, assertExactViewport, assertLongDataContract, assertOverflowContract, assertStickyAndPinnedAlignment } from '../assertions/geometry'
import { assertCollectionSemantics, assertFocusNotObscured, assertKeyboardAction, assertKeyboardActivation, assertKeyboardSequence, assertMinimumTargets, assertNamedControls, type ActivationOutcome, type InteractionResult } from '../assertions/accessibility'
import { assertFetchKeepsContentUsable, assertSurfaceState, type StateContract } from '../assertions/states'
import type { ResponsiveEvidenceRecord } from '../evidence/schema'

const PRODUCT_STATES: readonly ScenarioState[] = ['success', 'loading', 'fetching', 'empty', 'no-match', 'error-5xx', 'paginated']
const rows = STRESS_ROWS.map((row) => ({ ...row, type: 'PRODUCT', categoryName: 'E2E', brandName: 'Hound', quantity: 12, minQuantity: 2, useStock: true, hasVariants: false, useLotsAndExpirations: false, sellInPos: true, includeInOnlineCatalog: true, requiresPrescription: false, chargeProductTaxes: true, createdAt: row.updatedAt }))
const firstRow = rows[0]
/** The list error title is the app's own copy; server text is no longer shown as the title (by design). */
const PRODUCTS_ERROR_TITLE = 'No se pudieron cargar los productos'
const EMPTY_TITLE = 'Aún no hay productos'
const NO_MATCH_TERM = 'Sin coincidencia'
const NO_MATCH_TITLE = `Ningún resultado para «${NO_MATCH_TERM}»`
const searchQuery = (term: string) => ({ search: term, q: term })
const lookupRoutes: DeclaredRoute[] = [{ method: 'GET', path: '/categories', json: [] }, { method: 'GET', path: '/brands', json: [] }]
const baseRoutes = (state: ScenarioState): DeclaredRoute[] => [scenarioRoute('/products', state, { query: undefined, json: state.startsWith('error') ? { message: 'Servicio no disponible (e2e)' } : state === 'empty' ? [] : state === 'paginated' ? { data: rows, meta: { page: 1, limit: 10, total: rows.length, totalPages: 2 } } : rows }), ...lookupRoutes]
/** No-match is a filtered empty result: the unfiltered list renders, then a search matches nothing. */
const noMatchRoutes: DeclaredRoute[] = [{ method: 'GET', path: '/products', query: {}, status: 200, json: rows }, { method: 'GET', path: '/products', query: searchQuery(NO_MATCH_TERM), status: 200, json: [] }, ...lookupRoutes]
const routes = (state: ScenarioState): DeclaredRoute[] => withAppShell(state === 'no-match' ? noMatchRoutes : baseRoutes(state))
/** Surface requests only (the dashboard shell's unread-count poll is declared separately and excluded). */
const EXPECTED_REQUESTS: Record<ScenarioState, number> = { success: 3, loading: 3, fetching: 3, empty: 3, 'no-match': 4, 'error-4xx': 3, 'error-5xx': 4, paginated: 3 }
/** Reads the product detail route makes after a phone row opens it (the open outcome is the detail URL). */
const detailRoutes: DeclaredRoute[] = [
  { method: 'GET', path: `/products/${firstRow.id}`, json: firstRow },
  { method: 'GET', path: '/price-lists', json: [] },
  { method: 'GET', path: `/products/${firstRow.id}/price-lists`, json: [] },
  { method: 'GET', path: `/products/${firstRow.id}/images`, json: [] },
  { method: 'GET', path: `/products/${firstRow.id}/variants`, json: [] },
  { method: 'GET', path: `/products/${firstRow.id}/lots`, json: [] },
  { method: 'GET', path: `/products/${firstRow.id}/packaging`, json: [] },
]
const DETAIL_PATH = `/pos/products/${firstRow.id}`

type EvidenceResult = Pick<ResponsiveEvidenceRecord, 'assertionId' | 'status' | 'measurements' | 'failure' | 'exclusion'>

function record(viewport: ViewportCase, stateId: string, result: EvidenceResult, mode: DT01Presentation = presentationFor(viewport.width), scrollExtreme?: ResponsiveEvidenceRecord['scrollExtreme']): ResponsiveEvidenceRecord {
  const rule = ASSERTION_EVIDENCE_RULES[result.assertionId]
  const surface = `[data-testid="${DT01_SURFACE_IDS[mode].list}"]`
  return { schemaVersion: 1, runId: process.env.RESPONSIVE_RUN_ID?.trim() || 'local-run', authority: rule.authority, surfaceId: 'DT-01', archetype: 'DT', route: DT01_PRODUCTS.route, fixtureId: DT01_PRODUCTS.fixtureId, stateId, viewport, strategy: DT01_PRODUCTS.strategy, effectiveMode: mode, containerOwner: DT01_PRODUCTS.containerOwner, assertionId: result.assertionId, riskIds: rule.riskIds, regions: { owner: { locator: DT01_OWNER }, surface: { locator: surface }, related: [{ label: 'search', locator: '[placeholder="Buscar productos..."]' }] }, status: result.status, measurements: result.measurements, ...(scrollExtreme ? { scrollExtreme } : {}), ...(result.failure ? { failure: result.failure } : {}), ...(result.exclusion ? { exclusion: result.exclusion } : {}) }
}

const SEEDED_PREFERENCES = { 'table-preferences-pos-products': '{"columnVisibility":{}}' } as const
const PREFERENCE_KEYS = Object.keys(SEEDED_PREFERENCES) as (keyof typeof SEEDED_PREFERENCES)[]

async function openProducts(page: Page, viewport: ViewportCase) {
  await page.setViewportSize(viewport); await seedAuthSession(page)
  await page.addInitScript((seed) => { for (const [key, value] of Object.entries(seed)) window.localStorage.setItem(key, value) }, SEEDED_PREFERENCES)
  await page.goto(`${RESPONSIVE_ORIGIN}${DT01_PRODUCTS.route}`)
}

const preferenceResult = async (page: Page): Promise<EvidenceResult> => {
  const stored = await page.evaluate((keys) => Object.fromEntries(keys.map((key) => [key, window.localStorage.getItem(key)])), PREFERENCE_KEYS)
  const preserved = PREFERENCE_KEYS.every((key) => stored[key] === SEEDED_PREFERENCES[key])
  return { assertionId: 'preference-compatibility', status: preserved ? 'pass' : 'fail', measurements: { keys: [...PREFERENCE_KEYS], expected: SEEDED_PREFERENCES, stored }, ...(preserved ? {} : { failure: { taxonomy: 'preference-compatibility', message: 'DT-01 does not preserve the declared table preference' } }) }
}

/** The filter entry point of each presentation: the inline «Tipo» select, or the «Filtros» sheet button on phones. */
const filterControl = (owner: Locator, mode: DT01Presentation) => ({ id: mode === 'table' ? 'products-type-filter' : 'products-filters-button', locator: mode === 'table' ? owner.getByRole('combobox', { name: 'Tipo' }) : owner.getByRole('button', { name: 'Filtros' }) })

/** Substantive per-state contract: real feedback, prohibited content, usable controls, in-flight request evidence, and recovery/reset paths per surface state. */
const stateContract = (owner: Locator, mode: DT01Presentation, state: ScenarioState, strictNetwork: StrictNetworkController): StateContract => {
  const ids = DT01_SURFACE_IDS[mode]
  const successRow = owner.getByText(STRESS_TOKENS.longName)
  const errorState = owner.getByTestId(ids.error)
  switch (state) {
    case 'success':
      return { state: 'success', feedback: owner.getByTestId(ids.list), prohibited: [errorState], content: { locator: successRow, text: STRESS_TOKENS.longName } }
    case 'loading': case 'fetching':
      return { state, feedback: owner.getByTestId(ids.loading), prohibited: [errorState, successRow], usableControls: [filterControl(owner, mode)], inFlightRequests: { observed: () => strictNetwork.requests().filter((request) => request.path === '/products').length, minimum: 1 } }
    case 'empty':
      return { state: 'empty', feedback: owner.getByText(EMPTY_TITLE), feedbackText: EMPTY_TITLE, prohibited: [successRow, errorState], usableControls: [filterControl(owner, mode)] }
    case 'no-match': {
      const noMatch = owner.getByText(NO_MATCH_TITLE)
      const search = owner.getByPlaceholder('Buscar productos...')
      return { state: 'no-match', feedback: noMatch, feedbackText: NO_MATCH_TITLE, prohibited: [successRow], recovery: { locator: owner.getByRole('button', { name: 'Limpiar filtros' }), name: 'Limpiar filtros', verify: async () => { try { await successRow.waitFor({ timeout: 5_000 }); return (await search.inputValue()) === '' } catch { return false } } }, reset: { locator: search, apply: async () => { await search.fill(NO_MATCH_TERM); await noMatch.waitFor({ timeout: 5_000 }) }, verify: async () => noMatch.isVisible() } }
    }
    case 'error-4xx': case 'error-5xx':
      return { state: 'error', feedback: errorState, feedbackContains: PRODUCTS_ERROR_TITLE, prohibited: [successRow], recovery: { locator: owner.getByTestId(ids.retry), name: 'Reintentar', verify: async () => { try { await expect.poll(() => strictNetwork.requests().filter((request) => request.path === '/products').length, { timeout: 5_000 }).toBe(2); await errorState.waitFor({ state: 'visible', timeout: 5_000 }); return true } catch { return false } } } }
    case 'paginated':
      return { state: 'paginated', feedback: owner.getByText('Mostrando 1-10 de 12'), feedbackText: 'Mostrando 1-10 de 12', prohibited: [errorState], usableControls: [{ id: 'products-page-size', locator: owner.getByRole('button', { name: '10 por página' }) }], content: { locator: successRow, text: STRESS_TOKENS.longName } }
  }
}

async function cellForHeader(region: Locator, header: string) {
  const headers = await region.locator('thead th').allTextContents()
  const index = headers.findIndex((text) => text.trim() === header)
  if (index < 0) throw new Error(`DT-01 table is missing its ${header} header`)
  return region.locator('tbody tr').first().locator('td').nth(index)
}

/** Resolves a toolbar control only when it renders exactly once and becomes visible; otherwise the caller records an honest fail. */
const renderedControl = async (control: Locator): Promise<Locator | null> => {
  try { await control.waitFor({ state: 'visible', timeout: 5_000 }) } catch { return null }
  return (await control.count()) === 1 ? control : null
}
const unrenderedControl = (id: string): EvidenceResult => ({ assertionId: 'semantics', status: 'fail', measurements: { rendered: false }, failure: { taxonomy: 'semantic-or-name', message: `DT-01 ${id} is not rendered exactly once and visible` } })

async function exerciseControl(control: Locator | null, id: string, stickyRegions: readonly Locator[], verify: (page: Page) => Promise<boolean>): Promise<EvidenceResult[]> {
  if (!control) return [unrenderedControl(id)]
  await control.focus()
  const focus = await assertFocusNotObscured(control, stickyRegions)
  const target = await assertMinimumTargets([{ id, locator: control }])
  const activated = await assertKeyboardActivation(control, { key: 'Enter', verify })
  await control.page().keyboard.press('Escape')
  return [target, focus, activated]
}

/** One genuine focus record and one keyboard record; the outcome is produced once (a focus miss still proves the keyboard outcome separately). */
async function keyboardEvidence(locator: Locator, outcome: ActivationOutcome): Promise<InteractionResult[]> {
  const activation = await assertKeyboardActivation(locator, outcome)
  if (activation.assertionId === 'focus') return [activation, await assertKeyboardAction(locator, outcome)]
  return [{ assertionId: 'focus', status: 'pass', measurements: { indicator: activation.measurements.indicator } }, activation]
}

test.describe('DT-01 strict responsive conformance', () => {
  // Blocker 5: every success/error/timeout/early path audits strict-network violations once at describe level.
  test.afterEach(async ({ strictNetwork }) => {
    expect(strictNetwork.violations(), 'strict network must end every DT-01 path without violations').toEqual([])
  })

  for (const viewport of RESPONSIVE_VIEWPORTS) for (const state of PRODUCT_STATES) test.describe(`${viewport.key} ${state}`, () => {
    test.use({ declaredRoutes: { routes: routes(state) } })
    test('C2b state: records substantive state feedback, ownership, and preference compatibility', async ({ page, strictNetwork, evidenceSession }) => {
      const mode = presentationFor(viewport.width)
      const ids = DT01_SURFACE_IDS[mode]
      const owner = page.locator(DT01_OWNER)
      await openProducts(page, viewport)
      const resolved = state === 'error-5xx' ? undefined : await DT01_PRODUCTS.resolve(page)
      if (!resolved) { await owner.getByRole('heading', { name: 'Productos' }).waitFor(); await owner.getByTestId(ids.error).waitFor() }
      if (resolved) expect(resolved.mode).toBe(mode)
      if (state === 'no-match') { await owner.getByText(STRESS_TOKENS.longName).waitFor(); await owner.getByPlaceholder('Buscar productos...').fill(NO_MATCH_TERM); await owner.getByText(NO_MATCH_TITLE).waitFor() }
      // The rendered surface per state: the list, its first-load skeleton, the error state, or (phones) the empty/no-match state.
      const surface = state === 'error-5xx' ? owner.getByTestId(ids.error)
        : state === 'loading' || state === 'fetching' ? owner.getByTestId(ids.loading)
          : mode === 'rows' && (state === 'empty' || state === 'no-match') ? owner.getByTestId('mobile-empty-state')
            : owner.getByTestId(ids.list)
      const results = [await assertExactViewport(page, viewport), await assertDocumentNoHorizontalOverflow(page), await assertBoxesWithinOwner(owner, { surface }), await assertSurfaceState(stateContract(owner, mode, state, strictNetwork)), await preferenceResult(page)]
      if (state === 'error-5xx') results.push(await assertMinimumTargets([{ id: ids.retry, locator: owner.getByTestId(ids.retry) }]))
      for (const result of results) evidenceSession.attach(record(viewport, state, result))
      if (state === 'success') for (const exclusion of DT01_PRODUCTS.exclusions.filter((entry) => entry.stateId !== 'rows')) evidenceSession.attach(record(viewport, exclusion.stateId ?? 'excluded', { assertionId: exclusion.assertionId, status: 'excluded', measurements: {}, exclusion: { reason: exclusion.reason, followUp: exclusion.followUp } }))
      expect(strictNetwork.violations()).toEqual([])
      expect(surfaceRequests(strictNetwork.requests()).length).toBe(EXPECTED_REQUESTS[state])
      expect(results.map((result) => result.status)).toEqual(results.map(() => 'pass'))
    })
  })

  for (const viewport of RESPONSIVE_VIEWPORTS) test.describe(`${viewport.key} table and rows`, () => {
    test.use({ declaredRoutes: { routes: [...routes('success'), ...detailRoutes] } })
    test('C2b presentation: exercises the width presentation, no-scroll ownership, collection equivalence, and preference compatibility', async ({ page, strictNetwork, evidenceSession }) => {
      const mode = presentationFor(viewport.width)
      await openProducts(page, viewport)
      const resolved = await DT01_PRODUCTS.resolve(page)
      const owner = resolved.anchor
      const rowsList = owner.getByTestId(DT01_SURFACE_IDS.rows.list)
      const table = owner.getByTestId(DT01_SURFACE_IDS.table.list)
      if (mode === 'table') {
        // From 768px the table is the only presentation: the phone rows must not render alongside it.
        const results = [await assertSurfaceState({ state: 'success', feedback: table, content: { locator: owner.getByText(STRESS_TOKENS.longName), text: STRESS_TOKENS.longName }, prohibited: [rowsList, owner.getByTestId(DT01_SURFACE_IDS.rows.error)] }), await preferenceResult(page)]
        for (const [index, result] of results.entries()) evidenceSession.attach(record(viewport, `success-presentation-result-${index}`, result))
        expect(resolved.mode).toBe('table')
        expect(strictNetwork.violations()).toEqual([])
        expect(results.map((result) => result.status)).toEqual(results.map(() => 'pass'))
        return
      }
      const item = rowsList.getByTestId('mobile-list-row').first()
      const open = await uniqueAnchor(resolved.actions.rowAction, 'DT-01 phone row open action')
      const sticky = owner.getByTestId('toolbar-mobile-sticky')
      const collection = await assertCollectionSemantics({ list: rowsList, items: [{ identity: STRESS_TOKENS.longName, item, action: { locator: open, name: STRESS_TOKENS.longName }, fields: [{ value: STRESS_TOKENS.sku }, { value: 'E2E' }, { value: '$1,234,567.89' }, { value: '12 unidades' }] }] })
      const results: EvidenceResult[] = [
        await assertOverflowContract({ policy: 'no-horizontal-scroll', owner, recordRegions: [rowsList] }), await assertBoxesWithinOwner(owner, { rows: rowsList }),
        await assertLongDataContract([{ label: 'row stress name', locator: open, critical: true }, { label: 'row stress SKU', locator: item.getByText(STRESS_TOKENS.sku, { exact: false }), critical: true }]),
        collection,
        // The whole row is the pointer target (it opens the detail); the name button is its keyboard stop.
        await assertMinimumTargets([{ id: 'row-open', locator: open, hitArea: item }]), await assertNamedControls([{ id: 'row-open', locator: open, role: 'button', name: STRESS_TOKENS.longName }]),
        await assertFocusNotObscured(open, [sticky]),
        await assertSurfaceState({ state: 'success', feedback: rowsList, content: { locator: item.getByText(STRESS_TOKENS.longName), text: STRESS_TOKENS.longName }, prohibited: [owner.getByTestId(DT01_SURFACE_IDS.rows.error), table] }), await preferenceResult(page),
      ]
      // Last: opening navigates to the product detail.
      // The detail route component is lazy-loaded, so the URL changes once it resolves.
      results.push(...await keyboardEvidence(open, { key: 'Enter', verify: async (current) => { try { await current.waitForURL((url) => url.pathname === DETAIL_PATH, { timeout: 10_000 }); return true } catch { return false } } }))
      for (const [index, result] of results.entries()) evidenceSession.attach(record(viewport, `success-rows-result-${index}`, result))
      for (const exclusion of DT01_PRODUCTS.exclusions.filter((entry) => entry.stateId === 'rows')) evidenceSession.attach(record(viewport, 'success-rows-excluded', { assertionId: exclusion.assertionId, status: 'excluded', measurements: {}, exclusion: { reason: exclusion.reason, followUp: exclusion.followUp } }))
      expect(resolved.mode).toBe('rows')
      expect(strictNetwork.violations()).toEqual([])
      expect(results.map((result) => result.status)).toEqual(results.map(() => 'pass'))
    })
  })

  for (const viewport of RESPONSIVE_VIEWPORTS) test.describe(`${viewport.key} fetching list`, () => {
    test.use({ declaredRoutes: { routes: withAppShell([{ method: 'GET' as const, path: '/products', query: {}, status: 200, json: rows }, { method: 'GET' as const, path: '/products', query: searchQuery('Producto'), status: 200, json: rows, deferred: true }, ...lookupRoutes]) } })
    test('C2b state: keeps list content usable while the refetch response is held in flight', async ({ page, strictNetwork, evidenceSession }) => {
      const mode = presentationFor(viewport.width)
      await openProducts(page, viewport)
      const resolved = await DT01_PRODUCTS.resolve(page)
      const list = resolved.anchor.getByTestId(DT01_SURFACE_IDS[mode].list)
      await list.waitFor()
      await resolved.actions.search.fill('Producto')
      await expect.poll(() => strictNetwork.requests().filter((request) => request.query.search === 'Producto').length, { timeout: 5_000 }).toBe(1)
      const fetching = await assertFetchKeepsContentUsable({ content: list, contentProbe: STRESS_TOKENS.longName, inFlightControls: [filterControl(resolved.anchor, mode)], fetchRequests: () => strictNetwork.requests().filter((request) => request.query.search === 'Producto').length })
      evidenceSession.attach(record(viewport, 'fetching-list', fetching))
      expect(resolved.mode).toBe(mode)
      expect(strictNetwork.violations()).toEqual([])
      expect(fetching.status).toBe('pass')
    })
  })

  for (const viewport of RESPONSIVE_VIEWPORTS) test.describe(`${viewport.key} long dense`, () => {
    test.use({ declaredRoutes: { routes: routes('success') } })
    test('checks the scroll owner, both extremes or no-scroll rows, pinned/sticky regions, and actual action affordance', async ({ page, strictNetwork, evidenceSession }) => {
      const mode = presentationFor(viewport.width)
      await openProducts(page, viewport)
      const resolved = await DT01_PRODUCTS.resolve(page)
      const owner = resolved.anchor
      const action = await uniqueAnchor(resolved.actions.rowAction, `DT-01 ${mode} row action`)
      if (mode === 'table') {
        const region = owner.getByTestId(DT01_SURFACE_IDS.table.list)
        const actionName = `Acciones de ${STRESS_TOKENS.longName}`
        const overflow = await assertOverflowContract({ policy: 'local-scroll', owner, scrollRegion: region, cue: owner.getByText(/desplaz|scroll/i) })
        const name = await cellForHeader(region, 'Nombre')
        const sku = name.getByText(STRESS_TOKENS.sku)
        const price = await cellForHeader(region, 'Precio')
        const stock = await cellForHeader(region, 'Stock')
        const status = await cellForHeader(region, 'Estado')
        const actionCell = action.locator('xpath=ancestor::td')
        const extremes = await assertEssentialReachabilityAtExtremes(region, { identity: { locator: name, expectedExtreme: 'left' }, price: { locator: price, expectedExtreme: 'right' }, stock: { locator: stock, expectedExtreme: 'right' }, status: { locator: status, expectedExtreme: 'right' }, actions: { locator: action, expectedExtreme: 'both' } })
        const stickyHeader = region.locator('thead')
        const sticky = await assertStickyAndPinnedAlignment(region, { pinned: [{ side: 'left', header: region.locator('thead tr th').last(), body: actionCell }, { side: 'right', header: region.locator('thead tr th').last(), body: actionCell }], stickyHeader })
        const focus = await assertFocusNotObscured(action, [stickyHeader])
        const keyboard = await assertKeyboardAction(action, { key: 'Enter', verify: async (current) => current.getByRole('menu').isVisible() })
        await page.keyboard.press('Escape')
        const activation = await assertKeyboardActivation(action, { key: 'Enter', verify: async (current) => current.getByRole('menu').isVisible() })
        await page.keyboard.press('Escape')
        const interactions = activation.assertionId === 'focus' ? [keyboard, activation] : [activation]
        const controls = [
          ...await exerciseControl(await renderedControl(resolved.actions.search), 'products-search', [stickyHeader], async (current) => current.getByPlaceholder('Buscar productos...').inputValue().then((value) => value === '')),
          ...await exerciseControl(await renderedControl(resolved.actions.filter), 'products-type-filter', [stickyHeader], async (current) => current.getByRole('listbox').isVisible()),
          ...await exerciseControl(await renderedControl(resolved.actions.pageSize), 'products-page-size', [stickyHeader], async (current) => current.getByRole('menu').isVisible()),
        ]
        await page.keyboard.press('Escape')
        const focusOrder = await assertKeyboardSequence(page, resolved.actions.search, [{ id: 'type-filter', role: 'combobox', name: 'Tipo' }])
        const results = [overflow, await assertLongDataContract([{ label: 'stress name', locator: name, critical: true }, { label: 'stress SKU', locator: sku, critical: true }, { label: 'price cell', locator: price, critical: true }, { label: 'stock cell', locator: stock, critical: true }, { label: 'status cell', locator: status, critical: true }]), await assertMinimumTargets([{ id: 'product-row-action', locator: action }]), await assertNamedControls([{ id: 'product-row-action', locator: action, role: 'button', name: actionName }]), focus, ...interactions, focusOrder]
        for (const [index, result] of results.entries()) evidenceSession.attach(record(viewport, `success-long-dense-result-${index}`, result))
        for (const [index, result] of controls.entries()) evidenceSession.attach(record(viewport, `success-long-dense-control-${index}`, result))
        evidenceSession.attach(record(viewport, 'success-long-dense', extremes, 'table', 'left'))
        evidenceSession.attach(record(viewport, 'success-long-dense', extremes, 'table', 'right'))
        evidenceSession.attach(record(viewport, 'success-long-dense', sticky, 'table', 'left'))
        evidenceSession.attach(record(viewport, 'success-long-dense', sticky, 'table', 'right'))
        expect(resolved.mode).toBe('table')
        expect(strictNetwork.violations()).toEqual([])
        expect([...results, ...controls, extremes, sticky].map((result) => result.status)).toEqual([...results, ...controls, extremes, sticky].map(() => 'pass'))
        return
      }
      // Phone rows: one no-horizontal-scroll list under a sticky toolbar; long tokens stay rendered; every toolbar control works.
      const rowsList = owner.getByTestId(DT01_SURFACE_IDS.rows.list)
      const item = rowsList.getByTestId('mobile-list-row').first()
      const sticky = owner.getByTestId('toolbar-mobile-sticky')
      const overflow = await assertOverflowContract({ policy: 'no-horizontal-scroll', owner, recordRegions: [rowsList, sticky] })
      const longData = await assertLongDataContract([{ label: 'stress name', locator: action, critical: true }, { label: 'stress SKU', locator: item.getByText(STRESS_TOKENS.sku), critical: true }, { label: 'price figure', locator: item.getByTestId('mobile-row-figure'), critical: true }, { label: 'stock note', locator: item.getByTestId('mobile-row-note'), critical: true }])
      const focus = await assertFocusNotObscured(action, [sticky])
      const controls = [
        // Toolbar controls live inside the sticky toolbar, so it is not an obscuring region for them.
        ...await exerciseControl(await renderedControl(resolved.actions.search), 'products-search', [], async (current) => current.getByPlaceholder('Buscar productos...').inputValue().then((value) => value === '')),
        ...await exerciseControl(await renderedControl(resolved.actions.filter), 'products-filters-button', [], async (current) => current.getByTestId('toolbar-filters-body').isVisible()),
        ...await exerciseControl(await renderedControl(owner.getByTestId('mobile-sort-button')), 'products-sort', [], async (current) => current.getByRole('menu').isVisible()),
        ...await exerciseControl(await renderedControl(resolved.actions.pageSize), 'products-page-size', [sticky], async (current) => current.getByRole('menu').isVisible()),
      ]
      await page.keyboard.press('Escape')
      const focusOrder = await assertKeyboardSequence(page, resolved.actions.search, [{ id: 'filters-button', role: 'button', name: 'Filtros' }])
      const results = [overflow, longData, await assertMinimumTargets([{ id: 'row-open', locator: action, hitArea: item }]), await assertNamedControls([{ id: 'row-open', locator: action, role: 'button', name: STRESS_TOKENS.longName }]), focus, focusOrder]
      for (const [index, result] of results.entries()) evidenceSession.attach(record(viewport, `success-long-dense-result-${index}`, result))
      for (const [index, result] of controls.entries()) evidenceSession.attach(record(viewport, `success-long-dense-control-${index}`, result))
      for (const exclusion of DT01_PRODUCTS.exclusions.filter((entry) => entry.stateId === 'rows')) evidenceSession.attach(record(viewport, 'success-long-dense-excluded', { assertionId: exclusion.assertionId, status: 'excluded', measurements: {}, exclusion: { reason: exclusion.reason, followUp: exclusion.followUp } }))
      expect(resolved.mode).toBe('rows')
      expect(strictNetwork.violations()).toEqual([])
      expect([...results, ...controls].map((result) => result.status)).toEqual([...results, ...controls].map(() => 'pass'))
    })
  })
})
