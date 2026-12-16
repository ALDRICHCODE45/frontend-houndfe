// ODD move-user-customer T4 (doc 80 §4.4): `movedTo` / `movedFrom` on the detail and `movedTo` on the
// POS search rows (customers archived by a move come back with it; the rest stays as before).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { customerApi } from '../customer.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const get = vi.mocked(http.get)
const BASE = { id: 'c-1', firstName: 'Mariana', lastName: 'Torres', createdAt: '2026-11-03T10:00:00Z', updatedAt: '2026-12-15T10:00:00Z' }

beforeEach(() => get.mockReset())

describe('GET /customers/:id with a move trail', () => {
  it('the archived origin carries movedTo', async () => {
    get.mockResolvedValue({
      data: {
        ...BASE,
        archivedAt: '2026-12-15T17:07:00Z',
        movedTo: { tenantId: 'norte', tenantName: 'Sucursal Norte', customerId: 'n-9', movedAt: '2026-12-15T17:07:00Z', reason: 'Por error', movedBy: { id: 'u-2', name: 'Laura Méndez' } },
      },
    })
    const customer = await customerApi.getById('c-1')
    expect(customer.movedTo).toMatchObject({ tenantName: 'Sucursal Norte', customerId: 'n-9', movedBy: { name: 'Laura Méndez' } })
    expect(customer.movedFrom).toBeUndefined()
  })

  it('the destination carries movedFrom', async () => {
    get.mockResolvedValue({ data: { ...BASE, movedFrom: { tenantId: 'centro', tenantName: 'Sucursal Centro', customerId: 'c-0', movedAt: '2026-12-15T17:07:00Z' } } })
    const customer = await customerApi.getById('c-1')
    expect(customer.movedFrom).toMatchObject({ tenantId: 'centro', tenantName: 'Sucursal Centro', customerId: 'c-0' })
  })

  it('without a trail the detail is exactly as before (no keys added)', async () => {
    get.mockResolvedValue({ data: { ...BASE, movedTo: { nope: 1 } } })
    const customer = await customerApi.getById('c-1')
    expect('movedTo' in customer).toBe(false)
    expect('movedFrom' in customer).toBe(false)
  })
})

describe('GET /customers search rows (§4.4 «Búsqueda del POS»)', () => {
  it('a moved customer row says where it went; the others carry nothing new', async () => {
    get.mockResolvedValue({
      data: {
        data: [
          { ...BASE, movedTo: { tenantId: 'norte', name: 'Sucursal Norte', customerId: 'n-9' } },
          { ...BASE, id: 'c-2', firstName: 'Roberto', movedTo: null },
        ],
        meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
      },
    })
    const page = await customerApi.getPaginated({ pageIndex: 0, pageSize: 100, globalFilter: 'mar' })
    expect(page.data[0]!.movedToBranch).toEqual({ tenantId: 'norte', name: 'Sucursal Norte', customerId: 'n-9' })
    expect('movedToBranch' in page.data[1]!).toBe(false)
  })
})
