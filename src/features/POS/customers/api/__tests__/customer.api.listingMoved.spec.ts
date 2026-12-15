// ODD move-user-customer T4 (backend in progress after 80335f2c): `movedTo { tenantId, name, customerId }`
// on GET /customers/listing rows. Absent or null = the row is exactly as before.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { customerApi } from '../customer.api'

vi.mock('@/core/shared/api/http', () => ({ http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))
const get = vi.mocked(http.get)
const ROW = { id: 'c-1', firstName: 'Prueba', lastName: 'Mover', createdAt: '2026-12-15T00:00:00Z', archivedAt: '2026-12-15T00:00:00Z' }
beforeEach(() => get.mockReset())

describe('listing rows with movedTo', () => {
  it('maps movedTo to movedToBranch; null or absent adds nothing', async () => {
    get.mockResolvedValue({
      data: {
        data: [
          { ...ROW, movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } },
          { ...ROW, id: 'c-2', movedTo: null },
          { ...ROW, id: 'c-3' },
        ],
        pagination: { page: 1, limit: 50, total: 3, totalPages: 1 },
      },
    })
    const page = await customerApi.listCustomersListing({ page: 1, limit: 50 } as never)
    expect(page.data[0]!.movedToBranch).toEqual({ tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' })
    expect('movedToBranch' in page.data[1]!).toBe(false)
    expect('movedToBranch' in page.data[2]!).toBe(false)
  })
})
