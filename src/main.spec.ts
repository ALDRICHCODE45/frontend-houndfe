import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const app = {
    use: vi.fn(),
    mount: vi.fn(),
  }
  const authStore = {
    hydrateFromStorage: vi.fn(),
    clearSession: vi.fn(),
  }
  const router = {
    currentRoute: {
      value: {
        name: 'public-catalog',
        path: '/catalogo',
        fullPath: '/catalogo',
      },
    },
    isReady: vi.fn(),
    replace: vi.fn(),
  }

  return {
    app,
    authStore,
    createApp: vi.fn(() => app),
    createPinia: vi.fn(() => ({})),
    onSessionExpired: vi.fn(),
    handleSessionExpired: vi.fn(),
    router,
  }
})

vi.mock('vue', () => ({ createApp: mocks.createApp }))
vi.mock('pinia', () => ({ createPinia: mocks.createPinia }))
vi.mock('@tanstack/vue-query', () => ({ VueQueryPlugin: {} }))
vi.mock('@casl/vue', () => ({ abilitiesPlugin: {} }))
vi.mock('@nuxt/ui/vue-plugin', () => ({ default: {} }))
vi.mock('@/core/shared/api/queryClient', () => ({ queryClient: {} }))
vi.mock('@/app/router', () => ({ default: mocks.router }))
vi.mock('@/features/auth/authorization/ability', () => ({ ability: {} }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => mocks.authStore }))
vi.mock('@/features/auth/services/session-events', () => ({ onSessionExpired: mocks.onSessionExpired }))
vi.mock('@/app/composables/useSessionExpiry', () => ({
  handleSessionExpired: mocks.handleSessionExpired,
}))
vi.mock('./App.vue', () => ({ default: {} }))

describe('application bootstrap', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    mocks.app.use.mockReturnValue(mocks.app)
    mocks.router.isReady.mockResolvedValue(undefined)
    mocks.router.replace.mockResolvedValue(undefined)
    mocks.router.currentRoute.value = {
      name: 'public-catalog',
      path: '/catalogo',
      fullPath: '/catalogo',
    }
  })

  it('does not hydrate auth and waits for the initial route before mounting', async () => {
    let resolveRouter!: () => void
    mocks.router.isReady.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveRouter = resolve
      }),
    )

    await import('./main')

    expect(mocks.authStore.hydrateFromStorage).not.toHaveBeenCalled()
    expect(mocks.app.mount).not.toHaveBeenCalled()

    resolveRouter()
    await Promise.resolve()

    expect(mocks.router.isReady).toHaveBeenCalledTimes(1)
    expect(mocks.app.mount).toHaveBeenCalledWith('#app')
  })

  // AUTH-RRHH-16/-22: what an expiry does (notice, return path, catalog, logout echoes)
  // lives in useSessionExpiry and is tested there; main only wires the event to it.
  it('hands every session-expired event to the shared expiry handler', async () => {
    await import('./main')

    const handler = mocks.onSessionExpired.mock.calls[0]?.[0] as (reason: string) => void
    handler('refresh-failed')

    expect(mocks.handleSessionExpired).toHaveBeenCalledTimes(1)
    expect(mocks.handleSessionExpired).toHaveBeenCalledWith({
      router: mocks.router,
      authStore: mocks.authStore,
    })
  })
})
