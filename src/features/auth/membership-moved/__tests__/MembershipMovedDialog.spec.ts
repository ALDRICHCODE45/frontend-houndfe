/**
 * S7 (board 07 states 1–2; backend decision 2026-12-15): the notice has no way out but forward. It
 * switches with `POST /auth/refresh { refreshToken, targetTenantId }` (works with an expired access
 * token too), a failure offers «Reintentar» or «Cerrar sesión», and a move to nowhere sends to login.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { reportMembershipMoved, setMembershipMovedHandler, settleMembershipMoved } from '../../services/membership-moved'
import type { MembershipMovedInfo } from '../../services/membership-moved'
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
// Each notice under its own UApp, unmounted from its root after every test.
const roots: VueWrapper[] = []
function mountWithUApp(_component: unknown, options: { props: { info: MembershipMovedInfo }; attachTo?: Element }) {
  const Root = defineComponent({ setup: () => () => h(UApp, null, { default: () => h(MembershipMovedDialog, options.props) }) })
  const wrapper = mount(Root, { attachTo: options.attachTo })
  roots.push(wrapper)
  return wrapper
}
afterEach(() => roots.splice(0).forEach((wrapper) => wrapper.unmount()))

const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

describe('MembershipMovedDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('says where they were moved, with no close button, and switches through the refresh with the target branch', async () => {
    vi.mocked(authApi.refreshToTenant).mockRejectedValueOnce({ response: { status: 403, data: { code: 'TENANT_ACCESS_DENIED' } } })
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    await flushPromises()

    expect(document.body.textContent).toContain('Te movieron a Sucursal Norte')
    expect(document.body.textContent).toContain('Laura Méndez te movió. Desde ahora trabajas en Norte.')
    // Verify: «Continuar» reloads, so nothing unsaved survives; the notice says so.
    expect(document.body.textContent).not.toContain('se queda en tu navegador')
    expect(document.body.textContent).toContain('Lo que ya guardaste se conserva. Los cambios sin guardar en esta pantalla se pierden al continuar.')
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

  // Live: the person was on /403 (no permission left in the old branch); reloading it kept them there.
  it('from /403 it lands on the start page of the new branch instead of reloading /403', async () => {
    vi.mocked(authApi.refreshToTenant).mockResolvedValueOnce({ accessToken: 'a-norte', refreshToken: 'r-norte' })
    const reload = vi.fn()
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, pathname: '/403', reload, assign })
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    await flushPromises()

    q('membership-moved-continue')!.click()
    await flushPromises()

    expect(assign).toHaveBeenCalledWith('/')
    expect(reload).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('a move to nowhere (movedTo: null) says so and only offers going to log in', async () => {
    mountWithUApp(MembershipMovedDialog, { props: { info: { ...info, tenantId: null, tenantName: null, roleNames: [] } }, attachTo: document.body })
    await flushPromises()

    expect(document.body.textContent).toContain('Ya no estás en ninguna sucursal')
    expect(document.body.textContent).toContain('Los cambios sin guardar en esta pantalla se pierden al salir.')
    expect(q('membership-moved-continue')).toBeNull()

    q('membership-moved-login')!.click()
    await flushPromises()

    expect(store.logout).toHaveBeenCalledOnce()
    expect(replace).toHaveBeenCalledWith({ path: '/login', query: { notice: 'sin-sucursal' } })
    expect(authApi.refreshToTenant).not.toHaveBeenCalled()
  })
})

// Live (backend e358d02d): on a page with the auth layout UApp is nested, so the overlay layer
// renders every overlay twice. Only one notice may show.
describe('MembershipMovedDialog — a nested overlay layer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders a single notice when the same overlay is rendered twice', async () => {
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    await flushPromises()

    expect(document.querySelectorAll('[data-testid="membership-moved-continue"]')).toHaveLength(1)
  })
})

describe('MembershipMovedDialog — a newer destination while open (review R4-003)', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => settleMembershipMoved())

  it('shows and switches to the destination reported last', async () => {
    vi.mocked(authApi.refreshToTenant).mockRejectedValueOnce(new Error('Network Error'))
    setMembershipMovedHandler(() => undefined)
    reportMembershipMoved(info)
    mountWithUApp(MembershipMovedDialog, { props: { info }, attachTo: document.body })
    await flushPromises()

    reportMembershipMoved({ ...info, tenantId: 'sur', tenantName: 'Sucursal Sur' })
    await flushPromises()

    expect(document.body.textContent).toContain('Te movieron a Sucursal Sur')
    q('membership-moved-continue')!.click()
    await flushPromises()
    expect(authApi.refreshToTenant).toHaveBeenCalledWith('refresh-centro', 'sur')
    setMembershipMovedHandler(null)
  })
})
