import { test, expect, RESPONSIVE_ORIGIN } from '../fixtures/test'
import type { Locator, Page } from '@playwright/test'
import { seedAuthSession } from '../fixtures/auth'
import { surfaceRequests, withAppShell } from '../fixtures/app-shell'
import type { DeclaredRoute } from '../fixtures/network'
import { HY04_NOTIFICATIONS, HY04_SAVE_BAR } from '../targets/hy04-notifications'
import { ASSERTION_EVIDENCE_RULES, RESPONSIVE_VIEWPORTS, type ViewportCase } from '../targets/types'
import { assertBoxesWithinOwner, assertDocumentNoHorizontalOverflow, assertExactViewport, assertOverflowContract } from '../assertions/geometry'
import { assertFocusNotObscured, assertKeyboardAction, assertKeyboardActivation, assertKeyboardSequence, assertMinimumTargets, assertNamedControls, type ActivationOutcome, type InteractionResult, type TargetSizeInput } from '../assertions/accessibility'
import { assertSurfaceState } from '../assertions/states'
import type { ResponsiveEvidenceRecord } from '../evidence/schema'

const OWNER = '#hound-dashboard-panel-main-panel'
const HY_STATES = ['loading', 'success', 'error-4xx', 'error-5xx'] as const
type HyState = (typeof HY_STATES)[number]
const CONFIG = { enabled: true, recipients: ['e2e-user-1'], enabledActions: ['LOW_STOCK'] }
const STALE_CONFIG = { enabled: true, recipients: ['ghost-user'], enabledActions: ['LOW_STOCK'] }
const ASSIGNABLE = [{ id: 'e2e-user-1', name: 'Usuario E2E' }]
const PAGE_TITLE = 'Configuración de notificaciones'
const LOAD_ERROR = 'No se pudo cargar la configuración de notificaciones'
const MASTER = 'Notificaciones por correo'
/** Loading renders the screen-shaped skeleton (role="status"); error renders notifications-error (role="alert") with Reintentar. */
const LOADING_SURFACE = '[data-testid="notifications-loading"]'
const ERROR_SURFACE = '[data-testid="notifications-error"]'
const DEFAULT_SURFACE = '[data-testid="notifications-group-actions"]'
const PAGE_HEADING_REGION = { label: 'page heading', locator: '[aria-label="breadcrumb"]' }
const SUCCESS_REGIONS = [
  { label: 'status group', locator: '[data-testid="notifications-group-status"]' },
  { label: 'action rows', locator: '[data-testid="action-row-low-stock"]' },
  { label: 'recipients control', locator: '[data-testid="notifications-group-recipients"]' },
  { label: 'save bar', locator: HY04_SAVE_BAR },
]
const SAVED_TOAST = 'Configuración de notificaciones guardada'
const RECIPIENT_INVALID = 'Uno de los usuarios seleccionados no pertenece a esta cuenta'
const putBody = (enabled: boolean, recipientUserIds: string[]) => ({ enabled, recipientUserIds, enabledActions: ['LOW_STOCK'] })
const isHyError = (state: HyState): boolean => state.startsWith('error')
/** Surface requests per state (the shell's unread-count poll is declared separately and excluded); an error adds its retry read. */
const EXPECTED_REQUESTS: Record<HyState, number> = { loading: 2, success: 2, 'error-4xx': 3, 'error-5xx': 3 }

const routes = (state: HyState): DeclaredRoute[] => withAppShell([
  { method: 'GET', path: '/notification-config', status: isHyError(state) ? (state === 'error-4xx' ? 400 : 503) : 200, json: isHyError(state) ? { message: state === 'error-4xx' ? 'Solicitud inválida (e2e)' : 'Servicio no disponible (e2e)' } : CONFIG, deferred: state === 'loading', count: isHyError(state) ? 2 : 1 },
  { method: 'GET', path: '/users/assignable', json: ASSIGNABLE, count: 1 },
])
const saveRoutes: DeclaredRoute[] = withAppShell([
  { method: 'GET', path: '/notification-config', json: STALE_CONFIG },
  { method: 'GET', path: '/users/assignable', json: ASSIGNABLE },
  { method: 'PUT', path: '/notification-config', body: putBody(false, ['ghost-user']), status: 422, json: { error: 'INVALID_RECIPIENT' }, count: 1 },
  { method: 'PUT', path: '/notification-config', body: putBody(false, ['e2e-user-1']), status: 200, json: { enabled: false, recipients: ['e2e-user-1'], enabledActions: ['LOW_STOCK'] }, count: 1 },
])

