import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import {
  SESSION_EXPIRED_NOTICE,
  clearSessionNotice,
  handleSessionExpired,
  markVoluntaryLogout,
  safeReturnPath,
  useSessionNotice,
} from '../useSessionExpiry'

/**
 * AUTH-RRHH-16: an expired session lands on /login with its return path and says why.
 * AUTH-RRHH-22: a voluntary logout (and its 401 echoes) never claims an expiry and
 * never carries a return path.
 */

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: { render: () => null } },
      { path: '/catalogo/:slug', name: 'public-catalog', component: { render: () => null } },
      { path: '/forgot-password', name: 'forgot-password', component: { render: () => null } },
      { path: '/reset-password', name: 'reset-password', component: { render: () => null } },
      { path: '/:pathMatch(.*)*', component: { render: () => null } },
    ],
  })
}

async function at(path: string) {
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  return router
}

function store(accessToken: string | null) {
  return { accessToken, clearSession: vi.fn() }
}

describe('handleSessionExpired', () => {
  beforeEach(() => clearSessionNotice())

  it('sends an expired session to /login with the reason and the way back', async () => {
    const router = await at('/admin/colaboradores?tab=2')
    const authStore = store('token')

    handleSessionExpired({ router, authStore })
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/login'))

    expect(authStore.clearSession).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.query).toEqual({ redirect: '/admin/colaboradores?tab=2' })
    expect(useSessionNotice().value).toBe(SESSION_EXPIRED_NOTICE)
  })

  it('neither shows the notice nor navigates while a voluntary logout runs', async () => {
    const router = await at('/admin/colaboradores')
    const replace = vi.spyOn(router, 'replace')
    const done = markVoluntaryLogout()

    handleSessionExpired({ router, authStore: store('token') })
    done()

    expect(replace).not.toHaveBeenCalled()
    expect(useSessionNotice().value).toBeNull()
  })

  it('lands the 401 echo of a finished logout on /login without claiming an expiry', async () => {
    const router = await at('/admin/colaboradores')

    handleSessionExpired({ router, authStore: store(null) })
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/login'))

    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(useSessionNotice().value).toBeNull()
  })

  it('stays on the public catalog and shows nothing', async () => {
    const router = await at('/catalogo/centro')
    const authStore = store('token')

    handleSessionExpired({ router, authStore })
    await Promise.resolve()

    expect(authStore.clearSession).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/catalogo/centro')
    expect(useSessionNotice().value).toBeNull()
  })

  // D23 (verifier L10): a stale stored session failing refresh must not kick the person off
  // the public password recovery screens.
  it.each(['/forgot-password', '/reset-password'])(
    'stays on %s without a notice when a stale session expires',
    async (path) => {
      const router = await at(path)
      const replace = vi.spyOn(router, 'replace')
      const authStore = store('stale-token')

      handleSessionExpired({ router, authStore })

      expect(authStore.clearSession).toHaveBeenCalledOnce()
      expect(replace).not.toHaveBeenCalled()
      expect(useSessionNotice().value).toBeNull()
    },
  )

  it('stays put when the email link opens /reset-password and the guard refresh fails', () => {
    const router = makeRouter()
    router.options.history.replace('/reset-password')
    const replace = vi.spyOn(router, 'replace')

    handleSessionExpired({ router, authStore: store('stale-token') })

    expect(replace).not.toHaveBeenCalled()
    expect(useSessionNotice().value).toBeNull()
  })

  it('still sends a first navigation to any other screen to /login', () => {
    const router = makeRouter()
    router.options.history.replace('/admin/colaboradores')
    const replace = vi.spyOn(router, 'replace')

    handleSessionExpired({ router, authStore: store('stale-token') })

    expect(replace).toHaveBeenCalled()
  })

  it('does not navigate again when the session expires on the login screen', async () => {
    const router = await at('/login')
    const replace = vi.spyOn(router, 'replace')

    handleSessionExpired({ router, authStore: store('token') })

    expect(replace).not.toHaveBeenCalled()
  })
})

describe('safeReturnPath', () => {
  it.each([
    ['/pos/ventas?estado=abierta#x', '/pos/ventas?estado=abierta#x'],
    ['/login?redirect=/pos', null],
    ['/login', null],
    ['/', null],
    ['//evil.example/path', null],
    ['/\\evil.example', null],
    ['https://evil.example', null],
  ])('%s → %s', (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected)
  })
})
