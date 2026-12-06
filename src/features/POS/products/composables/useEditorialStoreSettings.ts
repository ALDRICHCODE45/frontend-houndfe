import { computed, shallowRef, watch } from 'vue'
import { catalogSettingsApi } from '@/features/system/catalog-settings/api/catalogSettings.api'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import type { EditorialStoreSettings } from '../utils/editorial-store-visibility'

/**
 * D34: the branch's catalog switches, read once per tenant for the editor's store notice. The
 * catalog settings need read:TenantCatalogSettings (handoff 07; nobody has it by default), so
 * without it — or when the read fails — the setting stays unknown (`null`) and no request is made.
 */
export function useEditorialStoreSettings() {
  const auth = useAuthStore()
  const tenantId = useSafeTenantId()
  const allowed = computed(() => {
    const codes = auth.permissionCodes ?? []
    return auth.isSuperAdmin === true || codes.includes('manage:all') || codes.includes('read:TenantCatalogSettings')
  })
  const settings = shallowRef<EditorialStoreSettings | null>(null)
  let request = 0

  watch([tenantId, allowed], async ([tenant, may]) => {
    const current = ++request
    settings.value = null
    if (!tenant || !may) return
    try {
      const response = await catalogSettingsApi.get(tenant)
      if (current !== request) return
      settings.value = {
        catalogRequiresPublishedEditorial: response.catalogRequiresPublishedEditorial,
        // effectivePublication: published AND with at least one public price list (what the store obeys).
        catalogPublished: response.effectivePublication,
      }
    } catch {
      if (current === request) settings.value = null
    }
  }, { immediate: true })

  return { settings }
}
