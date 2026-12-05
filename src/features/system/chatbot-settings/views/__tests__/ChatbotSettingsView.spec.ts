// ChatbotSettingsView — the routed screen (design 02, direction B «pestañas»). The real composables and
// components run; only the HTTP api, the auth store, the toast and the modal shell are replaced. A memory
// router carries the `?tab=` of the open tab.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import ChatbotSettingsView from '../ChatbotSettingsView.vue'
import {
  defaultsFixture,
  settingsFixture,
} from '../../interfaces/__tests__/chatbot-settings.fixture'
import type { ChatbotApplyResult } from '../../interfaces/chatbot-settings.types'

vi.mock('../../api/chatbotSettings.api', () => ({
  chatbotSettingsApi: { get: vi.fn(), put: vi.fn(), applyToAllBranches: vi.fn() },
}))

const auth = vi.hoisted(() => ({ codes: new Set<string>(), tenantId: 'tenant-1' }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    get currentTenantId() {
      return auth.tenantId
    },
    userCan: (action: string, subject: string) => auth.codes.has(`${action}:${subject}`),
  }),
}))

const toastMock = vi.hoisted(() => ({ add: vi.fn() }))
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => toastMock }
})

vi.mock('@nuxt/ui/runtime/components/Modal.vue', () => ({
  default: {
    name: 'UModal',
    props: ['open', 'title', 'dismissible', 'close', 'ui'],
    emits: ['update:open'],
    template:
      '<div v-if="open" data-testid="u-modal"><h2 data-testid="modal-title">{{ title }}</h2><slot name="body" /><slot name="footer" /></div>',
  },
}))

import { chatbotSettingsApi } from '../../api/chatbotSettings.api'

const api = vi.mocked(chatbotSettingsApi)
const EDITOR = ['read:ChatbotSettings', 'update:ChatbotSettings']
const ADMIN = [...EDITOR, 'update:ChatbotSettingsAllBranches']

const dry: ChatbotApplyResult = {
  dryRun: true,
  source: { tenantId: 't1', version: 3 },
  tenantsApplied: [{ tenantId: 't2', name: 'Sucursal Norte' }],
  tenantsUnchanged: [{ tenantId: 't1', name: 'Sucursal Centro' }],
  tenantsSkipped: [{ tenantId: 't3', name: 'Sucursal Sur', reason: 'NO_PERMISSION' }],
  tenantsFailed: [],
}

function axiosError(status: number, data: Record<string, unknown> = {}) {
  return Object.assign(new Error(`HTTP ${status}`), { response: { status, data } })
}

let router: Router

async function routerAt(tab?: string) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/sistema/atencion-chatbot', name: 'chatbot-settings', component: { template: '<div />' } }],
  })
  await router.push({ path: '/sistema/atencion-chatbot', query: tab ? { tab } : {} })
  await router.isReady()
  return router
}

async function mountView(codes: string[] = EDITOR, settings = settingsFixture(), tab?: string) {
  auth.codes = new Set(codes)
  api.get.mockResolvedValue(settings)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await routerAt(tab)
  const wrapper = mountWithUApp(ChatbotSettingsView, {
    attachTo: document.body,
    global: { plugins: [router, [VueQueryPlugin, { queryClient: client }]] },
  })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof mountView>>

const TAB_IDS = ['hours', 'dates', 'sla', 'extras', 'sched'] as const
const sectionIds = (w: Wrapper) => w.findAll('section.cbs-sec').map((s) => s.attributes('id'))
const bar = (w: Wrapper) => w.find('[data-testid="save-bar"]')
const activeTab = (w: Wrapper) => w.get('[role="tab"][aria-selected="true"]').attributes('id')
async function openTab(w: Wrapper, id: (typeof TAB_IDS)[number]) {
  await w.get(`#tab-${id}`).trigger('click')
  await flushPromises()
}
async function editComplaintClaim(w: Wrapper, minutes: string) {
  await openTab(w, 'sla')
  const input = w.get('#s-COMPLAINT-claim')
  // 30 min is shown in minutes; the typed number is minutes.
  await input.setValue(minutes)
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  auth.tenantId = 'tenant-1'
})

afterEach(() => {
  vi.useRealTimers()
})

