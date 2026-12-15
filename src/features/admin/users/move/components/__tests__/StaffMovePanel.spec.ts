/**
 * ODD move-user-customer T3 (S2–S4, S11; doc 80 §3; boards 01, 03, 04, 08): the «Mover a otra
 * sucursal» panel — blockers in words, nothing preselected, required route, one click = one POST,
 * refusals in words.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import StaffMovePanel from '../StaffMovePanel.vue'
import HfCombobox, { type HfComboboxItem } from '@/core/shared/components/form/HfCombobox.vue'
import { staffMoveApi, StaffMoveRequestError } from '../../api/staffMove.api'
import type { StaffMoveEligibility, StaffMovePreview } from '../../interfaces/staff-move.types'

vi.mock('../../api/staffMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/staffMove.api')>()
  return { ...actual, staffMoveApi: { eligibility: vi.fn(), preview: vi.fn(), move: vi.fn(), moves: vi.fn() } }
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'centro',
    user: { id: 'me' },
    memberships: [
      { id: 'centro', name: 'Sucursal Centro' },
      { id: 'norte', name: 'Sucursal Norte' },
    ],
  }),
}))

const api = vi.mocked(staffMoveApi)
const USER = { id: 'u1', name: 'Diego Ramírez', email: 'diego@prueba.mx', roles: [{ id: 'o1', name: 'Cajero' }] }

const ELIGIBLE: StaffMoveEligibility = {
  canMove: true,
  user: { id: 'u1', name: 'Diego Ramírez', email: 'diego@prueba.mx' },
  originRoles: [{ id: 'o1', name: 'Cajero' }],
  otherBranches: [],
  blockers: [],
  targets: [
    { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, isMemberAlready: false, blockers: [] },
    { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: false, isMemberAlready: false, blockers: [{ code: 'NO_PERMISSION', message: null, cashSessionId: null, branchNames: [] }] },
  ],
}

const PREVIEW: StaffMovePreview = {
  token: 'tok',
  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  keepOrigin: false,
  targetRoles: [
    { id: 'r-caj', name: 'Cajero', grantable: true, reason: null },
    { id: 'r-adm', name: 'Administrador', grantable: false, reason: 'INSUFFICIENT_RANK' },
  ],
  currentTargetRoleIds: [],
  openWork: [
    { kind: 'DRAFT_SALE', label: 'Borradores', items: [{ id: 's1', title: 'Borrador · 3 productos', subtitle: null, updatedAt: null, required: false }], candidates: [{ userId: 'ana', name: 'Ana López' }] },
    { kind: 'QUOTATION', label: 'Cotizaciones', items: [], candidates: [] },
    { kind: 'DELIVERY_ROUTE', label: 'Rutas de reparto', items: [{ id: 'dr1', title: 'Ruta del martes', subtitle: null, updatedAt: null, required: true }], candidates: [{ userId: 'jorge', name: 'Jorge Castillo' }] },
    { kind: 'CHATBOT_REQUEST', label: 'Solicitudes del bot', items: [], candidates: [] },
  ],
  warnings: [{ code: 'LIVE_CHAT_WILL_END', message: 'Diego atiende 1 chat en vivo; se cerrará al moverlo.' }],
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector)
const text = () => document.body.textContent ?? ''

const onMoved = vi.fn()
let current: ReturnType<typeof mountWithUApp> | null = null

/** The «Quién se queda con …» picker of a work group (the design-system combobox, never a native select). */
function workPicker(kind: string) {
  return current!.findAllComponents(HfCombobox).find((picker) => picker.attributes('data-testid') === `staff-move-select-${kind}` || picker.props('id') === `staff-move-sel-${kind}`)!
}

async function mountPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mountWithUApp(StaffMovePanel, {
    props: { open: true, user: USER, onMoved },
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
  })
  await flushPromises()
  current = wrapper
  return wrapper
}

async function fill() {
  const roles = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
  roles.find((row) => row.textContent?.includes('Cajero'))!.click()
  workPicker('DELIVERY_ROUTE').vm.$emit('update:modelValue', 'jorge')
  const reason = q('#staff-move-reason') as HTMLTextAreaElement
  reason.value = 'Lo dimos de alta en Centro por error'
  reason.dispatchEvent(new Event('input'))
  await flushPromises()
}

