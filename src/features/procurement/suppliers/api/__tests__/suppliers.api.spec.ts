import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { suppliersApi } from '../suppliers.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const supplier = {
  id: '22222222-2222-4222-8222-222222222222',
  displayName: 'Distribuidora del Centro', termsText: null, status: 'ACTIVE' as const,
  version: 1, createdAt: '2026-11-02T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z',
}

describe('supplier transport', () => {
  beforeEach(() => vi.resetAllMocks())

  it('lists with cursor filters and abort signal, without actor fields or invented totals', async () => {
    const signal = new AbortController().signal
    const page = { items: [supplier], nextCursor: 'next-page' }
    vi.mocked(http.get).mockResolvedValue({ data: page })
    const input = { search: 'Centro', status: 'ALL' as const, cursor: 'previous', limit: 25, tenantId: 'ignored' }
    expect(await suppliersApi.list(input, signal)).toEqual(page)
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers', {
      params: { search: 'Centro', status: 'ALL', cursor: 'previous', limit: 25 }, signal,
    })
  })

  it('reads one supplier without a mutation key', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: supplier })
    const signal = new AbortController().signal
    expect(await suppliersApi.get(supplier.id, signal)).toEqual(supplier)
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/' + supplier.id, { signal })
  })

  it('creates with explicit null terms and the caller-owned key, excluding injected fields', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: supplier })
    const input = { displayName: supplier.displayName, termsText: null, status: 'ACTIVE' as const, actorId: 'ignored' }
    expect(await suppliersApi.create(input, 'create-attempt')).toEqual(supplier)
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers', {
      displayName: supplier.displayName, termsText: null, status: 'ACTIVE',
    }, { headers: { 'Idempotency-Key': 'create-attempt' } })
  })

  it('patches CAS and explicit null without turning omitted fields into changes', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: { ...supplier, version: 2 } })
    const input = { expectedVersion: 1, changes: { termsText: null, tenantId: 'ignored' }, actorId: 'ignored' }
    expect(await suppliersApi.update(supplier.id, input, 'edit-attempt')).toEqual({ ...supplier, version: 2 })
    expect(http.patch).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/' + supplier.id,
      { expectedVersion: 1, changes: { termsText: null } },
      { headers: { 'Idempotency-Key': 'edit-attempt' } })
  })

  it.each(['ARCHIVED', 'ACTIVE'] as const)('changes status to %s using PATCH, not DELETE', async status => {
    vi.mocked(http.patch).mockResolvedValue({ data: { ...supplier, status, version: 2 } })
    await suppliersApi.update(supplier.id, { expectedVersion: 1, changes: { status } }, 'state-attempt')
    expect(http.patch).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/' + supplier.id,
      { expectedVersion: 1, changes: { status } },
      { headers: { 'Idempotency-Key': 'state-attempt' } })
  })

  it('deletes with a closed CAS body and caller key, returning void on 204', async () => {
    vi.mocked(http.delete).mockResolvedValue({ status: 204, data: '' })
    const input = { expectedVersion: 3, actorId: 'ignored' }
    expect(await suppliersApi.delete('id/encoded', input, 'delete-attempt')).toBeUndefined()
    expect(http.delete).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/id%2Fencoded', {
      data: { expectedVersion: 3 }, headers: { 'Idempotency-Key': 'delete-attempt' },
    })
  })

  it('propagates an uncertain transport result without generating a retry', async () => {
    const error = new Error('Network unavailable')
    vi.mocked(http.post).mockRejectedValue(error)
    await expect(suppliersApi.create({
      displayName: supplier.displayName, termsText: null, status: 'ACTIVE',
    }, 'same-attempt')).rejects.toBe(error)
    expect(http.post).toHaveBeenCalledTimes(1)
  })
})

describe('supplier command cancellation', () => {
  it('forwards the attempt signal on every command so a credential-refresh replay can be cancelled', async () => {
    const signal = new AbortController().signal
    vi.mocked(http.post).mockResolvedValue({ data: supplier })
    vi.mocked(http.patch).mockResolvedValue({ data: supplier })
    vi.mocked(http.delete).mockResolvedValue({ status: 204, data: '' })
    await suppliersApi.create({ displayName: 'A', termsText: null, status: 'ACTIVE' }, 'k1', signal)
    await suppliersApi.update('id', { expectedVersion: 1, changes: { termsText: null } }, 'k2', signal)
    await suppliersApi.delete('id', { expectedVersion: 1 }, 'k3', signal)
    expect(vi.mocked(http.post).mock.calls[0]![2]).toMatchObject({ signal })
    expect(vi.mocked(http.patch).mock.calls[0]![2]).toMatchObject({ signal })
    expect(vi.mocked(http.delete).mock.calls[0]![1]).toMatchObject({ signal })
  })
})

// D29 / COMPRAS-07: optional contact details travel only when the form sends them; null clears a value.
describe('supplier contact details', () => {
  beforeEach(() => vi.resetAllMocks())
  it('creates with the contact details when given', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: supplier })
    await suppliersApi.create({ displayName: 'A', termsText: null, status: 'ACTIVE', contactName: 'Laura', phone: '55 1234 5678', email: null }, 'k')
    expect(http.post).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers', {
      displayName: 'A', termsText: null, status: 'ACTIVE', contactName: 'Laura', phone: '55 1234 5678', email: null,
    }, { headers: { 'Idempotency-Key': 'k' } })
  })
  it('patches contact changes, including null to clear', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: supplier })
    await suppliersApi.update('id', { expectedVersion: 2, changes: { email: 'ventas@proveedor.mx', phone: null } }, 'k')
    expect(http.patch).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/id',
      { expectedVersion: 2, changes: { phone: null, email: 'ventas@proveedor.mx' } }, { headers: { 'Idempotency-Key': 'k' } })
  })
})

// D28 / COMPRAS-06: the server says which suppliers already carry a name.
describe('supplier name check', () => {
  beforeEach(() => vi.resetAllMocks())
  it('asks the name check with the supplier being edited excluded', async () => {
    const signal = new AbortController().signal
    const answer = { displayName: 'Centro', duplicates: [{ id: 'x', displayName: 'Centro', status: 'ARCHIVED' }] }
    vi.mocked(http.get).mockResolvedValue({ data: answer })
    expect(await suppliersApi.nameCheck('Centro', 'me', signal)).toEqual(answer)
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/name-check', { params: { displayName: 'Centro', excludeId: 'me' }, signal })
  })
  it('leaves excludeId out for a new supplier', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { displayName: 'Centro', duplicates: [] } })
    await suppliersApi.nameCheck('Centro')
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/name-check', { params: { displayName: 'Centro' }, signal: undefined })
  })
})

// COMPRAS-20
describe('supplier history', () => {
  beforeEach(() => vi.resetAllMocks())
  it('reads the history of one supplier', async () => {
    const page = { supplierId: 'a/b', items: [] }
    vi.mocked(http.get).mockResolvedValue({ data: page })
    const signal = new AbortController().signal
    expect(await suppliersApi.history('a/b', signal)).toEqual(page)
    expect(http.get).toHaveBeenCalledExactlyOnceWith('/procurement/suppliers/a%2Fb/history', { signal })
  })
})