describe('states', () => {
  it('without read:ChatbotSettings it shows the forbidden state and never calls the API', async () => {
    const w = await mountView([])
    expect(w.find('[data-testid="settings-forbidden"]').exists()).toBe(true)
    expect(api.get).not.toHaveBeenCalled()
    expect(sectionIds(w)).toEqual([])
  })

  it('shows the skeleton while loading', async () => {
    auth.codes = new Set(EDITOR)
    api.get.mockReturnValue(new Promise(() => undefined))
    await routerAt()
    const w = mountWithUApp(ChatbotSettingsView, {
      global: { plugins: [router, [VueQueryPlugin, { queryClient: new QueryClient() }]] },
    })
    await flushPromises()
    expect(w.find('[data-testid="settings-loading"]').exists()).toBe(true)
  })

  it('a load error shows Reintentar and retries', async () => {
    auth.codes = new Set(EDITOR)
    api.get.mockRejectedValueOnce(axiosError(500))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await routerAt()
    const w = mountWithUApp(ChatbotSettingsView, {
      global: { plugins: [router, [VueQueryPlugin, { queryClient: client }]] },
    })
    await flushPromises()
    expect(w.find('[data-testid="settings-error"]').exists()).toBe(true)

    api.get.mockResolvedValue(settingsFixture())
    await w.get('[data-testid="retry-button"]').trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(w.find('[data-testid="settings-error"]').exists()).toBe(false)
  })
})

describe('layout', () => {
  it('opens on «Horario» with the fixed pickup note, no side index and no checkbox', async () => {
    const w = await mountView()
    expect(sectionIds(w)).toEqual(['sec-hours'])
    expect(w.find('[data-testid="side-index"]').exists()).toBe(false)
    expect(w.get('[data-testid="pickup-note"]').text()).toContain('No cambia el horario de recolección en tienda')
    expect(w.find('input[type="checkbox"]').exists()).toBe(false)
    expect(w.text()).toContain('Atención del chatbot')
  })

  it('marks no section «Aún sin efecto»: scheduling is live in backend and chatbot', async () => {
    const w = await mountView()
    for (const id of TAB_IDS) {
      await openTab(w, id)
      expect(w.get(`[data-testid="section-${id}"]`).text()).not.toContain('Aún sin efecto')
    }
    expect(w.find('[data-testid="pending-badge"]').exists()).toBe(false)
  })

  it('shows no save bar until something changes', async () => {
    const w = await mountView()
    expect(bar(w).exists()).toBe(false)
  })
})

describe('saved by', () => {
  const ANA = { id: 'u1', displayName: 'Ana López' }

  it('shows «Guardado por …» with the time near the header', async () => {
    const w = await mountView(EDITOR, settingsFixture({ updatedBy: ANA, updatedAt: '2026-11-12T16:30:00.000Z' }))
    const text = w.get('[data-testid="saved-by"]').text()
    expect(text).toContain('Guardado por Ana López')
    expect(text).toContain('10:30')
  })

  it('shows nothing when nobody saved (version 0 or null author)', async () => {
    const w = await mountView(EDITOR, defaultsFixture())
    expect(w.find('[data-testid="saved-by"]').exists()).toBe(false)
  })

  it('shows it read-only too, and updates it after a save', async () => {
    const readonly = await mountView(['read:ChatbotSettings'], settingsFixture({ updatedBy: ANA, updatedAt: '2026-11-12T16:30:00.000Z' }))
    expect(readonly.get('[data-testid="saved-by"]').text()).toContain('Ana López')

    api.put.mockResolvedValue({
      ...settingsFixture({ version: 4, updatedBy: { id: 'u2', displayName: 'Luis Pérez' }, updatedAt: '2026-11-12T17:00:00.000Z' }),
      recompute: 'DONE',
    })
    const w = await mountView(EDITOR, settingsFixture({ updatedBy: ANA, updatedAt: '2026-11-12T16:30:00.000Z' }))
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="saved-by"]').text()).toContain('Luis Pérez')
  })
})

