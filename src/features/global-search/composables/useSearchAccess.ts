import { buildCanAccess, type CanAccess } from '@/app/navigation/navigation.access'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'

/**
 * The palette's permission predicate, built like the sidebar's (`buildCanAccess`
 * over the auth store: super-admin gate, then CASL tuples; never a role). If the
 * store is not usable (no Pinia, or a partial store in isolated shell tests) it
 * fails closed: no permission, so nothing gated is listed.
 */
export function useSearchAccess(): CanAccess {
  try {
    const store = useAuthStore()
    if (typeof store.userCan !== 'function') return () => false
    return buildCanAccess(store)
  } catch {
    return () => false
  }
}
