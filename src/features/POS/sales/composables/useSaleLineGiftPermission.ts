import { computed } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'

/**
 * zero-price-lines T3 (handoff 67 S4): «Regalar» is offered to whoever may edit the sale
 * (`update:Sale`, the guard of `POST /sales/drafts/:id/items/:itemId/gift`). The approver's
 * `validate:PriceOverride` is checked by the backend on the PIN. Permissions gate the UI, never roles.
 */
export function useSaleLineGiftPermission() {
  return computed(() => {
    try {
      const store = useAuthStore()
      return typeof store.userCan === 'function' && store.userCan('update', 'Sale')
    } catch {
      // No Pinia (isolated mounts): no permission, so the action stays hidden.
      return false
    }
  })
}