type EvidenceResult = Pick<ResponsiveEvidenceRecord, 'assertionId' | 'status' | 'measurements' | 'failure' | 'exclusion'>

function record(viewport: ViewportCase, stateId: string, result: EvidenceResult, surface = DEFAULT_SURFACE): ResponsiveEvidenceRecord {
  const rule = ASSERTION_EVIDENCE_RULES[result.assertionId]
  // Only rendered regions: loading/error states get the page-heading region; success states get the settings regions.
  // A related region equal to the record's own surface (the save bar record) is dropped, so owner/surface/related stay distinct.
  const related = (stateId === 'loading' || stateId.startsWith('error') ? [PAGE_HEADING_REGION] : SUCCESS_REGIONS).filter((region) => region.locator !== surface)
  return { schemaVersion: 1, runId: process.env.RESPONSIVE_RUN_ID?.trim() || 'local-run', authority: rule.authority, surfaceId: 'HY-04', archetype: 'HY', route: HY04_NOTIFICATIONS.route, fixtureId: HY04_NOTIFICATIONS.fixtureId, stateId, viewport, strategy: HY04_NOTIFICATIONS.strategy, effectiveMode: 'stacked', containerOwner: HY04_NOTIFICATIONS.containerOwner, assertionId: result.assertionId, riskIds: rule.riskIds, regions: { owner: { locator: OWNER }, surface: { locator: surface }, related }, status: result.status, measurements: result.measurements, ...(result.failure ? { failure: result.failure } : {}), ...(result.exclusion ? { exclusion: result.exclusion } : {}) }
}

async function openNotifications(page: Page, viewport: ViewportCase, state: HyState) {
  await page.setViewportSize(viewport); await seedAuthSession(page)
  await page.goto(`${RESPONSIVE_ORIGIN}${HY04_NOTIFICATIONS.route}`)
  // The route component is lazy-loaded: wait for the surface each state renders.
  const owner = page.locator(OWNER)
  await owner.getByRole('heading', { name: PAGE_TITLE }).waitFor()
  await (state === 'loading' ? owner.locator(LOADING_SURFACE) : state === 'success' ? owner.locator(DEFAULT_SURFACE) : owner.locator(ERROR_SURFACE)).waitFor()
}

/** Always emits two stable records in order — one genuine focus record, then one keyboard activation record; a focus miss is never discarded or relabeled and the keyboard outcome is still proven once. */
async function keyboardEvidence(locator: Locator, outcome: ActivationOutcome): Promise<InteractionResult[]> {
  const activation = await assertKeyboardActivation(locator, outcome)
  if (activation.assertionId === 'focus') return [activation, await assertKeyboardAction(locator, outcome)]
  return [{ assertionId: 'focus', status: 'pass', measurements: { indicator: activation.measurements.indicator } }, activation]
}
const within = (probe: Locator, timeout = 5_000) => async (): Promise<boolean> => {
  try { await probe.waitFor({ state: 'visible', timeout }); return true } catch { return false }
}
/** The focus descriptor the keyboard-sequence assertion compares against (explicit role or tag; aria-label or text). */
const focusIdentity = (locator: Locator) => locator.evaluate((el) => ({ role: el.getAttribute('role') ?? el.tagName.toLowerCase(), name: el.getAttribute('aria-label') ?? (el.textContent ?? '').trim() }))

