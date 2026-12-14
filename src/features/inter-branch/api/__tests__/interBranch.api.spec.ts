// linked-customers T3a (handoff 76 §9.8): balances, movements (cursor, newest first) and settlements.
// The debtor/creditor of each row is kept exactly as the server sends it (never re-derived).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpGet = vi.fn()
const httpPost = vi.fn()
beforeEach(() => vi.clearAllMocks())
vi.mock('@/core/shared/api/http', () => ({
  http: { get: (...args: unknown[]) => httpGet(...args), post: (...args: unknown[]) => httpPost(...args) },
}))

const { interBranchApi, INTER_BRANCH_MOVEMENTS_PAGE_SIZE } = await import('../interBranch.api')

const CENTRO = { tenantId: 'centro', name: 'Sucursal Centro' }
const NORTE = { tenantId: 'norte', name: 'Sucursal Norte' }
const MOVEMENT = {
  id: 'm-1', kind: 'USE', amountCents: 2000, debtor: CENTRO, creditor: NORTE,
  sale: { id: 's-1', folio: 'N-1' }, customer: { name: 'Ana López' }, note: null,
  by: { id: 'u-1', name: 'Cajera Norte' }, at: '2026-12-12T16:00:00.000Z',
}

describe('GET /inter-branch/store-credit/balances', () => {
  it('keeps debtor and creditor as sent, drops pairs at 0 and malformed rows', async () => {
    httpGet.mockResolvedValue({
      data: {
        items: [
          { debtor: CENTRO, creditor: NORTE, netCents: 20000 },
          { debtor: NORTE, creditor: CENTRO, netCents: 0 },
          { debtor: { tenantId: 'x' }, creditor: NORTE, netCents: 5 },
        ],
      },
    })
    expect(await interBranchApi.balances()).toEqual([{ debtor: CENTRO, creditor: NORTE, netCents: 20000 }])
    expect(httpGet).toHaveBeenCalledWith('/inter-branch/store-credit/balances')
  })
})

describe('GET /inter-branch/store-credit/movements', () => {
  it('asks the first page without a cursor, then with it; filters by branch when asked', async () => {
    httpGet.mockResolvedValue({ data: { items: [MOVEMENT], nextCursor: 'c2' } })
    const page = await interBranchApi.movements({})
    expect(httpGet).toHaveBeenLastCalledWith('/inter-branch/store-credit/movements', { params: { limit: INTER_BRANCH_MOVEMENTS_PAGE_SIZE } })
    expect(page).toEqual({ items: [MOVEMENT], nextCursor: 'c2' })
    await interBranchApi.movements({ cursor: 'c2', tenantId: 'centro' })
    expect(httpGet).toHaveBeenLastCalledWith('/inter-branch/store-credit/movements', {
      params: { limit: INTER_BRANCH_MOVEMENTS_PAGE_SIZE, cursor: 'c2', tenantId: 'centro' },
    })
  })

  it('keeps a settlement without sale or customer, and a deleted user as null', async () => {
    httpGet.mockResolvedValue({
      data: { items: [{ ...MOVEMENT, kind: 'SETTLEMENT', sale: null, customer: null, note: 'Transferencia', by: null }], nextCursor: null },
    })
    const [row] = (await interBranchApi.movements({})).items
    expect(row).toMatchObject({ kind: 'SETTLEMENT', sale: null, customer: null, note: 'Transferencia', by: null })
  })
})

describe('POST /inter-branch/store-credit/settlements', () => {
  it('sends the pair, the amount and a trimmed note (none when empty)', async () => {
    httpPost.mockResolvedValue({ data: { movement: { ...MOVEMENT, kind: 'SETTLEMENT', sale: null, customer: null }, netCents: 1500 } })
    const result = await interBranchApi.settle({ debtorTenantId: 'centro', creditorTenantId: 'norte', amountCents: 500, note: '  Pago  ' })
    expect(httpPost).toHaveBeenCalledWith('/inter-branch/store-credit/settlements', {
      debtorTenantId: 'centro', creditorTenantId: 'norte', amountCents: 500, note: 'Pago',
    })
    expect(result.netCents).toBe(1500)
    await interBranchApi.settle({ debtorTenantId: 'centro', creditorTenantId: 'norte', amountCents: 500, note: '   ' })
    expect(httpPost).toHaveBeenLastCalledWith('/inter-branch/store-credit/settlements', {
      debtorTenantId: 'centro', creditorTenantId: 'norte', amountCents: 500,
    })
  })
})

// L13-F3: a missing or malformed `netCents` is unknown (`null`), never 0 («Ya no le debe nada»).
describe('POST …/settlements without a readable netCents', () => {
  it.each([[undefined], [null], ['15'], [-1], [1.5]])('netCents %j → null', async (netCents) => {
    httpPost.mockResolvedValue({ data: { movement: null, netCents } })
    const result = await interBranchApi.settle({ debtorTenantId: 'centro', creditorTenantId: 'norte', amountCents: 500 })
    expect(result.netCents).toBeNull()
  })

  it('0 stays 0 (nothing owed any more)', async () => {
    httpPost.mockResolvedValue({ data: { movement: null, netCents: 0 } })
    expect((await interBranchApi.settle({ debtorTenantId: 'centro', creditorTenantId: 'norte', amountCents: 500 })).netCents).toBe(0)
  })
})