describe('closed date reasons', () => {
  it('a typed reason makes the draft dirty and goes in the PUT trimmed, for the present date only', async () => {
    api.put.mockResolvedValue({ ...settingsFixture({ version: 4 }), recompute: 'DONE' })
    const w = await mountView()
    await openTab(w, 'dates')
    await w.get('#r-2026-12-25').setValue('  Navidad ')
    await flushPromises()
    expect(w.find('[data-testid="dirty-count"]').exists()).toBe(true)

    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(api.put.mock.calls[0]![0].closedDateReasons).toEqual({ '2026-12-25': 'Navidad' })
  })

  it('removing a date drops its reason from the PUT', async () => {
    api.put.mockResolvedValue({ ...settingsFixture({ version: 4 }), recompute: 'DONE' })
    const w = await mountView(EDITOR, settingsFixture({ closedDateReasons: { '2026-12-25': 'Navidad', '2027-01-01': 'Año nuevo' } }))
    await openTab(w, 'dates')
    await w.get('[data-testid="date-remove-2026-12-25"]').trigger('click')
    await flushPromises()
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(api.put.mock.calls[0]![0].closedDateReasons).toEqual({ '2027-01-01': 'Año nuevo' })
  })
})

describe('400 fieldErrors', () => {
  it('puts each message on its field, lists them, and focuses the first', async () => {
    api.put.mockRejectedValue(
      axiosError(400, {
        code: 'VALIDATION_ERROR',
        fieldErrors: [
          { path: 'slas[5].resolveMinutes', code: 'RESOLVE_BELOW_CLAIM' },
          { path: 'closedDateReasons["2026-12-25"]', code: 'INVALID_TEXT' },
        ],
      }),
    )
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    const checklist = w.get('[data-testid="error-checklist"]').text()
    expect(checklist).toContain('Queja: resolver')
    expect(checklist).toContain('Motivo de 2026-12-25')
    expect(w.find('[data-testid="notice-validation"]').exists()).toBe(false)
    expect(w.get('[data-testid="save-bar"]').attributes('data-state')).toBe('invalid')
    expect(activeTab(w)).toBe('tab-sla')
    expect(document.activeElement?.id).toBe('s-COMPLAINT-resolve')
    expect(w.get('#tab-sla .cbs-tabs__count').text()).toBe('1')
    expect(w.get('#tab-dates .cbs-tabs__count').text()).toBe('1')

    await openTab(w, 'dates')
    expect(w.get('[data-testid="date-2026-12-25"]').text()).toContain('Escribe solo texto')
  })

  it('unknown paths fall back to the generic message', async () => {
    api.put.mockRejectedValue(
      axiosError(400, { code: 'VALIDATION_ERROR', fieldErrors: [{ path: 'brandNew.thing', code: 'FUTURE_CODE' }] }),
    )
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-testid="notice-validation"]').text()).toContain('El servidor no aceptó algún valor')
    expect(w.find('[data-testid="error-checklist"]').exists()).toBe(false)
  })

  it('TOO_MANY_RANGES lands on its day', async () => {
    api.put.mockRejectedValue(
      axiosError(400, { code: 'VALIDATION_ERROR', fieldErrors: [{ path: 'openingHours.days[3].ranges', code: 'TOO_MANY_RANGES' }] }),
    )
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-testid="error-checklist"]').text()).toContain('Jueves')
    expect(w.get('[data-testid="error-checklist"]').text()).toContain('Máximo 6 horarios por día')
  })
})

