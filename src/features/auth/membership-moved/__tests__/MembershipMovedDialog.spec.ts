/**
 * S7 (board 07 states 1–2; backend decision 2026-12-15): the notice has no way out but forward. It
 * switches with `POST /auth/refresh { refreshToken, targetTenantId }` (works with an expired access
 * token too), a failure offers «Reintentar» or «Cerrar sesión», and a move to nowhere sends to login.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import MembershipMovedDialog from '../MembershipMovedDialog.vue'
import { authApi } from '../../api/auth.api'
import { authStorage } from '../../services/auth-storage'

vi.mock('../../api/auth.api', () => ({ authApi: { switchTenant: vi.fn(), refreshToTenant: vi.fn() } }))
vi.mock('../../services/auth-storage', () => ({ authStorage: { getRefreshToken: vi.fn(() => 'refresh-centro') } }))
const replace = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ replace }),
}))
vi.mock('@/app/composables/useSessionExpiry', () => ({ markVoluntaryLogout: () => () => undefined }))
const store = vi.hoisted(() => ({
  currentTenantId: 'centro',
  currentTenant: { id: 'centro', name: 'Sucursal Centro' },
  memberships: [{ id: 'centro', name: 'Sucursal Centro' }],
  setSessionFromTokens: vi.fn(),
  fetchMe: vi.fn(async () => null),
  logout: vi.fn(async () => undefined),
}))
vi.mock('../../stores/useAuthStore', () => ({ useAuthStore: () => store }))

const info = { tenantId: 'norte', tenantName: 'Sucursal Norte', roleNames: ['Cajero'], movedAt: null, movedByName: 'Laura Méndez' }
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

describe('MembershipMovedDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('says where they were moved, with no close button, and switches through the refresh with the target branch', async () => {
    vi.mocked(authApi.refreshToTenant).mockRejectedValueOnce({ response: { status: 403, data: { code: 'TENANT_ACCESS_DENIED' } } })
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    await flushPromises()

    expect(document.body.textContent).toContain('Te movieron a Sucursal Norte')
    expect(document.body.textContent).toContain('Laura Méndez te movió. Desde ahora trabajas en Norte.')
    expect(document.querySelector('[aria-label="Cerrar"], [aria-label="Close"]')).toBeNull()
    expect(q('membership-moved-continue')!.textContent).toContain('Continuar en Sucursal Norte')

    q('membership-moved-continue')!.click()
    await flushPromises()

    expect(authApi.refreshToTenant).toHaveBeenCalledWith('refresh-centro', 'norte')
    expect(authApi.switchTenant).not.toHaveBeenCalled()
    expect(q('membership-moved-failed')?.textContent).toContain('No pudimos llevarte a Norte')
    expect(q('membership-moved-continue')?.textContent).toContain('Reintentar')
    expect(q('membership-moved-logout')?.textContent).toContain('Cerrar sesión')
    expect(store.setSessionFromTokens).not.toHaveBeenCalled()
  })

  it('applies the tokens of the target branch on success', async () => {
    vi.mocked(authApi.refreshToTenant).mockResolvedValueOnce({ accessToken: 'a-norte', refreshToken: 'r-norte' })
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    await flushPromises()

    q('membership-moved-continue')!.click()
    await flushPromises()

    expect(store.setSessionFromTokens).toHaveBeenCalledWith('a-norte', 'r-norte')
    vi.unstubAllGlobals()
  })

  it('a move to nowhere (movedTo: null) says so and only offers going to log in', async () => {
    mountWithUApp(MembershipMovedDialog, { props: { info: { ...info, tenantId: null, tenantName: null, roleNames: [] } }, attachTo: document.body })
    await flushPromises()

    expect(document.body.textContent).toContain('Ya no estás en ninguna sucursal')
    expect(q('membership-moved-continue')).toBeNull()

    q('membership-moved-login')!.click()
    await flushPromises()

    expect(store.logout).toHaveBeenCalledOnce()
    expect(replace).toHaveBeenCalledWith({ path: '/login', query: { notice: 'sin-sucursal' } })
    expect(authApi.refreshToTenant).not.toHaveBeenCalled()
  })
})
