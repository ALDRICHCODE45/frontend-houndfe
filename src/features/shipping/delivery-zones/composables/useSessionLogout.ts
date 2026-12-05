import { useRouter } from 'vue-router'
import { markVoluntaryLogout } from '@/app/composables/useSessionExpiry'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'

/**
 * A 401 that survived the token refresh (inactive user, not a member): an explicit logout, like the
 * account menu (AUTH-RRHH-22). It is marked voluntary so the session-expired handler neither shows
 * «Tu sesión expiró» nor navigates, and it lands on a plain /login that replaces the screen — no
 * redirect back to the previous user's page on a shared register.
 */
export function useSessionLogout() {
  const auth = useAuthStore()
  const router = useRouter()
  return async function logout() {
    const done = markVoluntaryLogout()
    try {
      await auth.logout()
      await router.replace({ path: '/login' })
    } finally {
      done()
    }
  }
}