describe('dirty state and save', () => {
  it('an edit shows the dirty bar, marks the section and the index; discard restores', async () => {
    const w = await mountView()
    await editComplaintClaim(w, '20')

    expect(bar(w).exists()).toBe(true)
    expect(w.get('[data-testid="dirty-count"]').text()).toBe('1 cambio sin guardar')
    expect(w.get('[data-testid="dirty-sla"]').text()).toBe('Modificado')
    expect(w.get('#tab-sla .cbs-tabs__dot').attributes('aria-label')).toBe('Modificado')
    expect(w.find('#tab-hours .cbs-tabs__dot').exists()).toBe(false)

    await w.get('[data-testid="discard"]').trigger('click')
    await flushPromises()
    expect(bar(w).exists()).toBe(false)
    expect((w.get('#s-COMPLAINT-claim').element as HTMLInputElement).value).toBe('30')
  })

  // CHATBOT-CATALOGO-05: unsaved changes hold the tab close; a route change asks in-app.
  it('holds the tab close only while there are unsaved changes', async () => {
    const w = await mountView()
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(unload()).toBe(false)

    await editComplaintClaim(w, '20')
    expect(unload()).toBe(true)

    await w.get('[data-testid="discard"]').trigger('click')
    await flushPromises()
    expect(unload()).toBe(false)
  })

  it('PUTs the full object with expectedVersion, round-tripping what the screen does not edit', async () => {
    const saved = { ...settingsFixture({ version: 4 }), recompute: 'DONE' as const }
    api.put.mockResolvedValue(saved)
    const w = await mountView()
    await editComplaintClaim(w, '20')

    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(api.put).toHaveBeenCalledTimes(1)
    const body = api.put.mock.calls[0]![0]
    expect(body.expectedVersion).toBe(3)
    expect(body).not.toHaveProperty('version')
    expect(body).not.toHaveProperty('recompute')
    expect(body.slas.find((s) => s.subtype === 'COMPLAINT')!.claimMinutes).toBe(20)
    expect(body.enabledSubtypes).toEqual(['RESTOCK', 'COMPLAINT'])
    expect(body.branchOpeningHours).toEqual(settingsFixture().branchOpeningHours)
    expect(body.windowWarningMinutes).toBe(120)
    expect(body.scheduling).toEqual(settingsFixture().scheduling)
    expect(toastMock.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cambios guardados' }))
  })

  it('after saving, the bar says «Todo guardado» with the new version', async () => {
    api.put.mockResolvedValue({ ...settingsFixture({ version: 4 }), recompute: 'DONE' })
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-testid="save-bar"]').text()).toContain('Todo guardado')
    expect(w.get('[data-testid="save-bar"]').text()).toContain('Versión 4')
  })

  it('recompute FAILED shows the «Guardado; los plazos…» notice and keeps the new version', async () => {
    api.put.mockResolvedValue({ ...settingsFixture({ version: 4 }), recompute: 'FAILED' })
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-testid="notice-failed"]').text()).toContain('se actualizarán más tarde')
  })

  it('an invalid draft is not sent: the checklist and the field error appear', async () => {
    const w = await mountView()
    await openTab(w, 'extras')
    const window = w.get('#cbs-window')
    await window.setValue('30')
    // The unit select of the «ventana» field (the view has one per duration).
    w.findAllComponents({ name: 'DurationField' })
      .find((field) => field.props('id') === 'cbs-window')!
      .getComponent({ name: 'Select' })
      .vm.$emit('update:modelValue', 'min')
    await w.vm.$nextTick()
    await w.get('#cbs-window').setValue('1441')
    await flushPromises()

    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(api.put).not.toHaveBeenCalled()
    expect(w.get('[data-testid="error-checklist"]').text()).toContain('Aviso de ventana')
    expect(w.find('[data-testid="window-error"]').exists()).toBe(true)
    expect(w.get('[data-testid="save-bar"]').attributes('data-state')).toBe('invalid')
    expect(document.activeElement?.id).toBe('cbs-window')
  })

  it('a 500 keeps the draft and offers Reintentar', async () => {
    api.put.mockRejectedValue(axiosError(500))
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(w.find('[data-testid="notice-error"]').exists()).toBe(true)
    expect((w.get('#s-COMPLAINT-claim').element as HTMLInputElement).value).toBe('20')
    expect(w.find('[data-testid="dirty-count"]').exists()).toBe(true)
  })
})

