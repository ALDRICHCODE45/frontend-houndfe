/**
 * linked-products T3 (S1, S5; handoff 75 §3.3 «el salto es POST /auth/switch-tenant + GET
 * /products/:productId»): «Abrir en Norte» switches the working branch explicitly, then opens the
 * product there, remembering where it came from for «Volver a Centro».
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useOpenInBranch } from '../useOpenInBranch'

const toast = vi.hoisted(() => ({ add: vi.fn() }))
vi.stubGlobal('useToast', () => toast)
vi.mock('@nuxt/ui/runtime/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useToast: () => toast,
}))

const calls = vi.hoisted(() => [] as string[])
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => router }))

const store = vi.hoisted(() => ({
  currentTenantId: 'centro',
  switchTenant: vi.fn(),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => store }))

beforeEach(() => {
  calls.length = 0
  toast.add.mockReset()
  store.currentTenantId = 'centro'
  store.switchTenant.mockReset().mockImplementation(async (tenantId: string) => {
    calls.push(`switch:${tenantId}`)
    store.currentTenantId = tenantId
  })
  router.push.mockReset().mockImplementation(async () => {
    calls.push('push')
  })
  router.replace.mockReset().mockImplementation(async () => {
    calls.push('replace')
  })
})

describe('useOpenInBranch', () => {
  it('switches to the branch first and then opens the product there, with the way back', async () => {
    const { openInBranch } = useOpenInBranch()
    const opened = await openInBranch({ tenantId: 'norte', productId: 'p-norte' }, { fromProductId: 'p-centro' })
    expect(opened).toBe(true)
    expect(store.switchTenant).toHaveBeenCalledWith('norte')
    expect(calls).toEqual(['switch:norte', 'push'])
    expect(router.push).toHaveBeenCalledWith({
      name: 'pos-product-detail',
      params: { id: 'p-norte' },
      query: { desde: 'centro', desdeProducto: 'p-centro' },
    })
  })

  it('does nothing when the screen asks first and the user stays', async () => {
    const { openInBranch } = useOpenInBranch()
    const opened = await openInBranch({ tenantId: 'norte', productId: 'p-norte' }, { beforeSwitch: async () => false })
    expect(opened).toBe(false)
    expect(store.switchTenant).not.toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
  })

  it('replaces the route when going back, without a new way back', async () => {
    const { openInBranch } = useOpenInBranch()
    await openInBranch({ tenantId: 'centro', productId: 'p-centro' }, { replace: true })
    expect(router.replace).toHaveBeenCalledWith({ name: 'pos-product-detail', params: { id: 'p-centro' }, query: {} })
    expect(router.push).not.toHaveBeenCalled()
  })

  it('stays here and says why when the switch fails', async () => {
    store.switchTenant.mockRejectedValue({ response: { status: 403, data: { code: 'TENANT_ACCESS_DENIED' } } })
    const { openInBranch } = useOpenInBranch()
    const opened = await openInBranch({ tenantId: 'norte', productId: 'p-norte' })
    expect(opened).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo cambiar de sucursal', color: 'error' }))
  })
})