describe('StaffMovePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(PREVIEW)
  })

  it('shows every person blocker in words and offers «Revisar de nuevo», never a preview', async () => {
    api.eligibility.mockResolvedValueOnce({
      ...ELIGIBLE,
      canMove: false,
      blockers: [
        { code: 'OPEN_TILL', message: null, cashSessionId: 'cs1', branchNames: [] },
        { code: 'CASH_IN_HANDS', message: null, cashSessionId: null, branchNames: [] },
      ],
    })
    await mountPanel()

    expect(text()).toContain('Todavía no se puede mover a Diego')
    expect(text()).toContain('Tiene una caja abierta')
    expect(text()).toContain('Tiene efectivo de reparto en mano')
    expect(q('[data-testid="staff-move-primary"]')?.textContent).toContain('Revisar de nuevo')
    expect(api.preview).not.toHaveBeenCalled()
    expect(text()).not.toContain('OPEN_TILL')
  })

  it('says why a destination cannot be chosen, comes with «Sale de Centro» and no role chosen', async () => {
    await mountPanel()

    expect(text()).toContain('Te falta el permiso «Mover empleados a otra sucursal» en Sur.')
    expect(text()).toContain('Sale de Centro')
    expect(text()).toContain('Se queda en las dos')
    expect(document.querySelectorAll('[role="option"][aria-selected="true"]')).toHaveLength(0)
    expect(text()).toContain('Tiene permisos que tú no tienes en Norte: no puedes darlo.')
    expect(text()).toContain('Diego atiende 1 chat en vivo; se cerrará al moverlo.')
    expect(q('[data-testid="staff-move-primary"]')?.hasAttribute('disabled')).toBe(true)
    expect(text()).toContain('Falta elegir al menos un rol en Norte')
    // Verify: the switch reloads, so only what was saved is kept.
    expect(text()).not.toContain('sin perder lo que estaba haciendo')
    expect(text()).toContain('y pasa a Norte; lo que ya guardó se conserva.')
  })

  it('an active route cannot be left as it is', async () => {
    await mountPanel()
    const keep = (workPicker('DELIVERY_ROUTE').props('items') as readonly HfComboboxItem[]).find((option) => option.label.includes('Dejar como está'))!
    expect(keep.disabled).toBe(true)
    expect(keep.label).toBe('Dejar como está (no se puede: está en curso)')
    expect(workPicker('DELIVERY_ROUTE').props('label')).toBe('Quién se queda con 1 ruta de reparto')
    expect(document.querySelector('[data-testid="staff-move-panel"] select')).toBeNull()
    expect(text()).toContain('hay que reasignarla')
  })

  it('one click = one POST with every decision, then announces the move', async () => {
    let resolveMove!: (value: unknown) => void
    api.move.mockReturnValueOnce(new Promise((resolve) => (resolveMove = resolve)) as never)
    await mountPanel()
    await fill()

    const primary = q('[data-testid="staff-move-primary"]')!
    expect(primary.textContent).toContain('Mover a Sucursal Norte')
    primary.click()
    primary.click()
    await flushPromises()

    expect(api.move).toHaveBeenCalledOnce()
    expect(api.move.mock.calls[0]![1]).toEqual({
      token: 'tok',
      targetTenantId: 'norte',
      keepOrigin: false,
      targetRoleIds: ['r-caj'],
      reason: 'Lo dimos de alta en Centro por error',
      resolutions: [
        { kind: 'DRAFT_SALE', id: 's1', action: 'KEEP' },
        { kind: 'DELIVERY_ROUTE', id: 'dr1', action: 'REASSIGN', toUserId: 'jorge' },
      ],
    })
    expect(text()).toContain('Moviendo a Diego a Norte…')

    resolveMove({ moveId: 'm', fromTenantId: 'centro', toTenantId: 'norte', keepOrigin: false, reassigned: 1, kept: 1, movedAt: 'x' })
    await flushPromises()
    expect(onMoved.mock.calls[0]?.[0]).toMatchObject({ toTenantId: 'norte', reassigned: 1, kept: 1, personName: 'Diego Ramírez', targetName: 'Sucursal Norte' })
  })

  it('a refusal stays in the panel in words and nothing is resent', async () => {
    api.move.mockRejectedValueOnce(new StaffMoveRequestError(409, 'CONFLICT', { changed: ['openWork'] }))
    await mountPanel()
    await fill()

    q('[data-testid="staff-move-primary"]')!.click()
    await flushPromises()

    const failure = q('[data-testid="staff-move-failure"]')!
    expect(failure.textContent).toContain('No se movió nada')
    expect(failure.textContent).toContain('Cambió el trabajo pendiente')
    expect(text()).toContain('Cambió')
    expect(q('[data-testid="staff-move-primary"]')?.textContent).toContain('Revisar de nuevo')
    expect(api.move).toHaveBeenCalledOnce()
  })
})