describe('409 VERSION_CONFLICT', () => {
  const theirs = () => {
    const current = settingsFixture({ version: 4 })
    current.closedDates = [...current.closedDates, '2027-01-06']
    return current
  }

  async function conflicted() {
    api.put.mockRejectedValueOnce(axiosError(409, { code: 'VERSION_CONFLICT', current: theirs() }))
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()
    return w
  }

  it('keeps the draft and opens the comparison with «Conservar mis cambios»', async () => {
    const w = await conflicted()
    expect(w.get('[data-testid="conflict-dialog"]').text()).toContain('versión 4')
    expect(w.get('[data-testid="conflict-only-mine"]').text()).toContain('Plazo de queja')
    expect(w.get('[data-testid="conflict-only-theirs"]').text()).toContain('Fechas cerradas')
    expect((w.get('#s-COMPLAINT-claim').element as HTMLInputElement).value).toBe('20')
    expect(api.put).toHaveBeenCalledTimes(1)
  })

  it('«Conservar mis cambios» keeps my edit on top of their version and the next PUT uses their version', async () => {
    const w = await conflicted()
    await w.get('[data-testid="conflict-keep-mine"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="conflict-dialog"]').exists()).toBe(false)
    expect((w.get('#s-COMPLAINT-claim').element as HTMLInputElement).value).toBe('20')
    await openTab(w, 'dates')
    expect(w.findAll('li.cbs-date')).toHaveLength(4)

    api.put.mockResolvedValue({ ...theirs(), version: 5, recompute: 'DONE' })
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()
    const body = api.put.mock.calls[1]![0]
    expect(body.expectedVersion).toBe(4)
    expect(body.closedDates).toContain('2027-01-06')
    expect(body.slas.find((s) => s.subtype === 'COMPLAINT')!.claimMinutes).toBe(20)
  })

  it('the banner names the other person and the time from current, and falls back to «Otra persona»', async () => {
    const named = () => ({
      ...theirs(),
      updatedBy: { id: 'u1', displayName: 'Ana López' },
      updatedAt: '2026-11-12T16:30:00.000Z',
    })
    api.put.mockRejectedValueOnce(axiosError(409, { code: 'VERSION_CONFLICT', current: named() }))
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()
    // close the dialog to see the banner
    w.findComponent({ name: 'ConflictDialog' }).vm.$emit('close')
    await flushPromises()
    expect(w.get('[data-testid="conflict-banner"]').text()).toContain('Ana López guardó cambios a las 10:30')

    const anon = await conflicted()
    anon.findComponent({ name: 'ConflictDialog' }).vm.$emit('close')
    await flushPromises()
    expect(anon.get('[data-testid="conflict-banner"]').text()).toContain('Otra persona guardó cambios antes que tú')
  })

  it('closing the dialog leaves the conflict banner with «Ver cambios»; «Usar la versión 4» drops my edit', async () => {
    const w = await conflicted()
    await w.get('[data-testid="u-modal"] button[data-testid="conflict-use-theirs"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="conflict-banner"]').exists()).toBe(false)
    expect((w.get('#s-COMPLAINT-claim').element as HTMLInputElement).value).toBe('30')
    await openTab(w, 'dates')
    expect(w.findAll('li.cbs-date')).toHaveLength(4)
    expect(bar(w).exists()).toBe(false)
  })
})

describe('version 0 defaults', () => {
  it('shows the defaults banner and a «Guardar configuración» bar; the first save sends expectedVersion 0', async () => {
    api.put.mockResolvedValue({ ...defaultsFixture(), version: 1, recompute: 'DONE' })
    const w = await mountView(EDITOR, defaultsFixture())

    expect(w.get('[data-testid="defaults-banner"]').text()).toContain('versión 0')
    expect(w.get('[data-testid="save"]').text()).toBe('Guardar configuración')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    const body = api.put.mock.calls[0]![0]
    expect(body.expectedVersion).toBe(0)
    expect(body).not.toHaveProperty('branchOpeningHours')
    expect(w.find('[data-testid="defaults-banner"]').exists()).toBe(false)
  })
})

describe('read-only without update:ChatbotSettings', () => {
  it('shows the values, the read-only banner, and no editing control, save bar or apply button in any tab', async () => {
    const w = await mountView(['read:ChatbotSettings'])

    expect(w.find('[data-testid="readonly-banner"]').exists()).toBe(true)
    expect(w.get('[data-testid="ranges-WEDNESDAY"]').text()).toBe('09:00 – 14:00 · 16:00 – 19:00')
    expect(w.find('[data-testid="settings-summary"]').exists()).toBe(true)
    for (const id of TAB_IDS) {
      await openTab(w, id)
      expect(activeTab(w)).toBe(`tab-${id}`)
      expect(w.find(`[data-testid="section-${id}"]`).exists()).toBe(true)
      expect(w.find('[role="tabpanel"] input').exists(), id).toBe(false)
      expect(w.find('[role="tabpanel"] select:not([aria-hidden="true"])').exists(), id).toBe(false)
      expect(w.find('[role="tabpanel"] [role="combobox"]').exists(), id).toBe(false)
      expect(w.find('[role="tabpanel"] textarea').exists(), id).toBe(false)
      expect(w.find('[data-testid="save-bar"]').exists()).toBe(false)
      if (id === 'sla') expect(w.get('[data-testid="RESTOCK-claimMinutes-readonly"]').text()).toBe('1 h')
    }
    expect(w.find('input').exists()).toBe(false)
    expect(w.find('[data-testid="apply-open"]').exists()).toBe(false)
  })
})

