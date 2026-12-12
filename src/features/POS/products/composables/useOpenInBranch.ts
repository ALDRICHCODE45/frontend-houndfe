/**
 * linked-products T3 (S1, S5; handoff 75 §3.3): «Abrir en Norte» is an explicit branch switch
 * (the same `authStore.switchTenant` the branch menu uses: POST /auth/switch-tenant, fresh
 * permissions, cache cleared) and then the product's detail there. The branch never becomes a
 * filter: after the jump the whole app works in Norte, and the detail offers «Volver a Centro»
 * through `?desde=<tenant>&desdeProducto=<id>`.
 */
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { mapTenantError } from '@/features/admin/tenants/api/tenants.api'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

export interface OpenInBranchTarget {
  tenantId: string
  productId: string
}

export interface OpenInBranchOptions {
  /** Asked before switching (unsaved changes); `false` keeps the user here. */
  beforeSwitch?: () => boolean | Promise<boolean>
  /** Replace the route (from a detail, whose product id means nothing in the other branch). */
  replace?: boolean
  /** The product here, for «Volver a …» in the other branch. Without it there is no way back. */
  fromProductId?: string
}

export function useOpenInBranch() {
  const authStore = useAuthStore()
  const router = useRouter()
  const toast = useToast()
  /** Tenant id being switched to, for a busy button. */
  const switching = ref<string | null>(null)

  async function openInBranch(target: OpenInBranchTarget, options: OpenInBranchOptions = {}): Promise<boolean> {
    if (switching.value) return false
    if (options.beforeSwitch && !(await options.beforeSwitch())) return false
    const fromTenantId = authStore.currentTenantId
    switching.value = target.tenantId
    try {
      await authStore.switchTenant(target.tenantId)
    } catch (error: unknown) {
      const data = (error as { response?: { data?: { code?: string; message?: string } } })?.response?.data
      toast.add({
        title: 'No se pudo cambiar de sucursal',
        description: mapTenantError(data?.code || data?.message || ''),
        color: 'error',
      })
      return false
    } finally {
      switching.value = null
    }
    const query: Record<string, string> =
      options.fromProductId && fromTenantId ? { desde: fromTenantId, desdeProducto: options.fromProductId } : {}
    const location = { name: 'pos-product-detail', params: { id: target.productId }, query }
    await (options.replace ? router.replace(location) : router.push(location))
    return true
  }

  return { openInBranch, switching }
}
