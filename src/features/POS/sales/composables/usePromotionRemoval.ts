import { computed } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'

/**
 * T4i (pos-sale-ux-redesign S11, handoff 44 §6.1): `delete:SalePromotion` lets the logged-in user
 * remove an AUTOMATIC promotion from a draft (with a reason) and re-apply it. Without it the POS
 * shows no ✕ on automatic promotions and no «Volver a aplicar». Permissions gate the UI, never roles.
 */
export function usePromotionRemovalPermission() {
  return computed(() => {
    try {
      const store = useAuthStore()
      return typeof store.userCan === 'function' && store.userCan('delete', 'SalePromotion')
    } catch {
      // No Pinia (isolated mounts): no permission, so the action stays hidden.
      return false
    }
  })
}
