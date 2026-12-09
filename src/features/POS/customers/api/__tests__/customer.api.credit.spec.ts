// customer-credit T1 (handoff 72 §3–§4): the credit block on reads and the credit PATCH body.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpGet = vi.fn()
const httpPatch = vi.fn()
beforeEach(() => vi.clearAllMocks())

vi.mock('@/core/shared/api/http', () => ({
  http: {
    post: vi.fn(),
    get: (...args: unknown[]) => httpGet(...args),
    patch: (...args: unknown[]) => httpPatch(...args),
    delete: vi.fn(),
  },
}))

const { customerApi } = await import('../customer.api')

const CREDIT = {
  enabled: true,
  limitCents: 10000,
  days: 15,
  note: null,
  openDebtCents: 5000,
  overdueDebtCents: 3000,
  availableCents: 5000,
  source: 'BRANCH',
}

const detail = (over: Record<string, unknown> = {}) => ({
  id: 'c-1',
  firstName: 'Ana',
  lastName: 'López',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
})

describe('GET /customers/:id credit', () => {
  it('maps the credit block and the own credit values', async () => {
    httpGet.mockResolvedValue({
      data: detail({ credit: CREDIT, creditEnabled: null, creditLimitCents: null, creditDays: 30, creditNote: '' }),
    })
    const customer = await customerApi.getById('c-1')
    expect(customer.credit).toEqual(CREDIT)
    expect(customer.creditSettings).toEqual({ creditEnabled: null, creditLimitCents: null, creditDays: 30, creditNote: null })
  })

  it('leaves both absent when the response has no credit keys (no access, or an older backend)', async () => {
    httpGet.mockResolvedValue({ data: detail() })
    const customer = await customerApi.getById('c-1')
    expect(customer).not.toHaveProperty('credit')
    expect(customer).not.toHaveProperty('creditSettings')
  })
})

describe('GET /customers/listing credit', () => {
  it('keeps the row block, absent when not sent', async () => {
    httpGet.mockResolvedValue({
      data: {
        data: [
          { id: 'c-1', firstName: 'Ana', lastName: null, isTrusted: false, createdAt: '', activePetsCount: 0, petSpecies: [], matchedPetName: null, credit: CREDIT },
          { id: 'c-2', firstName: 'Beto', lastName: null, isTrusted: false, createdAt: '', activePetsCount: 0, petSpecies: [], matchedPetName: null },
        ],
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
        filterSummary: { count: 2 },
      },
    })
    const page = await customerApi.listCustomersListing({ page: 1, limit: 20 })
    expect(page.data[0]!.credit).toEqual(CREDIT)
    expect(page.data[1]).not.toHaveProperty('credit')
  })
})

describe('PATCH /customers/:id credit', () => {
  it('sends only the credit keys given (null = back to the branch), nothing else', async () => {
    httpPatch.mockResolvedValue({ data: detail({ credit: CREDIT }) })
    await customerApi.updateCredit('c-1', {
      creditLimitCents: null,
      creditDays: 20,
      firstName: 'X',
    } as never)
    expect(httpPatch).toHaveBeenCalledWith('/customers/c-1', { creditLimitCents: null, creditDays: 20 })
  })
})

describe('POST/PATCH responses carry the own values (handoff 72 §4)', () => {
  it('maps the root credit fields of a PATCH answer', async () => {
    httpPatch.mockResolvedValue({
      data: detail({ credit: CREDIT, creditEnabled: false, creditLimitCents: 2000, creditDays: null, creditNote: 'Paga los viernes' }),
    })
    const saved = await customerApi.updateCredit('c-1', { creditEnabled: false })
    expect(saved.creditSettings).toEqual({ creditEnabled: false, creditLimitCents: 2000, creditDays: null, creditNote: 'Paga los viernes' })
  })
})
