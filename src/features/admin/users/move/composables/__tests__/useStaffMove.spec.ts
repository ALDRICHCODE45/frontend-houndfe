/** ODD move-user-customer T3 (S2, S3; doc 80 §3.1–3.2): the state of the panel. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { staffMoveApi } from '../../api/staffMove.api'
import { useStaffMove } from '../useStaffMove'
import type { StaffMoveEligibility, StaffMovePreview } from '../../interfaces/staff-move.types'

vi.mock('../../api/staffMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/staffMove.api')>()
  return { ...actual, staffMoveApi: { eligibility: vi.fn(), preview: vi.fn() } }
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'centro', user: { id: 'me' }, memberships: [{ id: 'centro', name: 'Sucursal Centro' }] }),
}))

const api = vi.mocked(staffMoveApi)

const ELIGIBLE: StaffMoveEligibility = {
  canMove: true,
  user: { id: 'u1', name: 'Diego', email: null },
  originRoles: [{ id: 'o1', name: 'Cajero' }],
  otherBranches: [],
  blockers: [],
  targets: [
    { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, isMemberAlready: false, blockers: [] },
    { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: false, isMemberAlready: false, blockers: [{ code: 'NO_PERMISSION', message: null, cashSessionId: null, branchNames: [] }] },
  ],
}

function preview(keepOrigin: boolean, expiresInMs = 10 * 60_000): StaffMovePreview {
  return {
    token: `tok-${keepOrigin}`,
    expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    keepOrigin,
    targetRoles: [{ id: 'r1', name: 'Cajero', grantable: true, reason: null }],
    currentTargetRoleIds: [],
    openWork: [
      { kind: 'DRAFT_SALE', label: 'Borradores', items: [], candidates: [] },
      { kind: 'QUOTATION', label: 'Cotizaciones', items: [], candidates: [] },
      { kind: 'DELIVERY_ROUTE', label: 'Rutas', items: [], candidates: [] },
      { kind: 'CHATBOT_REQUEST', label: 'Bot', items: [], candidates: [] },
    ],
    warnings: [],
  }
}

function host(open = ref(true)) {
  let state!: ReturnType<typeof useStaffMove>
  const Host = defineComponent({
    setup() {
      state = useStaffMove(ref('u1'), open)
      return () => null
    },
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return { state: () => state, open }
}

describe('useStaffMove', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.eligibility.mockResolvedValue(ELIGIBLE)
    api.preview.mockImplementation(async (_id, body) => preview(body.keepOrigin))
  })
  afterEach(() => vi.useRealTimers())

  it('«Sale de Centro» comes chosen, the only movable branch is chosen by itself, and roles come empty (S2, S3)', async () => {
    const { state } = host()
    await flushPromises()

    expect(state().keepOrigin.value).toBe(false)
    expect(state().targetTenantId.value).toBe('norte')
    expect(api.preview).toHaveBeenCalledWith('u1', { targetTenantId: 'norte', keepOrigin: false })
    expect(state().choices.value.roleIds).toEqual([])
  })

  it('«Se queda en las dos» asks a new preview and keeps the roles and the reason', async () => {
    const { state } = host()
    await flushPromises()
    state().setRoles(['r1'])
    state().reason.value = 'Alta por error'

    state().keepOrigin.value = true
    await flushPromises()

    expect(api.preview).toHaveBeenLastCalledWith('u1', { targetTenantId: 'norte', keepOrigin: true })
    expect(state().preview.value?.token).toBe('tok-true')
    expect(state().choices.value.roleIds).toEqual(['r1'])
    expect(state().reason.value).toBe('Alta por error')
  })

  it('no preview is asked while the person has blockers', async () => {
    api.eligibility.mockResolvedValueOnce({ ...ELIGIBLE, canMove: false, blockers: [{ code: 'OPEN_TILL', message: null, cashSessionId: 'c', branchNames: [] }] })
    const { state } = host()
    await flushPromises()

    expect(state().personBlockers.value).toHaveLength(1)
    expect(api.preview).not.toHaveBeenCalled()
  })

  it('the preview expires at expiresAt', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.preview.mockImplementation(async (_id, body) => preview(body.keepOrigin, 1_000))
    const { state } = host()
    await flushPromises()
    expect(state().expired.value).toBe(false)

    vi.advanceTimersByTime(1_500)
    await flushPromises()

    expect(state().expired.value).toBe(true)
  })

  it('closing forgets the reason and the choices', async () => {
    const { state, open } = host()
    await flushPromises()
    state().reason.value = 'x'
    state().setRoles(['r1'])

    open.value = false
    await flushPromises()

    expect(state().reason.value).toBe('')
    expect(state().choices.value.roleIds).toEqual([])
  })
})
