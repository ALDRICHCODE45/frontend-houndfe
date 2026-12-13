// linked-customers fix unit (L13-F1, handoff 76 §9.8): GET /inter-branch/store-credit/access is the
// signal for the «Cuentas entre sucursales» menu and route. A malformed answer is a failure (the
// caller then keeps the session-permission check), never an invented «puede ver».
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpGet = vi.fn()
beforeEach(() => vi.clearAllMocks())
vi.mock('@/core/shared/api/http', () => ({ http: { get: (...args: unknown[]) => httpGet(...args), post: vi.fn() } }))

const { interBranchApi } = await import('../interBranch.api')

describe('GET /inter-branch/store-credit/access', () => {
  it('reads canRead, readableTenantIds and canSettleIn as sent', async () => {
    httpGet.mockResolvedValue({ data: { canRead: true, readableTenantIds: ['norte', 'centro'], canSettleIn: ['centro'] } })
    expect(await interBranchApi.access()).toEqual({ canRead: true, readableTenantIds: ['norte', 'centro'], canSettleIn: ['centro'] })
    expect(httpGet).toHaveBeenCalledWith('/inter-branch/store-credit/access')
  })

  it('settle keys without read are kept (canRead false, canSettleIn not empty)', async () => {
    httpGet.mockResolvedValue({ data: { canRead: false, readableTenantIds: [], canSettleIn: ['sur'] } })
    expect(await interBranchApi.access()).toEqual({ canRead: false, readableTenantIds: [], canSettleIn: ['sur'] })
  })

  it.each([
    [null],
    [{}],
    [{ canRead: 'yes', readableTenantIds: [], canSettleIn: [] }],
    [{ canRead: true, readableTenantIds: 'norte', canSettleIn: [] }],
    [{ canRead: true, readableTenantIds: [], canSettleIn: null }],
  ])('a malformed answer %j is a failure', async (data) => {
    httpGet.mockResolvedValue({ data })
    await expect(interBranchApi.access()).rejects.toThrow()
  })

  it('drops non-string ids', async () => {
    httpGet.mockResolvedValue({ data: { canRead: true, readableTenantIds: ['norte', 3, ''], canSettleIn: [null, 'centro'] } })
    expect(await interBranchApi.access()).toEqual({ canRead: true, readableTenantIds: ['norte'], canSettleIn: ['centro'] })
  })
})
