// router.passwordRecovery.spec.ts — D23 (handoff 51 §2–§3): /forgot-password and
// /reset-password open without a session, and the reset token never stays in the URL.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockAuthStore = {
  accessToken: null as string | null,
  user: null as { id: string } | null,
  isAuthenticated: false,
  permissionsLoaded: false,
  authPhase: 'idle' as 'idle' | 'authenticated',
  currentTenant: null as { id: string; name: string; slug: string } | null,
  tempToken: null as string | null,
  isSuperAdmin: false,
  hydrateFromStorage: vi.fn(),
  fetchMe: vi.fn(),
  fetchPermissions: vi.fn(),
  clearSession: vi.fn(),
  userCan: vi.fn().mockReturnValue(false),
}

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => mockAuthStore,
}))

vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/errors/views/NotFoundView.vue', () => ({ default: { name: 'NotFoundView' } }))
vi.mock('@/features/auth/password/views/ForgotPasswordView.vue', () => ({
  default: { name: 'ForgotPasswordView', render: () => null },
}))
vi.mock('@/features/auth/password/views/ResetPasswordView.vue', () => ({
  default: { name: 'ResetPasswordView', render: () => null },
}))

describe('router — password recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthStore.accessToken = null
    mockAuthStore.user = null
    mockAuthStore.isAuthenticated = false
    mockAuthStore.permissionsLoaded = false
    mockAuthStore.authPhase = 'idle'
    mockAuthStore.currentTenant = null
  })

  it('opens /forgot-password without a session', async () => {
    const { default: router } = await import('../index')

    await router.push('/forgot-password')

    expect(router.currentRoute.value.name).toBe('forgot-password')
    expect(router.currentRoute.value.meta.public).toBe(true)
    expect(router.currentRoute.value.meta.layout).toBe('auth')
  })

  it('opens /reset-password without a session and strips the token from the URL', async () => {
    const { default: router } = await import('../index')
    const { takeResetToken } = await import('@/features/auth/password/utils/resetToken')

    await router.push('/reset-password?token=link-token')

    expect(router.currentRoute.value.name).toBe('reset-password')
    expect(router.currentRoute.value.fullPath).toBe('/reset-password')
    expect(router.currentRoute.value.query).toEqual({})
    expect(takeResetToken()).toBe('link-token')
  })

  it('redirects the token URL before any session work, so only the clean URL hydrates', async () => {
    const { default: router } = await import('../index')
    await router.push('/login')
    mockAuthStore.hydrateFromStorage.mockClear()

    await router.push('/reset-password?token=secret-token')

    expect(mockAuthStore.hydrateFromStorage).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.fullPath).toBe('/reset-password')
  })
})
