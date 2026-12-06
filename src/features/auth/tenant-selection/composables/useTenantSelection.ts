import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { resolveLandingDestinationForAuth } from '@/app/navigation/navigation.landing'

const INVALID_AUTH_STATE_MESSAGE = 'Estado de autenticación inválido para seleccionar sucursal'
// A server failure or a lost connection: its own text is technical and often English.
const SELECTION_FAILED_MESSAGE = 'No pudimos abrir la sucursal.'

type TenantSelectionAction = 'select-tenant' | 'switch-tenant' | 'invalid'

type HttpErrorPayload = {
  response?: {
    status?: number
    data?: {
      message?: string
    }
  }
}

function resolveTenantSelectionAction(params: {
  tempToken: string | null
  isSuperAdmin: boolean
  isAuthenticated: boolean
  hasCurrentTenant: boolean
}): TenantSelectionAction {
  if (params.tempToken) {
    return 'select-tenant'
  }

  if (params.isSuperAdmin && !params.hasCurrentTenant) {
    return 'switch-tenant'
  }

  // SMOKE-02: a member removed from the current branch moves to another one with the
  // session they already have (POST /auth/switch-tenant accepts members).
  if (params.isAuthenticated && params.hasCurrentTenant) {
    return 'switch-tenant'
  }

  return 'invalid'
}

function isHttpErrorPayload(error: unknown): error is HttpErrorPayload {
  return typeof error === 'object' && error !== null && 'response' in error
}

export function useTenantSelection() {
  const authStore = useAuthStore()
  const router = useRouter()

  const tenants = computed(() => authStore.memberships)
  const isSubmitting = ref(false)
  const error = ref<string | null>(null)

  async function submit(tenantId: string) {
    isSubmitting.value = true
    error.value = null

    try {
      const action = resolveTenantSelectionAction({
        tempToken: authStore.tempToken,
        isSuperAdmin: authStore.isSuperAdmin,
        isAuthenticated: authStore.isAuthenticated === true,
        hasCurrentTenant: authStore.currentTenant !== null,
      })

      if (action === 'select-tenant') {
        await authStore.selectTenant(tenantId)
      } else if (action === 'switch-tenant') {
        await authStore.switchTenant(tenantId)
      } else {
        error.value = INVALID_AUTH_STATE_MESSAGE
        return
      }

      // ODD dashboard-analytics D1: tenant-selection success routes to the
      // shared resolver's first permitted destination — never hardcoded "/".
      await router.push(resolveLandingDestinationForAuth(authStore))
    } catch (e: unknown) {
      if (isHttpErrorPayload(e) && e.response?.status === 401) {
        await router.push({ path: '/login', query: { expired: 'tenant' } })
      } else {
        const status = isHttpErrorPayload(e) ? e.response?.status : undefined
        const message = isHttpErrorPayload(e) ? e.response?.data?.message : undefined
        error.value = status && status < 500 && message ? message : SELECTION_FAILED_MESSAGE
      }
    } finally {
      isSubmitting.value = false
    }
  }

  function cancel() {
    authStore.clearSession()
    router.push('/login')
  }

  return {
    tenants,
    isSubmitting,
    error,
    submit,
    cancel,
  }
}
