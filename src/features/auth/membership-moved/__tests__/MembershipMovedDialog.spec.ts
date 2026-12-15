/** S7 (board 07 states 1–2): the notice has no way out but forward, and a failure offers retry or logout. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import MembershipMovedDialog from '../MembershipMovedDialog.vue'
import { authApi } from '../../api/auth.api'

vi.mock('../../api/auth.api', () => ({ authApi: { switchTenant: vi.fn() } }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ replace: vi.fn(async () => undefined) }),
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

const info = { tenantId: 'norte', tenantName: 'Sucursal Norte', movedAt: null, movedByName: 'Laura Méndez' }

describe('MembershipMovedDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('says where they were moved, with no close button, and continues to the destination', async () => {
    vi.mocked(authApi.switchTenant).mockRejectedValueOnce(new Error('Network Error'))
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    await flushPromises()

    expect(document.body.textContent).toContain('Te movieron a Sucursal Norte')
    expect(document.body.textContent).toContain('Laura Méndez te movió. Desde ahora trabajas en Norte.')
    expect(document.querySelector('[aria-label="Cerrar"], [aria-label="Close"]')).toBeNull()
    const button = document.querySelector<HTMLButtonElement>('[data-testid="membership-moved-continue"]')!
    expect(button.textContent).toContain('Continuar en Sucursal Norte')

    button.click()
    await flushPromises()

    expect(authApi.switchTenant).toHaveBeenCalledWith({ tenantId: 'norte' })
    expect(document.querySelector('[data-testid="membership-moved-failed"]')?.textContent).toContain('No pudimos llevarte a Norte')
    expect(document.querySelector('[data-testid="membership-moved-continue"]')?.textContent).toContain('Reintentar')
    expect(document.querySelector('[data-testid="membership-moved-logout"]')?.textContent).toContain('Cerrar sesión')
    expect(store.setSessionFromTokens).not.toHaveBeenCalled()
  })
})
