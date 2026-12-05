import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomerAddressBackendResponse, CustomerBackendResponse } from '../../interfaces/customer.types'

// Audit handoff 49 (D14, D26): archive/restore, `archivedAt`/`archivedBy`, the three new address fields.
const httpPost = vi.fn()
const httpGet = vi.fn()
const httpPatch = vi.fn()
beforeEach(() => vi.clearAllMocks())

vi.mock('@/core/shared/api/http', () => ({
  http: {
    post: (...args: unknown[]) => httpPost(...args),
    get: (...args: unknown[]) => httpGet(...args),
    patch: (...args: unknown[]) => httpPatch(...args),
    delete: vi.fn(),
  },
}))

const { customerApi } = await import('../customer.api')

const customer = (overrides: Partial<CustomerBackendResponse> = {}): CustomerBackendResponse => ({
  id: 'c-1',
  firstName: 'Rosa',
  lastName: 'Pérez',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const address = (overrides: Partial<CustomerAddressBackendResponse> = {}): CustomerAddressBackendResponse => ({
  id: 'a-1',
  customerId: 'c-1',
  street: 'Padre Mier',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('customerApi archive / restore (handoff 49 §1.2)', () => {
  it('POSTs /customers/:id/archive without a body and maps the archived customer', async () => {
    httpPost.mockResolvedValue({
      data: customer({ archivedAt: '2026-12-05T18:00:00.000Z', archivedBy: 'u-1', activePetsCount: 1 }),
    })
    const archived = await customerApi.archive('c-1')
    expect(httpPost).toHaveBeenCalledWith('/customers/c-1/archive')
    expect(archived).toMatchObject({ id: 'c-1', archivedAt: '2026-12-05T18:00:00.000Z', archivedBy: 'u-1', activePetsCount: 1 })
  })

  it('POSTs /customers/:id/restore and maps the cleared archive fields', async () => {
    httpPost.mockResolvedValue({ data: customer({ archivedAt: null, archivedBy: null }) })
    const restored = await customerApi.restore('c-1')
    expect(httpPost).toHaveBeenCalledWith('/customers/c-1/restore')
    expect(restored).toMatchObject({ archivedAt: null, archivedBy: null })
  })

  it('a detail without the fields (older responses) reads as not archived', async () => {
    httpGet.mockResolvedValue({ data: customer() })
    const detail = await customerApi.getById('c-1')
    expect(detail.archivedAt).toBeNull()
    expect(detail.archivedBy).toBeNull()
  })
})

describe('customerApi address references, receiver phone and label (handoff 49 §2, D26)', () => {
  it('maps visualReferences, carrierPhone and label of every address read', async () => {
    httpGet.mockResolvedValue({
      data: customer({
        addresses: [address({ visualReferences: 'Portón verde', carrierPhone: '55 1234 9901', label: 'Casa' })],
      }),
    })
    const detail = await customerApi.getById('c-1')
    expect(detail.addresses[0]).toMatchObject({
      visualReferences: 'Portón verde',
      carrierPhone: '55 1234 9901',
      label: 'Casa',
    })
  })

  it('normalizes absent fields to null', async () => {
    httpPost.mockResolvedValue({ data: address() })
    const created = await customerApi.createAddress('c-1', { street: 'Padre Mier' })
    expect(created).toMatchObject({ visualReferences: null, carrierPhone: null, label: null })
  })
})
