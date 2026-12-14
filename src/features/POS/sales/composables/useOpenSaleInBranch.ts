/**
 * ODD move-sale T3 (S4; board 06 «Abrir en Sucursal Norte»; system.md «Branch-switch banner»):
 * «Ver venta en Norte» is an explicit branch switch (the same `authStore.switchTenant` the branch
 * menu uses: fresh permissions, cache cleared), then that sale's page. The page there offers
 * «Volver a …» through `?desde=<tenant>&desdeVenta=<id>`. Same pattern as linked customers.
 */
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { mapTenantError } from '@/features/admin/tenants/api/tenants.api'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

export function useOpenSaleInBranch() {
  const authStore = useAuthStore()
  const router = useRouter()
  const toast = useToast()
  /** Tenant id being switched to, for a busy button. */
  const switching = ref<string | null>(null)

  /** `fromSaleId`: the sale here, for «Volver a …» there; without it there is no way back. */
  async function openInBranch(target: { tenantId: string; saleId: string }, fromSaleId?: string): Promise<boolean> {
    if (switching.value) return false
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
    const query: Record<string, string> = fromSaleId && fromTenantId ? { desde: fromTenantId, desdeVenta: fromSaleId } : {}
    // The sale id here means nothing in the other branch: replace the page.
    await router.replace({ name: 'pos-sale-detail', params: { id: target.saleId }, query })
    return true
  }

  return { openInBranch, switching }
}