describe('apply to all branches', () => {
  it('the button is gated by update:ChatbotSettingsAllBranches', async () => {
    expect((await mountView(EDITOR)).find('[data-testid="apply-open"]').exists()).toBe(false)
    expect((await mountView(ADMIN)).find('[data-testid="apply-open"]').exists()).toBe(true)
  })

  it('clean draft: dry run with expectedVersion, branch list with skipped reasons, confirm, per-branch result', async () => {
    api.applyToAllBranches.mockResolvedValueOnce(dry)
    const w = await mountView(ADMIN)
    await w.get('[data-testid="apply-open"]').trigger('click')
    await flushPromises()

    expect(api.applyToAllBranches).toHaveBeenCalledWith({ dryRun: true, expectedVersion: 3 })
    expect(w.get('[data-testid="branches-applied"]').text()).toContain('Sucursal Norte')
    expect(w.get('[data-testid="branches-skipped"]').text()).toContain('No tienes permiso para aplicar ahí')
    expect(w.find('[data-testid="apply-dialog"]').text()).toContain('Solo se incluyen las sucursales donde tienes membresía')

    api.applyToAllBranches.mockResolvedValueOnce({
      ...dry,
      dryRun: false,
      tenantsApplied: [{ tenantId: 't2', name: 'Sucursal Norte', recompute: 'FAILED' }],
      tenantsFailed: [{ tenantId: 't4', name: 'Sucursal Poniente' }],
    })
    await w.get('[data-testid="apply-confirm"]').trigger('click')
    await flushPromises()

    expect(api.applyToAllBranches).toHaveBeenLastCalledWith({ expectedVersion: 3 })
    expect(w.get('[data-testid="modal-title"]').text()).toBe('Se aplicó en algunas sucursales')
    expect(w.get('[data-testid="branches-failed"]').text()).toContain('Sucursal Poniente')
    expect(w.get('[data-testid="branches-applied"]').text()).toContain('se actualizarán más tarde')

    await w.get('[data-testid="apply-done"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="apply-dialog"]').exists()).toBe(false)
  })

  it('with unsaved changes it saves first, then dry-runs with the NEW version', async () => {
    api.put.mockResolvedValue({ ...settingsFixture({ version: 4 }), recompute: 'DONE' })
    api.applyToAllBranches.mockResolvedValueOnce({ ...dry, source: { tenantId: 't1', version: 4 } })
    const w = await mountView(ADMIN)
    await editComplaintClaim(w, '20')

    await w.get('[data-testid="apply-open"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="modal-title"]').text()).toBe('Guardar y revisar')
    expect(api.applyToAllBranches).not.toHaveBeenCalled()

    await w.get('[data-testid="apply-save-first"]').trigger('click')
    await flushPromises()

    expect(api.put).toHaveBeenCalledTimes(1)
    expect(api.applyToAllBranches).toHaveBeenCalledWith({ dryRun: true, expectedVersion: 4 })
    expect(w.get('[data-testid="modal-title"]').text()).toBe('Aplicar a 1 sucursal')
  })

  it('read + apply-all without update:ChatbotSettings on a version 0 branch: an explicit message, nothing is sent', async () => {
    const w = await mountView(['read:ChatbotSettings', 'update:ChatbotSettingsAllBranches'], defaultsFixture())
    await w.get('[data-testid="apply-open"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-testid="modal-title"]').text()).toBe('Primero hay que guardar la configuración')
    expect(w.get('[data-testid="apply-blocked"]').text()).toContain('alguien con permiso para editar')
    expect(api.put).not.toHaveBeenCalled()
    expect(api.applyToAllBranches).not.toHaveBeenCalled()
    await w.get('[data-testid="apply-close"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="apply-dialog"]').exists()).toBe(false)
  })

  it('a 409 on the dry run without «current» asks to review again', async () => {
    api.applyToAllBranches.mockRejectedValueOnce(axiosError(409, { code: 'VERSION_CONFLICT' }))
    const w = await mountView(ADMIN)
    await w.get('[data-testid="apply-open"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-testid="modal-title"]').text()).toBe('La configuración cambió')
    expect(w.get('[data-testid="apply-retry"]').text()).toBe('Volver a revisar')

    api.get.mockResolvedValue(settingsFixture({ version: 4 }))
    api.applyToAllBranches.mockResolvedValueOnce({ ...dry, source: { tenantId: 't1', version: 4 } })
    await w.get('[data-testid="apply-retry"]').trigger('click')
    await flushPromises()
    expect(api.applyToAllBranches).toHaveBeenLastCalledWith({ dryRun: true, expectedVersion: 4 })
  })
})

