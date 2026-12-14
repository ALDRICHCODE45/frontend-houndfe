/**
 * linked-customers T2 (S1, S5, board 03 «Después de Abrir en Norte»; handoff 76 §3.3): «Abrir en
 * Norte» is an explicit branch switch (the same `authStore.switchTenant` the branch menu uses:
 * fresh permissions, cache cleared) and then the customer's page there. The branch never becomes a
 * filter: after the jump the whole app works in Norte, and the page offers «Volver a Centro»
 * through `?desde=<tenant>&desdeCliente=<id>`.
 */
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { mapTenantError } from '@/features/admin/tenants/api/tenants.api'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

export interface OpenCustomerInBranchOptions {
  /** Asked before switching (unsaved changes); `false` keeps the user here. */
  beforeSwitch?: () => boolean | Promise<boolean>
  /** The customer here, for «Volver a …» there. Without it there is no way back. */
  fromCustomerId?: string
}

export function useOpenCustomerInBranch() {
  const authStore = useAuthStore()
  const router = useRouter()
  const toast = useToast()
  /** Tenant id being switched to, for a busy button. */
  const switching = ref<string | null>(null)

  async function openInBranch(target: { tenantId: string; customerId: string }, options: OpenCustomerInBranchOptions = {}): Promise<boolean> {
    if (switching.value) return false
    if (options.beforeSwitch && !(await options.beforeSwitch())) return false
    const fromTenantId = authStore.currentTenantId
    switching.value = target.tenantId
    try {
      await authStore.switchTenant(target.tenantId)
    } catch (error: unknown) {
      const data = (error as { response?: { data?: { code?: string; message?: string } } })?.response?.data
      toast.add({ title: 'No se pudo cambiar de sucursal', description: mapTenantError(data?.code || data?.message || ''), color: 'error' })
      return false
    } finally {
      switching.value = null
    }
    const query: Record<string, string> =
      options.fromCustomerId && fromTenantId ? { desde: fromTenantId, desdeCliente: options.fromCustomerId } : {}
    // The customer id here means nothing in the other branch: replace the page.
    await router.replace({ name: 'pos-customer-detail', params: { id: target.customerId }, query })
    return true
  }

  return { openInBranch, switching }
}