test.describe('HY-04 strict responsive conformance', () => {
  // Every path, including a loading early return or a failed assertion, ends with the strict network audit.
  test.afterEach(async ({ strictNetwork }) => {
    expect(strictNetwork.violations(), 'strict network must end every HY-04 path without violations').toEqual([])
  })

  for (const viewport of RESPONSIVE_VIEWPORTS) for (const state of HY_STATES) test.describe(`${viewport.key} ${state}`, () => {
    test.use({ declaredRoutes: { routes: routes(state) } })
    test('C3 state: records substantive state feedback, no-scroll ownership, and recovery surfaces', async ({ page, strictNetwork, evidenceSession }) => {
      await openNotifications(page, viewport, state)
      const owner = page.locator(OWNER)
      const surfaceSelector = state === 'loading' ? LOADING_SURFACE : isHyError(state) ? ERROR_SURFACE : DEFAULT_SURFACE
      const surface = owner.locator(surfaceSelector)
      const results: EvidenceResult[] = []
      // Every record attaches the moment it is measured, so a later failure can never blank the evidence; the save bar keeps its own identity and surface.
      const push = (result: EvidenceResult, id: string = state, recordSurface: string = surfaceSelector) => { results.push(result); evidenceSession.attach(record(viewport, id, result, recordSurface)) }
      push(await assertExactViewport(page, viewport)); push(await assertDocumentNoHorizontalOverflow(page))
      if (state === 'loading') {
        push(await assertBoxesWithinOwner(owner, { surface }))
        push(await assertSurfaceState({ state: 'loading', feedback: surface, feedbackContains: 'Cargando la configuración de notificaciones', prohibited: [page.getByRole('switch', { name: MASTER }), owner.locator(ERROR_SURFACE)], inFlightRequests: { observed: () => strictNetwork.requests().filter((request) => request.path === '/notification-config').length, minimum: 1 } }))
      } else if (isHyError(state)) {
        // Error evidence: the alert names the failure, nothing of the form renders, and Reintentar refetches the config.
        push(await assertSurfaceState({ state: 'error', feedback: owner.getByText(LOAD_ERROR), feedbackText: LOAD_ERROR, prohibited: [page.getByRole('switch', { name: MASTER }), owner.locator(DEFAULT_SURFACE)], recovery: { locator: owner.getByTestId('notifications-retry'), name: 'Reintentar', verify: async () => { try { await expect.poll(() => strictNetwork.requests().filter((request) => request.path === '/notification-config').length, { timeout: 5_000 }).toBe(2); await surface.waitFor({ state: 'visible', timeout: 5_000 }); return true } catch { return false } } } }))
        push(await assertMinimumTargets([{ id: 'notifications-retry', locator: owner.getByTestId('notifications-retry') }]))
        push(await assertBoxesWithinOwner(owner, { surface }))
      } else {
        // The success branch is the only consumer of resolve(): declaring it here keeps `resolved` provably defined without type assertions.
        const resolved = await HY04_NOTIFICATIONS.resolve(page)
        push(await assertOverflowContract({ policy: 'no-horizontal-scroll', owner, recordRegions: [owner.getByTestId('notifications-group-status'), owner.getByTestId('notifications-group-recipients'), owner.getByTestId('notifications-group-actions'), resolved.states.footer] }))
        push(await assertSurfaceState({ state: 'success', feedback: owner.getByTestId('delivery-summary'), feedbackContains: 'Se envía 1 aviso por correo a 1 usuario', content: { locator: owner.getByTestId('action-row-low-stock'), text: 'Bajo inventario' }, prohibited: [owner.locator(ERROR_SURFACE), owner.locator(LOADING_SURFACE)] }))
        push(await assertBoxesWithinOwner(owner, { footer: resolved.states.footer }), `${state}-footer`, HY04_SAVE_BAR)
        for (const exclusion of HY04_NOTIFICATIONS.exclusions) evidenceSession.attach(record(viewport, 'excluded', { assertionId: exclusion.assertionId, status: 'excluded', measurements: {}, exclusion: { reason: exclusion.reason, followUp: exclusion.followUp } }))
      }
      expect(strictNetwork.violations()).toEqual([])
      expect(surfaceRequests(strictNetwork.requests()).length).toBe(EXPECTED_REQUESTS[state])
      // Evidence integrity is validated separately from product conformance: every state result must be a
      // completed record — a pass or a classified failure — and each was attached the moment it was measured,
      // with zero setup/reporter errors still mandatory. Contract: openspec/changes/responsive-table-contract-and-evidence/design.md and tasks.md.
      expect(results.every((result) => result.status === 'pass' || (result.status === 'fail' && result.failure !== undefined)), 'every HY-04 state record must be completed, classified evidence').toBe(true)
      // Product defects are reported explicitly as conformance RED: failed records stay failures in evidence,
      // keep this assertion unsuppressed and the conformance command exit nonzero, and are never relabeled as passes.
      const defects = results.filter((result) => result.status === 'fail')
      expect(defects.map((defect) => `${defect.assertionId}: ${defect.failure?.message ?? 'unclassified'}`), 'product defects stay RED until fixed').toEqual([])
    })
  })

  for (const viewport of RESPONSIVE_VIEWPORTS) test.describe(`${viewport.key} interaction`, () => {
    test.use({ declaredRoutes: { routes: routes('success') } })
    test('C3 interaction: measures switches, recipients, and save bar semantics, targets, keyboard, and focus', async ({ page, strictNetwork, evidenceSession }) => {
      await openNotifications(page, viewport, 'success')
      const owner = page.locator(OWNER)
      const resolved = await HY04_NOTIFICATIONS.resolve(page)
      const master = resolved.actions.masterToggle
      const posSwitch = owner.getByRole('switch', { name: 'Bajo inventario' })
      const search = resolved.actions.recipientSearch
      const recipients = resolved.states.recipients
      const option = recipients.getByRole('option', { name: 'Usuario E2E', exact: true })
      const save = resolved.actions.save
      const footer = resolved.states.footer
      const deliverySwitch = owner.getByRole('switch', { name: 'Próxima parada' })
      const nearCapacitySwitch = owner.getByRole('switch', { name: 'Cerca del límite' })
      const promotionsAll = owner.getByTestId('module-all-promotions')
      const attached: EvidenceResult[] = []
      const push = (stateId: string, result: EvidenceResult) => { attached.push(result); evidenceSession.attach(record(viewport, stateId, result)) }
      push('success-semantics', await assertNamedControls([
        { id: 'master-switch', locator: master, role: 'switch', name: MASTER },
        { id: 'action-switch', locator: posSwitch, role: 'switch', name: 'Bajo inventario' },
        { id: 'recipient-search', locator: search, role: 'input', name: 'Buscar usuarios' },
        { id: 'recipients-listbox', locator: recipients, role: 'listbox', name: 'Usuarios a notificar' },
        { id: 'save', locator: save, role: 'button', name: 'Guardar cambios' },
      ]))
      // The option resolves by its accessible name (aria-hidden initials excluded) and states its selection.
      const optionSelected = (await option.count()) === 1 && (await option.getAttribute('aria-selected')) === 'true'
      push('success-recipients-option', optionSelected
        ? { assertionId: 'semantics', status: 'pass', measurements: { role: 'option', name: 'Usuario E2E', ariaSelected: 'true' } }
        : { assertionId: 'semantics', status: 'fail', measurements: { optionCount: await option.count() }, failure: { taxonomy: 'semantic-or-name', message: 'the assigned recipient is not exactly one selected option named Usuario E2E', expected: { role: 'option', name: 'Usuario E2E', ariaSelected: 'true' }, actual: { optionSelected } } })
      for (const [stateId, content] of [['success-recipients-summary', { locator: owner.getByText('1 de 1 seleccionados'), text: '1 de 1 seleccionados' }], ['success-recipients-option-content', { locator: option, text: 'Usuario E2E' }]] as const) push(stateId, await assertSurfaceState({ state: 'success', content }))
      const targets: readonly (readonly [string, TargetSizeInput])[] = [
        ['master-switch', { id: 'master-switch', locator: master }], ['action-switch', { id: 'action-switch', locator: posSwitch }],
        ['recipient-search', { id: 'recipient-search', locator: search }], ['recipient-option', { id: 'recipient-option', locator: option }], ['save', { id: 'save', locator: save }],
      ]
      for (const [id, target] of targets) push(`success-target-${id}`, await assertMinimumTargets([target]))
      const focused: readonly (readonly [string, Locator, readonly Locator[]])[] = [
        ['master-switch', master, [footer]], ['action-switch', posSwitch, [footer]], ['recipient-search', search, [footer]], ['recipient-option', option, [footer]], ['save', save, []],
      ]
      for (const [id, locator, sticky] of focused) { await locator.focus(); push(`success-focus-${id}`, await assertFocusNotObscured(locator, sticky)) }
      // Pristine state: Save is disabled, so native Tab correctly skips it. Order: master → recipient search → the
      // listbox's tab stop; across modules, Tab from the Entregas row lands on the Promociones «Activar todas» control.
      const optionIdentity = await focusIdentity(option)
      const orderResults = [
        await assertKeyboardSequence(page, master, [{ id: 'recipient-search', role: 'input', name: 'Buscar usuarios' }]),
        await assertKeyboardSequence(page, search, [{ id: 'recipient-option', ...optionIdentity }]),
        await assertKeyboardSequence(page, deliverySwitch, [{ id: 'promotions-all', ...(await focusIdentity(promotionsAll)) }]),
      ]
      orderResults.forEach((result, index) => push(`success-focus-order-${index}`, result))
      // Isolated enabled-control lifecycle: toggling the master dirties the form; only then is Save reachable, after
      // Descartar, from the last action row. The master is restored afterwards so the interactions below share the baseline.
      const pristineMasterState = await master.getAttribute('aria-checked')
      const dirtyMaster = await keyboardEvidence(master, { key: 'Enter', verify: async () => (await master.getAttribute('aria-checked')) !== pristineMasterState })
      dirtyMaster.forEach((result, index) => push(`success-keyboard-master-dirty-${index}`, result))
      const saveEnabled = await save.isEnabled()
      if (saveEnabled) {
        const dirtyOrder = await assertKeyboardSequence(page, nearCapacitySwitch, [{ id: 'discard', role: 'button', name: 'Descartar' }, { id: 'save', role: 'button', name: 'Guardar cambios' }])
        push('success-focus-order-dirty', { ...dirtyOrder, measurements: { ...dirtyOrder.measurements, saveEnabled } })
      } else {
        push('success-focus-order-dirty', { assertionId: 'keyboard', status: 'fail', measurements: { saveEnabled }, failure: { taxonomy: 'focus-order', message: 'Save did not become enabled after the isolated master-switch activation dirtied the form, so the last row -> Descartar -> Guardar sequence is unreachable', expected: 'enabled Guardar cambios control reachable from the last action row', actual: { saveEnabled } } })
      }
      const restoredMaster = await keyboardEvidence(master, { key: 'Enter', verify: async () => (await master.getAttribute('aria-checked')) === pristineMasterState })
      restoredMaster.forEach((result, index) => push(`success-keyboard-master-restore-${index}`, result))
      // Recipient selection by keyboard: Space toggles the focused option off, then back on.
      const recipientOff = await keyboardEvidence(option, { key: 'Space', verify: async () => (await option.getAttribute('aria-selected')) === 'false' })
      recipientOff.forEach((result, index) => push(`success-keyboard-recipient-${index}`, result))
      const recipientOn = await assertKeyboardAction(option, { key: 'Space', verify: async () => (await option.getAttribute('aria-selected')) === 'true' })
      push('success-keyboard-recipient-restore', recipientOn)
      // HR row: a whole-row switch rendered inline (no accordion to expand first).
      const hrSwitch = owner.getByRole('switch', { name: 'Solicitud de validación' })
      const hrSwitchCount = await hrSwitch.count()
      const hrSwitchVisible = hrSwitchCount === 1 && await hrSwitch.isVisible()
      if (hrSwitchVisible) {
        push('success-target-hr-switch', await assertMinimumTargets([{ id: 'hr-switch', locator: hrSwitch }]))
        push('success-semantics-hr', await assertNamedControls([{ id: 'hr-switch', locator: hrSwitch, role: 'switch', name: 'Solicitud de validación' }]))
        const hrBefore = await hrSwitch.getAttribute('aria-checked')
        const hrKeyboard = await keyboardEvidence(hrSwitch, { key: 'Enter', verify: async () => (await hrSwitch.getAttribute('aria-checked')) !== hrBefore })
        hrKeyboard.forEach((result, index) => push(`success-keyboard-hr-switch-${index}`, result))
      } else {
        push('success-hr-switch-state', { assertionId: 'surface-state', status: 'fail', measurements: { hrSwitchCount, hrSwitchVisible }, failure: { taxonomy: 'state-usability', message: 'HR switch is not rendered exactly once and visible', expected: 'exactly one visible Solicitud de validación switch', actual: { hrSwitchCount, hrSwitchVisible } } })
      }
      const masterBefore = await master.getAttribute('aria-checked')
      const masterKeyboard = await keyboardEvidence(master, { key: 'Enter', verify: async () => (await master.getAttribute('aria-checked')) !== masterBefore })
      masterKeyboard.forEach((result, index) => push(`success-keyboard-master-${index}`, result))
      expect(strictNetwork.violations()).toEqual([])
      expect(attached.map((result) => result.status)).toEqual(attached.map(() => 'pass'))
    })
  })

  for (const viewport of RESPONSIVE_VIEWPORTS) test.describe(`${viewport.key} save recovery`, () => {
    test.use({ declaredRoutes: { routes: saveRoutes } })
    test('C3 save: exercises the stale-recipient save error, recovery, and successful overwrite', async ({ page, strictNetwork, evidenceSession }) => {
      await openNotifications(page, viewport, 'success')
      const owner = page.locator(OWNER)
      const resolved = await HY04_NOTIFICATIONS.resolve(page)
      const master = resolved.actions.masterToggle
      const save = resolved.actions.save
      const staleRow = owner.getByTestId('recipient-stale-ghost-user')
      const removeStale = owner.getByRole('button', { name: 'Quitar usuario no disponible' })
      const option = resolved.states.recipients.getByRole('option', { name: 'Usuario E2E', exact: true })
      const fieldError = owner.getByText(RECIPIENT_INVALID)
      // Exact: the toast also announces its text through a live-region span that must not count as a second toast.
      const toast = page.getByText(SAVED_TOAST, { exact: true })
      const attached: EvidenceResult[] = []
      const push = (stateId: string, result: EvidenceResult) => { attached.push(result); evidenceSession.attach(record(viewport, stateId, result)) }
      const putBodies = () => strictNetwork.requests().filter((request) => request.method === 'PUT').map((request) => JSON.stringify(request.body))
      push('save-stale-content', await assertSurfaceState({ state: 'success', content: { locator: staleRow, text: 'Usuario no disponible' }, prohibited: [fieldError] }))
      await master.press('Enter') // dirties the form while the stale recipient is still assigned
      for (const [index, result] of (await keyboardEvidence(save, { key: 'Enter', verify: within(fieldError) })).entries()) push(`save-keyboard-${index}`, result)
      push('save-field-error', await assertSurfaceState({ state: 'error', feedback: fieldError, feedbackText: RECIPIENT_INVALID }))
      // Recovery is measured step by step with bounded probes; the second PUT is proven from the network log, never from the configured route count.
      await removeStale.press('Enter')
      push('save-recovery-remove', await assertSurfaceState({ state: 'success', content: { locator: owner.getByText('0 de 1 seleccionados'), text: '0 de 1 seleccionados' }, prohibited: [staleRow] }))
      await option.focus(); await page.keyboard.press(' ')
      const reselected = await within(resolved.states.recipients.locator('[role="option"][aria-selected="true"]', { hasText: 'Usuario E2E' }), 5_000)()
      push('save-recovery-select', reselected
        ? await assertSurfaceState({ state: 'success', content: { locator: owner.getByText('1 de 1 seleccionados'), text: '1 de 1 seleccionados' } })
        : { assertionId: 'surface-state', status: 'fail', measurements: { reselected }, failure: { taxonomy: 'state-usability', message: 'recovery selection did not re-add Usuario E2E through the recipients listbox', expected: 'Usuario E2E option selected', actual: { reselected } } })
      const retryable = reselected && await save.isEnabled()
      if (retryable) {
        await save.press('Enter')
        const toastVisible = await within(toast, 5_000)()
        const puts = putBodies()
        const expectedPuts = [JSON.stringify(putBody(false, ['ghost-user'])), JSON.stringify(putBody(false, ['e2e-user-1']))]
        // The toast may be absent after the bounded probe: measure it directly instead of handing a possibly-absent locator to a waiting assertion.
        const toastText = toastVisible ? (await toast.innerText()).trim() : ''
        const fieldErrorVisible = await fieldError.isVisible()
        const exactPuts = JSON.stringify(puts) === JSON.stringify(expectedPuts)
        const recovered = toastVisible && toastText === SAVED_TOAST && exactPuts && !fieldErrorVisible
        push('save-recovery', recovered
          ? { assertionId: 'surface-state', status: 'pass', measurements: { state: 'success', toastVisible, toastText, putBodies: puts, fieldErrorVisible } }
          : { assertionId: 'surface-state', status: 'fail', measurements: { toastVisible, toastText, putBodies: puts, fieldErrorVisible }, failure: { taxonomy: 'state-usability', message: 'recovery did not complete the 422-then-recovered PUT sequence with a saved toast', expected: { toastVisible: true, toastText: SAVED_TOAST, putBodies: expectedPuts, fieldErrorVisible: false }, actual: { toastVisible, toastText, putBodies: puts, fieldErrorVisible } } })
      } else {
        push('save-recovery', { assertionId: 'surface-state', status: 'fail', measurements: { reselected, retryable }, failure: { taxonomy: 'state-usability', message: 'the rendered product does not permit a retry save after stale-recipient recovery', expected: 'enabled save control after recovery', actual: { reselected, retryable } } })
      }
      expect(strictNetwork.violations()).toEqual([])
      expect(attached.map((result) => result.status)).toEqual(attached.map(() => 'pass'))
    })
  })
})
