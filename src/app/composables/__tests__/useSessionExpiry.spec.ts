import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import {
  BRANCH_ACCESS_LOST_NOTICE,
  SESSION_EXPIRED_NOTICE,
  clearSessionNotice,
  handleSessionExpired,
  markVoluntaryLogout,
  safeReturnPath,
  useSessionNotice,
} from '../useSessionExpiry'
import { emitSessionExpired } from '@/features/auth/services/session-events'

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

/**
 * SMOKE-02 (handoff 51 §9): a refresh that returns no permissions for the branch means the
 * person was removed from it. They go to pick another branch, or to the login when they have
 * none left, with a Spanish notice — once, without loops.
 */
describe('handleSessionExpired — branch access lost', () => {
  beforeEach(() => {
    clearSessionNotice()
    emitSessionExpired('branch-access-lost')
  })

  function branchRouter() {
    return createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/login', component: { render: () => null } },
        { path: '/select-tenant', name: 'select-tenant', component: { render: () => null } },
        { path: '/:pathMatch(.*)*', component: { render: () => null } },
      ],
    })
  }

  async function lostAt(path: string) {
    const router = branchRouter()
    await router.push(path)
    await router.isReady()
    return router
  }

  function lostStore(memberships: Array<{ id: string }>) {
    return { accessToken: 'token', clearSession: vi.fn(), branchAccessLost: true, memberships }
  }

  it('sends the person to choose another branch, keeping the session', async () => {
    const router = await lostAt('/pos/products')
    const authStore = lostStore([{ id: 'tenant-norte' }])

    handleSessionExpired({ router, authStore })
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/select-tenant'))

    expect(router.currentRoute.value.query).toEqual({ acceso: 'perdido' })
    expect(authStore.clearSession).not.toHaveBeenCalled()
    expect(useSessionNotice().value).toBeNull()
  })

  it('ends the session and says why on the login when no other branch is left', async () => {
    const router = await lostAt('/pos/products')
    const authStore = lostStore([])

    handleSessionExpired({ router, authStore })
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/login'))

    expect(authStore.clearSession).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(useSessionNotice().value).toBe(BRANCH_ACCESS_LOST_NOTICE)
    expect(BRANCH_ACCESS_LOST_NOTICE).toBe('Ya no tienes acceso a esta sucursal.')
  })

  it('does not navigate again when the person is already choosing a branch', async () => {
    const router = await lostAt('/select-tenant?acceso=perdido')
    const replace = vi.spyOn(router, 'replace')

    handleSessionExpired({ router, authStore: lostStore([{ id: 'tenant-norte' }]) })

    expect(replace).not.toHaveBeenCalled()
  })

  it('a real expiry after the loss still lands on the login as an expired session', async () => {
    const router = await lostAt('/select-tenant?acceso=perdido')
    const authStore = lostStore([{ id: 'tenant-norte' }])
    emitSessionExpired('refresh-failed')

    handleSessionExpired({ router, authStore })
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/login'))

    expect(authStore.clearSession).toHaveBeenCalledOnce()
    expect(useSessionNotice().value).toBe(SESSION_EXPIRED_NOTICE)
  })

  it('stays silent while a voluntary logout runs', async () => {
    const router = await lostAt('/pos/products')
    const replace = vi.spyOn(router, 'replace')
    const done = markVoluntaryLogout()

    handleSessionExpired({ router, authStore: lostStore([]) })
    done()

    expect(replace).not.toHaveBeenCalled()
    expect(useSessionNotice().value).toBeNull()
  })
})
