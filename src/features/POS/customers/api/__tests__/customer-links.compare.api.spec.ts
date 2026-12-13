/**
 * linked-customers T3b part A (handoff 76 §5.4 compare): `GET /customer-links/decisions/:id/compare`.
 * Two sides, this branch first; `NONE` keeps only the name and the branch (S5, no `fields`); a phone
 * without read:CustomerPhone there reads redacted; malformed values fall back to «nothing».
 * Never any money (the server sends none, and the reader keeps only the documented fields).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { customerLinksApi } from '../customer-links.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.clearAllMocks())

describe('GET /customer-links/decisions/:id/compare (§5.4)', () => {
  it('reads both sides; NONE keeps the name and branch only', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        decisionId: 'd1',
        status: 'PENDING',
        matchedBy: ['PHONE'],
        sides: [
          {
            tenantId: 'centro', branchName: 'Centro', access: 'READ', customerId: 'c1', customerName: 'Roberto Pérez',
            fields: {
              phone: { phoneCountryCode: '52', phone: '5512345678' }, email: 'roberto@mail.mx', rfc: 'PERR800101AB1',
              firstAddress: { street: 'Juárez', exteriorNumber: '10', neighborhood: 'Centro', city: 'Puebla', state: 'Puebla', zipCode: '72000' },
              petsCount: 2, createdAt: '2026-03-04T05:06:07.000Z', lastPurchaseAt: '2026-11-20T12:00:00.000Z',
              storeCreditBalanceCents: 99900,
            },
          },
          { tenantId: 'norte', branchName: 'Norte', access: 'NONE', customerId: 'leak', customerName: 'Beto Pérez', fields: { email: 'leak@x.mx' } },
        ],
      },
    })
    const compare = await customerLinksApi.compareDecision('d1')
    expect(http.get).toHaveBeenCalledWith('/customer-links/decisions/d1/compare')
    expect(compare).toEqual({
      decisionId: 'd1',
      status: 'PENDING',
      matchedBy: ['PHONE'],
      sides: [
        {
          tenantId: 'centro', branchName: 'Centro', access: 'READ', customerId: 'c1', customerName: 'Roberto Pérez',
          fields: {
            phone: { kind: 'value', phoneCountryCode: '52', phone: '5512345678' },
            email: 'roberto@mail.mx',
            rfc: 'PERR800101AB1',
            firstAddress: { street: 'Juárez', exteriorNumber: '10', neighborhood: 'Centro', city: 'Puebla', state: 'Puebla', zipCode: '72000' },
            petsCount: 2,
            createdAt: '2026-03-04T05:06:07.000Z',
            lastPurchaseAt: '2026-11-20T12:00:00.000Z',
          },
        },
        { tenantId: 'norte', branchName: 'Norte', access: 'NONE', customerId: null, customerName: 'Beto Pérez', fields: null },
      ],
    })
  })

  it('a redacted phone, absent values and an unknown access read safely', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        decisionId: 'd2', status: 'DISTINCT', matchedBy: ['EMAIL'],
        sides: [
          { tenantId: 'centro', branchName: 'Centro', access: 'READ', customerId: 'c1', customerName: 'Ana', fields: { phone: { redacted: true }, email: null, petsCount: 'x' } },
          { tenantId: 'sur', branchName: 'Sur', access: 'ADMIN', customerId: 'c9', customerName: 'Ana L.', fields: { phone: null } },
        ],
      },
    })
    const compare = await customerLinksApi.compareDecision('d2')
    expect(compare.sides[0]!.fields).toEqual({
      phone: { kind: 'redacted' }, email: null, rfc: null, firstAddress: null, petsCount: null, createdAt: null, lastPurchaseAt: null,
    })
    expect(compare.sides[1]).toEqual({ tenantId: 'sur', branchName: 'Sur', access: 'NONE', customerId: null, customerName: 'Ana L.', fields: null })
  })

  it('a malformed body throws (the row shows its error with «Reintentar»)', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { sides: [] } })
    await expect(customerLinksApi.compareDecision('d3')).rejects.toThrow('COMPARE_MALFORMED')
  })
})