describe('StaffMovePanel — a server without the feature yet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('a bare 404 says the feature is not available yet, never that the person left', async () => {
    api.eligibility.mockRejectedValueOnce(new StaffMoveRequestError(404, null))
    await mountPanel()
    expect(text()).toContain('Mover empleados todavía no está disponible en el servidor.')
    expect(text()).not.toContain('ya no está en Centro')
  })

  it('a 404 with a code says the person is no longer in the branch', async () => {
    api.eligibility.mockRejectedValueOnce(new StaffMoveRequestError(404, 'USER_NOT_FOUND'))
    await mountPanel()
    expect(text()).toContain('Diego Ramírez ya no está en Centro.')
  })
})

describe('StaffMovePanel — a lost answer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockResolvedValue(PREVIEW)
  })

  it('after the automatic replay is lost too, «Reintentar» sends the identical request', async () => {
    api.move
      .mockRejectedValueOnce(new StaffMoveRequestError(null, null))
      .mockRejectedValueOnce(new StaffMoveRequestError(502, null))
      .mockResolvedValueOnce({ moveId: 'm', fromTenantId: 'centro', toTenantId: 'norte', keepOrigin: false, reassigned: 1, kept: 1, movedAt: 'x' })
    await mountPanel()
    await fill()

    q('[data-testid="staff-move-primary"]')!.click()
    await flushPromises()

    expect(api.move).toHaveBeenCalledTimes(2)
    expect(q('[data-testid="staff-move-failure"]')?.textContent).toContain('No sabemos si se movió')
    const primary = q('[data-testid="staff-move-primary"]')!
    expect(primary.textContent).toContain('Reintentar')

    primary.click()
    await flushPromises()

    expect(api.move).toHaveBeenCalledTimes(3)
    expect(new Set(api.move.mock.calls.map((call) => call[2])).size).toBe(1)
    expect(api.move.mock.calls[2]![1]).toEqual(api.move.mock.calls[0]![1])
    expect(api.moves).not.toHaveBeenCalled()
  })
})

describe('StaffMovePanel — counts and «Resolver»', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    api.eligibility.mockResolvedValue(ELIGIBLE)
  })

  // Live: «1 pendientes · 0 se reasignan».
  it('says «1 pendiente» in the singular', async () => {
    api.preview.mockResolvedValue({ ...PREVIEW, openWork: PREVIEW.openWork.map((group) => (group.kind === 'DELIVERY_ROUTE' ? { ...group, items: [] } : group)) })
    await mountPanel()
    expect(text()).toContain('1 pendiente ·')
    expect(text()).not.toContain('1 pendientes')
    workPicker('DRAFT_SALE').vm.$emit('update:modelValue', 'ana')
    await flushPromises()
    expect(text()).toContain('1 pendiente · 1 se reasigna')
    expect(text()).not.toContain('1 se reasignan')
  })

  // The work pickers are menu buttons (aria-haspopup="listbox"); «Resolver» focuses the one missing.
  it('«Resolver» focuses the picker of the active route', async () => {
    api.preview.mockResolvedValue(PREVIEW)
    await mountPanel()
    const roles = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    roles.find((row) => row.textContent?.includes('Cajero'))!.click()
    const reason = q('#staff-move-reason') as HTMLTextAreaElement
    reason.value = 'Lo dimos de alta en Centro por error'
    reason.dispatchEvent(new Event('input'))
    await flushPromises()

    const resolve = [...document.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Resolver')!
    resolve.click()
    await flushPromises()

    expect(document.activeElement?.id).toBe('staff-move-sel-DELIVERY_ROUTE')
  })
})
