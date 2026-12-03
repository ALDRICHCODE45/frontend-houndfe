// Permissions of «Pasar a pedido» (contract §10.7, handoff 35 §7):
//   update:Sale            — the trigger, fulfillment, quote and selection
//   update:ShippingCharge  — charge adjustment and package override (manager)
//   read:Shipment          — colonia lookup (GET /shipping/locations)
//   update:Customer        — correcting the colonia of the customer address
//   create:Shipment        — buy labels; with update:Sale, re-select a charged order's rate (handoff 37 §2.6)
//   manage:Shipment        — reconcile an uncertain purchase (the backend `reconcile` action already says so)
//   update:ShippingSettings — fix the shipping origin (Envíos → Origen) after a label data error (T8)
import { computed } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import type { AppAction, AppSubject } from '@/features/auth/interfaces/auth.types'

function safeUserCan(action: AppAction, subject: AppSubject): boolean {
  try {
    const store = useAuthStore()
    return typeof store.userCan === 'function' && store.userCan(action, subject)
  } catch {
    // No Pinia (isolated mounts): no permission, so the order actions stay hidden.
    return false
  }
}

export function usePosOrderPermissions() {
  return {
    canUseOrders: computed(() => safeUserCan('update', 'Sale')),
    canAdjustCharge: computed(() => safeUserCan('update', 'ShippingCharge')),
    canReadShipment: computed(() => safeUserCan('read', 'Shipment')),
    canEditCustomerAddress: computed(() => safeUserCan('update', 'Customer')),
    canCreateShipment: computed(() => safeUserCan('create', 'Shipment')),
    canManageShipment: computed(() => safeUserCan('manage', 'Shipment')),
    canEditShippingOrigin: computed(() => safeUserCan('update', 'ShippingSettings')),
  }
}
