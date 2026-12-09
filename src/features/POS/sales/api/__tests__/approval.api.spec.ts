// loadApprovers(): GET /pos-settings/approvers ({ id, name, hasPin, lockedUntil }[]), falling back to
// GET /users/assignable only when the approvers route answers 404 (not deployed yet).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { loadApprovers } from '../approval.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const get = vi.mocked(http.get)

function httpError(status: number) {
  return Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } })
}

beforeEach(() => {
  get.mockReset()
})

describe('loadApprovers', () => {
  it('reads the approvers route and keeps hasPin and lockedUntil', async () => {
    get.mockResolvedValueOnce({
      data: [
        { id: 'u-1', name: 'Ana López', hasPin: true, lockedUntil: null },
        { id: 'u-2', name: 'Beto Ruiz', hasPin: false, lockedUntil: '2026-12-05T16:45:00.000Z', extra: 1 },
      ],
    })

    await expect(loadApprovers()).resolves.toEqual({
      source: 'approvers',
      approvers: [
        { id: 'u-1', name: 'Ana López', hasPin: true, lockedUntil: null },
        { id: 'u-2', name: 'Beto Ruiz', hasPin: false, lockedUntil: '2026-12-05T16:45:00.000Z' },
      ],
    })
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith('/pos-settings/approvers')
  })

  it('falls back to /users/assignable only on 404, with PIN state unknown', async () => {
    get.mockRejectedValueOnce(httpError(404)).mockResolvedValueOnce({
      data: [{ id: 'u-3', name: 'Carla Díaz' }],
    })

    await expect(loadApprovers()).resolves.toEqual({
      source: 'assignable',
      approvers: [{ id: 'u-3', name: 'Carla Díaz', hasPin: null, lockedUntil: null }],
    })
    expect(get.mock.calls.map((call) => call[0])).toEqual(['/pos-settings/approvers', '/users/assignable'])
  })

  it.each([403, 500])('does not fall back on %i: the error reaches the caller', async (status) => {
    get.mockRejectedValueOnce(httpError(status))
    await expect(loadApprovers()).rejects.toThrow(`HTTP ${status}`)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('drops malformed rows', async () => {
    get.mockResolvedValueOnce({ data: [{ id: 'u-1' }, null, { id: 'u-2', name: 'Ana', hasPin: 'yes' }] })
    await expect(loadApprovers()).resolves.toEqual({
      source: 'approvers',
      approvers: [{ id: 'u-2', name: 'Ana', hasPin: null, lockedUntil: null }],
    })
  })
})

// reserved-stock T2 (handoff 70 §8.2): the approvers of selling reserved stock.
describe('loadApprovers(RESERVED_STOCK)', () => {
  it('asks for ?purpose=RESERVED_STOCK', async () => {
    get.mockResolvedValueOnce({ data: [{ id: 'u-1', name: 'Ana López', hasPin: true, lockedUntil: null }] })
    await expect(loadApprovers('RESERVED_STOCK')).resolves.toEqual({
      source: 'approvers',
      approvers: [{ id: 'u-1', name: 'Ana López', hasPin: true, lockedUntil: null }],
    })
    expect(get).toHaveBeenCalledWith('/pos-settings/approvers', { params: { purpose: 'RESERVED_STOCK' } })
  })

  it('never falls back to /users/assignable (that list does not know the permission)', async () => {
    get.mockRejectedValueOnce(httpError(404))
    await expect(loadApprovers('RESERVED_STOCK')).rejects.toBeTruthy()
    expect(get).toHaveBeenCalledTimes(1)
  })
})

// customer-credit T1 (handoff 72 §5.2): who may authorize a credit sale over the limit / with overdue debt.
describe('loadApprovers(CREDIT_LIMIT)', () => {
  it('asks for ?purpose=CREDIT_LIMIT and never falls back', async () => {
    get.mockResolvedValueOnce({ data: [{ id: 'u-1', name: 'Ana López', hasPin: true, lockedUntil: null }] })
    await expect(loadApprovers('CREDIT_LIMIT')).resolves.toMatchObject({ source: 'approvers' })
    expect(get).toHaveBeenCalledWith('/pos-settings/approvers', { params: { purpose: 'CREDIT_LIMIT' } })
    get.mockRejectedValueOnce(httpError(404))
    await expect(loadApprovers('CREDIT_LIMIT')).rejects.toBeTruthy()
    expect(get).toHaveBeenCalledTimes(2)
  })
})
