/**
 * T15 (AUTH-RRHH-22 follow-up): the zones screens' explicit logout is a voluntary one, like the
 * account menu: it lands on a plain /login (no redirect, no «sesión expiró» notice), and once it
 * finishes a real expiry behaves as usual again.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import {
  clearSessionNotice,
  handleSessionExpired,
  useSessionNotice,
} from '@/app/composables/useSessionExpiry'

const auth = vi.hoisted(() => ({
  accessToken: 'token' as string | null,
  clearSession: vi.fn(),
  logout: vi.fn<() => Promise<void>>(),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const { useSessionLogout } = await import('../useSessionLogout')

function makeRouter() {
  const page = { render: () => h('div') }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: page },
      { path: '/sistema/envios', component: page },
    ],
  })
}

async function setup() {
  const router = makeRouter()
  await router.push('/sistema/envios?tab=zonas')
  let logout!: () => Promise<void>
  mount(defineComponent({ setup: () => { logout = useSessionLogout(); return () => h('div') } }), {
    global: { plugins: [router] },
  })
  return { router, logout }
}

afterEach(() => {
  clearSessionNotice()
  auth.accessToken = 'token'
  auth.logout.mockReset()
})

describe('useSessionLogout', () => {
  it('lands on a plain /login with no redirect query', async () => {
    auth.logout.mockResolvedValue()
    const { router, logout } = await setup()
    await logout()
    expect(auth.logout).toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('marks the logout as voluntary: an expiry event during it shows no notice and does not navigate', async () => {
    let routerRef!: Router
    auth.logout.mockImplementation(async () => {
      handleSessionExpired({ router: routerRef, authStore: auth })
    })
    const { router, logout } = await setup()
    routerRef = router
    await logout()
    await router.isReady()
    expect(useSessionNotice().value).toBeNull()
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })

  it('releases the mark afterwards, so a later expiry shows the notice again', async () => {
    auth.logout.mockResolvedValue()
    const { router, logout } = await setup()
    await logout()
    await router.push('/sistema/envios')
    handleSessionExpired({ router, authStore: auth })
    expect(useSessionNotice().value).not.toBeNull()
  })

  it('releases the mark even when the logout call fails', async () => {
    auth.logout.mockRejectedValue(new Error('network'))
    const { router, logout } = await setup()
    await expect(logout()).rejects.toThrow()
    await router.push('/sistema/envios')
    handleSessionExpired({ router, authStore: auth })
    expect(useSessionNotice().value).not.toBeNull()
  })
})