describe('tabs', () => {
  it('lists the five tabs in order with their labels as a WAI-ARIA tablist controlling one panel', async () => {
    const w = await mountView()
    const tabs = w.findAll('[role="tablist"] [role="tab"]')
    expect(tabs.map((t) => t.text())).toEqual(['Horario', 'Fechas cerradas', 'Plazos', 'Ventana y plantilla', 'Agendadas'])
    expect(tabs.map((t) => t.attributes('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false'])
    const panel = w.get('[role="tabpanel"]')
    expect(tabs.every((t) => t.attributes('aria-controls') === panel.attributes('id'))).toBe(true)
    expect(panel.attributes('aria-labelledby')).toBe('tab-hours')
  })

  it('renders only the active panel; a click or the arrow keys switch it', async () => {
    const w = await mountView()
    await openTab(w, 'sla')
    expect(sectionIds(w)).toEqual(['sec-sla'])
    expect(w.find('#s-COMPLAINT-claim').exists()).toBe(true)
    expect(w.find('[data-testid="pickup-note"]').exists()).toBe(false)
    expect(w.get('[role="tabpanel"]').attributes('aria-labelledby')).toBe('tab-sla')

    await w.get('#tab-sla').trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(activeTab(w)).toBe('tab-extras')
    expect(sectionIds(w)).toEqual(['sec-extras'])
    expect(document.activeElement?.id).toBe('tab-extras')
  })

  it('the save bar stays across tabs and one PUT carries the edits of every tab', async () => {
    api.put.mockResolvedValue({ ...settingsFixture({ version: 4 }), recompute: 'DONE' })
    const w = await mountView()
    await editComplaintClaim(w, '20')
    await openTab(w, 'dates')
    expect(bar(w).exists()).toBe(true)
    await w.get('#r-2026-12-25').setValue('Navidad')
    await openTab(w, 'sched')
    expect(w.get('[data-testid="dirty-count"]').text()).toBe('2 cambios sin guardar')
    expect(w.find('#tab-sla .cbs-tabs__dot').exists()).toBe(true)
    expect(w.find('#tab-dates .cbs-tabs__dot').exists()).toBe(true)

    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()
    expect(api.put).toHaveBeenCalledTimes(1)
    const body = api.put.mock.calls[0]![0]
    expect(body.slas.find((s) => s.subtype === 'COMPLAINT')!.claimMinutes).toBe(20)
    expect(body.closedDateReasons).toEqual({ '2026-12-25': 'Navidad' })
  })

  it('error counts show only after a refused save; «Guardar» jumps to the first tab with an error and focuses its field', async () => {
    const w = await mountView()
    await openTab(w, 'sched')
    await w.get('#cbs-slot').setValue('1')
    await openTab(w, 'extras')
    await w.get('#cbs-start-timeout').setValue('5')
    await openTab(w, 'hours')
    await flushPromises()
    expect(w.find('.cbs-tabs__count').exists()).toBe(false)
    expect(w.find('#tab-sched .cbs-tabs__dot').exists()).toBe(true)

    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()

    expect(api.put).not.toHaveBeenCalled()
    expect(w.get('#tab-extras .cbs-tabs__count').text()).toBe('1')
    expect(w.get('#tab-sched .cbs-tabs__count').text()).toBe('1')
    expect(w.get('#tab-sched .cbs-tabs__count').attributes('aria-label')).toBe('1 campo por corregir')
    expect(activeTab(w)).toBe('tab-extras')
    expect(document.activeElement?.id).toBe('cbs-start-timeout')
    expect(router.currentRoute.value.query.tab).toBe('ventana')
  })

  it('a link of the error list switches to the tab of its field before focusing it', async () => {
    const w = await mountView()
    await openTab(w, 'sched')
    await w.get('#cbs-slot').setValue('1')
    await openTab(w, 'extras')
    await w.get('#cbs-start-timeout').setValue('5')
    await w.get('[data-testid="save"]').trigger('click')
    await flushPromises()
    expect(activeTab(w)).toBe('tab-extras')

    const link = w.findAll('[data-testid="error-checklist"] a').find((a) => a.attributes('href') === '#cbs-slot')!
    await link.trigger('click')
    await flushPromises()
    expect(activeTab(w)).toBe('tab-sched')
    expect(document.activeElement?.id).toBe('cbs-slot')
  })

  it('keeps the open tab in ?tab=: read on load, written on switch, followed on back; unknown is «Horario»', async () => {
    const w = await mountView(EDITOR, settingsFixture(), 'plazos')
    expect(activeTab(w)).toBe('tab-sla')
    expect(sectionIds(w)).toEqual(['sec-sla'])

    await openTab(w, 'dates')
    expect(router.currentRoute.value.query.tab).toBe('fechas')
    await openTab(w, 'sched')
    expect(router.currentRoute.value.query.tab).toBe('agendadas')

    await router.replace({ query: { tab: 'ventana' } })
    await flushPromises()
    expect(activeTab(w)).toBe('tab-extras')

    const unknown = await mountView(EDITOR, settingsFixture(), 'nope')
    expect(activeTab(unknown)).toBe('tab-hours')
  })
})

describe('summary beside the hours', () => {
  // Thursday 12 Nov 2026, 11:05 in Mexico City.
  const THU_1105 = new Date('2026-11-12T17:05:00.000Z')
  const useClock = (at: Date) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at)
  }

  it('says open now with the closing time, the next closed date and the weekly hours', async () => {
    useClock(THU_1105)
    const w = await mountView()
    const summary = w.get('[data-testid="settings-summary"]')
    expect(summary.text()).toContain('Resumen')
    expect(w.get('[data-testid="summary-now"]').text()).toContain('Abierto ahora')
    expect(w.get('[data-testid="summary-now"]').text()).toContain('Hoy cierra a las 19:00')
    expect(w.get('[data-testid="summary-now"]').text()).toContain('jue 12 nov, 11:05')
    expect(w.get('[data-testid="summary-next-closed"]').text()).toContain('vie 25 dic 2026')
    expect(w.get('[data-testid="summary-next-closed"]').text()).toContain('Próxima fecha cerrada, en 43 días')
    expect(w.get('[data-testid="summary-week"]').text()).toContain('53 h por semana')
    expect(summary.text()).not.toContain('Cálculo local')
  })

  it('says closed now on a closed date, and follows draft edits', async () => {
    useClock(THU_1105)
    const w = await mountView(EDITOR, settingsFixture({ closedDates: ['2026-11-12'] }))
    expect(w.get('[data-testid="summary-now"]').text()).toContain('Cerrado ahora')
    expect(w.get('[data-testid="summary-next-closed"]').text()).toContain('hoy')

    await openTab(w, 'dates')
    await w.get('[data-testid="date-remove-2026-11-12"]').trigger('click')
    await openTab(w, 'hours')
    expect(w.get('[data-testid="summary-now"]').text()).toContain('Abierto ahora')
    expect(w.get('[data-testid="summary-next-closed"]').text()).toContain('Sin fechas próximas')
  })

  it('is closed outside the hours and only lives in the «Horario» tab', async () => {
    useClock(new Date('2026-11-12T02:00:00.000Z')) // Wednesday 20:00 in Mexico City
    const w = await mountView()
    expect(w.get('[data-testid="summary-now"]').text()).toContain('Cerrado ahora')
    expect(w.get('[data-testid="summary-now"]').text()).toContain('Los plazos están en pausa')
    await openTab(w, 'sla')
    expect(w.find('[data-testid="settings-summary"]').exists()).toBe(false)
  })
})

describe('tenant switch', () => {
  it('reads the settings under another tenant key instead of reusing the previous branch', async () => {
    await mountView()
    expect(api.get).toHaveBeenCalledTimes(1)
    auth.tenantId = 'tenant-2'
    await mountView()
    expect(api.get).toHaveBeenCalledTimes(2)
  })
})

