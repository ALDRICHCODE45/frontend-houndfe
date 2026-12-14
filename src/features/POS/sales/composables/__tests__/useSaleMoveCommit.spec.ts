// ODD move-sale T3 (risk item 1): one click = one POST, no resend on any error, the key renews only
// when the body changes or after a refusal, and a lost answer resolves through the sale.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { saleMoveApi, SaleMoveRequestError } from '../../api/saleMove.api'
import { saleApi } from '../../api/sale.api'
import { useSaleMoveCommit } from '../useSaleMoveCommit'
import type { SaleMoveRequest } from '../../interfaces/sale-move.types'

vi.mock('../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: { ...actual.saleMoveApi, move: vi.fn() } }
})
vi.mock('../../api/sale.api', () => ({ saleApi: { getById: vi.fn() } }))

const move = vi.mocked(saleMoveApi.move)
const getById = vi.mocked(saleApi.getById)

const BODY: SaleMoveRequest = {
  targetTenantId: 'norte',
  targetCashSessionId: 'n1',
  reason: 'Error de sucursal',
  token: 'tok-1',
  productResolutions: [],
  paymentMethodResolutions: [],
}
const CTX = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte', preview: null }
const RESULT = { originSaleId: 's1', targetSaleId: 'sn', targetFolio: 'A-31', warnings: [] as never[] }

const keyOf = (call: number) => move.mock.calls[call]![2]

beforeEach(() => {
  move.mockReset()
  getById.mockReset()
})

describe('useSaleMoveCommit', () => {
  it('a double click sends ONE request', async () => {
    let resolve!: (value: typeof RESULT) => void
    move.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const commit = useSaleMoveCommit(ref('s1'))
    const first = commit.submit(BODY, CTX)
    const second = commit.submit(BODY, CTX)
    expect(commit.phase.value).toBe('moving')
    resolve(RESULT)
    await Promise.all([first, second])
    expect(move).toHaveBeenCalledTimes(1)
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ targetSaleId: 'sn', targetFolio: 'A-31', confirmedByRead: false })
  })

  it('a refusal is never resent; the next attempt (by hand) gets a NEW key', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(409, 'CONCURRENT_UPDATE_CONFLICT'))
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
    expect(getById).not.toHaveBeenCalled()
    expect(commit.failure.value).toMatchObject({ code: 'CONCURRENT_UPDATE_CONFLICT', action: 'retry' })
    move.mockResolvedValueOnce(RESULT)
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(2)
    expect(keyOf(1)).not.toBe(keyOf(0))
  })

  it('the same body keeps its key; a changed body gets a new one; the token alone does not count', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(null, null))
    getById.mockResolvedValueOnce({ id: 's1', status: 'CONFIRMED' } as never)
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    expect(commit.failure.value).toMatchObject({ code: 'NOT_MOVED', action: 'retry' })
    // The server never used the key: the retry by hand repeats it (safe replay).
    move.mockRejectedValueOnce(new SaleMoveRequestError(null, null))
    getById.mockResolvedValueOnce({ id: 's1', status: 'CONFIRMED' } as never)
    await commit.submit({ ...BODY, token: 'tok-2' }, CTX)
    expect(keyOf(1)).toBe(keyOf(0))
    move.mockResolvedValueOnce(RESULT)
    await commit.submit({ ...BODY, reason: 'Otro motivo' }, CTX)
    expect(keyOf(2)).not.toBe(keyOf(1))
  })

  it('network failure after the server moved it: the sale says MOVED → success, nothing resent', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(null, null))
    getById.mockResolvedValueOnce({
      id: 's1',
      status: 'MOVED',
      movedTo: { tenantId: 'norte', branchName: 'Sucursal Norte', saleId: 'sn', folio: 'A-31', by: { userId: 'u', name: 'Ana' }, at: '2026-12-14T10:16:00Z', reason: 'x' },
    } as never)
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
    expect(getById).toHaveBeenCalledWith('s1')
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ targetSaleId: 'sn', targetFolio: 'A-31', confirmedByRead: true })
  })

  it('MOVED without the trail yet (phase 2 backend) is still a success, with what is known', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(504, null))
    getById.mockResolvedValueOnce({ id: 's1', status: 'MOVED' } as never)
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ targetSaleId: null, targetFolio: null, confirmedByRead: true })
  })

  it('the sale cannot be read either: unknown, and «Comprobar» only reads (never POSTs)', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(null, null))
    getById.mockRejectedValueOnce(new Error('offline'))
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    expect(commit.phase.value).toBe('unknown')
    expect(commit.failure.value).toMatchObject({ action: 'confirm' })
    // While unknown, a «Mover» click does nothing.
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
    getById.mockResolvedValueOnce({ id: 's1', status: 'MOVED' } as never)
    await commit.confirm(CTX)
    expect(move).toHaveBeenCalledTimes(1)
    expect(commit.phase.value).toBe('done')
  })

  it('reset forgets the failure but never a running request', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(409, 'CONFLICT', 'x', { changed: ['STOCK'] }))
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    expect(commit.changed.value).toEqual(['STOCK'])
    commit.clearFailure()
    expect(commit.failure.value).toBeNull()
    // The «Cambió» marks stay until the next attempt.
    expect(commit.changed.value).toEqual(['STOCK'])
    move.mockResolvedValueOnce(RESULT)
    await commit.submit(BODY, CTX)
    expect(commit.changed.value).toEqual([])
  })
})
