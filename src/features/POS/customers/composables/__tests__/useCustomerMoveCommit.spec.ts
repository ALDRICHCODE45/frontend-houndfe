// ODD move-user-customer T4 (doc 80 §4.3): one click = one POST, the Idempotency-Key rules and a lost answer.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useCustomerMoveCommit } from '../useCustomerMoveCommit'
import { customerMoveApi, CustomerMoveRequestError } from '../../api/customer-move.api'
import { customerApi } from '../../api/customer.api'

vi.mock('../../api/customer-move.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-move.api')>()
  return { ...actual, customerMoveApi: { move: vi.fn(), eligibility: vi.fn(), preview: vi.fn(), linkedSales: vi.fn() } }
})
vi.mock('../../api/customer.api', () => ({ customerApi: { getById: vi.fn() } }))

const move = vi.mocked(customerMoveApi.move)
const getById = vi.mocked(customerApi.getById)
const CTX = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte', customerName: 'Mariana' }
const BODY = { token: 'tok-1', targetTenantId: 'norte', reason: 'Por error', onDuplicate: { action: 'CREATE_NEW' as const } }
const RESULT = { moveId: 'm', fromCustomerId: 'c-1', toCustomerId: 'n-9', toTenantId: 'norte', quotationsMoved: [{ fromId: 'q1', toId: 'n', toFolio: 'C-1' }], quotationsKept: 1, movedAt: null }

beforeEach(() => {
  move.mockReset()
  getById.mockReset()
})

describe('useCustomerMoveCommit', () => {
  it('a second click while moving sends nothing', async () => {
    let resolve!: (value: typeof RESULT) => void
    move.mockReturnValue(new Promise((done) => (resolve = done)))
    const commit = useCustomerMoveCommit(ref('c-1'))
    const first = commit.submit(BODY, CTX)
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
    resolve(RESULT)
    await first
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ toCustomerId: 'n-9', quotationsMoved: 1, quotationsKept: 1 })
    // Done: nothing more is sent.
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
  })

  it('CONCURRENT_UPDATE_CONFLICT: the retry goes with the SAME key', async () => {
    move.mockRejectedValueOnce(new CustomerMoveRequestError(409, 'CONCURRENT_UPDATE_CONFLICT')).mockResolvedValueOnce(RESULT)
    const commit = useCustomerMoveCommit(ref('c-1'))
    await commit.submit(BODY, CTX)
    expect(commit.failure.value?.action).toBe('retry')
    await commit.submit({ ...BODY, token: 'tok-2' }, CTX)
    expect(move.mock.calls[0]![2]).toBe(move.mock.calls[1]![2])
  })

  it('a refusal: the next attempt gets a NEW key', async () => {
    move.mockRejectedValueOnce(new CustomerMoveRequestError(409, 'CONFLICT')).mockResolvedValueOnce(RESULT)
    const commit = useCustomerMoveCommit(ref('c-1'))
    await commit.submit(BODY, CTX)
    expect(commit.failure.value?.action).toBe('recheck')
    await commit.submit(BODY, CTX)
    expect(move.mock.calls[0]![2]).not.toBe(move.mock.calls[1]![2])
  })

  it('a lost answer reads the customer: movedTo → done, never resent', async () => {
    move.mockRejectedValue(new CustomerMoveRequestError(null, null))
    getById.mockResolvedValue({ id: 'c-1', movedTo: { tenantId: 'norte', tenantName: 'Sucursal Norte', customerId: 'n-9', movedAt: null, reason: null, movedBy: null } } as never)
    const commit = useCustomerMoveCommit(ref('c-1'))
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ toCustomerId: 'n-9', confirmedByRead: true })
  })

  it('a lost answer and the customer still here: only «Comprobar» (a read), nothing resent', async () => {
    move.mockRejectedValue(new CustomerMoveRequestError(502, null))
    getById.mockResolvedValue({ id: 'c-1' } as never)
    const commit = useCustomerMoveCommit(ref('c-1'))
    await commit.submit(BODY, CTX)
    expect(commit.phase.value).toBe('unknown')
    expect(commit.failure.value?.action).toBe('confirm')
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
    getById.mockRejectedValue(new Error('offline'))
    await commit.confirm(CTX)
    expect(commit.failure.value?.code).toBe('UNKNOWN_OUTCOME')
    expect(move).toHaveBeenCalledTimes(1)
  })
})
