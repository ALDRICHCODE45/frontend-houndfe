// linked-customers T3a (handoff 76 §9.6, §9.7): the shared credit block and the per-branch store credit
// on the customer detail, and the other branch of a store-credit ledger row. Absent stays absent (the
// customer page then renders exactly as before the feature).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpGet = vi.fn()
beforeEach(() => vi.clearAllMocks())

vi.mock('@/core/shared/api/http', () => ({
  http: { get: (...args: unknown[]) => httpGet(...args), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const { customerApi, mapCreditBlock } = await import('../customer.api')
const { mapStoreCreditMovement } = await import('../customer-store-credit.api')

const CREDIT = {
  enabled: true, limitCents: 200000, days: 30, note: null, openDebtCents: 50000, overdueDebtCents: 0, availableCents: 150000, source: 'BRANCH',
}
const SHARED = {
  openDebtCents: 150000,
  overdueDebtCents: 20000,
  availableCents: 50000,
  branches: [
    { tenantId: 'centro', name: 'Sucursal Centro', openDebtCents: 100000, overdueDebtCents: 20000 },
    { tenantId: null, name: 'Otras sucursales', openDebtCents: 0, overdueDebtCents: 0 },
  ],
}

const detail = (over: Record<string, unknown> = {}) => ({
  id: 'c-1', firstName: 'Ana', lastName: 'López', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...over,
})

describe('credit.shared (§9.6)', () => {
  it('maps the group totals and the per-branch rows, «Otras sucursales» with a null tenant', () => {
    expect(mapCreditBlock({ ...CREDIT, shared: SHARED })?.shared).toEqual(SHARED)
  })

  it('keeps the block exactly as before when `shared` is absent (no key at all)', () => {
    const block = mapCreditBlock(CREDIT)
    expect(block).toEqual({ ...CREDIT })
    expect(block && 'shared' in block).toBe(false)
  })

  it('drops a malformed `shared` instead of inventing totals', () => {
    expect(mapCreditBlock({ ...CREDIT, shared: { openDebtCents: 'x' } })).toEqual({ ...CREDIT })
    expect(mapCreditBlock({ ...CREDIT, shared: null })).toEqual({ ...CREDIT })
  })

  it('keeps a null available (no limit) and drops malformed branch rows', () => {
    const shared = mapCreditBlock({
      ...CREDIT,
      shared: { ...SHARED, availableCents: null, branches: [SHARED.branches[0], { name: 3 }] },
    })?.shared
    expect(shared?.availableCents).toBeNull()
    expect(shared?.branches).toEqual([SHARED.branches[0]])
  })
})

describe('linkedStoreCredit (§9.7)', () => {
  const LINKED = {
    totalAvailableCents: 30000,
    branches: [
      { tenantId: 'norte', name: 'Sucursal Norte', balanceCents: 10000, current: true },
      { tenantId: 'centro', name: 'Sucursal Centro', balanceCents: 20000, current: false },
    ],
  }

  it('maps the total and one row per branch on GET /customers/:id', async () => {
    httpGet.mockResolvedValue({ data: detail({ storeCreditBalanceCents: 10000, linkedStoreCredit: LINKED }) })
    expect((await customerApi.getById('c-1')).linkedStoreCredit).toEqual(LINKED)
  })

  it('has no key when the server sends none (setting off or no real group)', async () => {
    httpGet.mockResolvedValue({ data: detail({ storeCreditBalanceCents: 10000 }) })
    const customer = await customerApi.getById('c-1')
    expect('linkedStoreCredit' in customer).toBe(false)
  })

  it('drops a malformed block', async () => {
    httpGet.mockResolvedValue({ data: detail({ linkedStoreCredit: { totalAvailableCents: -1, branches: [] } }) })
    expect('linkedStoreCredit' in (await customerApi.getById('c-1'))).toBe(false)
  })
})

describe('store-credit ledger row of another branch (§9.7)', () => {
  const ROW = {
    id: 'm-1', kind: 'SALE_PAYMENT', amountCents: -20000, balanceAfterCents: 0, reason: null, refundId: null, byUser: null, at: '2026-12-12T16:00:00.000Z',
  }

  it('keeps the branch of a sale made in another branch', () => {
    const row = mapStoreCreditMovement({ ...ROW, sale: { id: 's-9', folio: 'N-12', branch: { tenantId: 'norte', name: 'Sucursal Norte' } } })
    expect(row?.sale).toEqual({ id: 's-9', folio: 'N-12', branch: { tenantId: 'norte', name: 'Sucursal Norte' } })
  })

  it('keeps own sales exactly as before (no branch key)', () => {
    const row = mapStoreCreditMovement({ ...ROW, sale: { id: 's-1', folio: 'C-1' } })
    expect(row?.sale).toEqual({ id: 's-1', folio: 'C-1' })
  })
})
