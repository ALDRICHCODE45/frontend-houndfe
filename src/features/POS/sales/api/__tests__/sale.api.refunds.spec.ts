// Handoff 74 §5: the refunds list, detail, CLABE reveal, deductions and destination PATCHes, and the
// settlement changes (bank_transfer, status/version in the response). Old refunds keep parsing.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

import { http } from '@/core/shared/api/http'
import { saleApi } from '../sale.api'
import {
  legacyRow,
  listResponse,
  newRefund,
  REFUND_ID,
  refundDetail,
  t2PatchResponse,
  t3History,
  t3SettledRow,
  t3ZeroNetRow,
} from '@/features/POS/refunds/__tests__/fixtures'

const get = vi.mocked(http.get)
const post = vi.mocked(http.post)
const patch = vi.mocked(http.patch)

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  patch.mockReset()
})

describe('saleApi.listRefunds (GET /sales/refunds, §5.2)', () => {
  it('rebuilds the closed query: page, limit, status, filters and a trimmed q', async () => {
    get.mockResolvedValue({ data: listResponse() })
    await saleApi.listRefunds({
      page: 1,
      limit: 20,
      status: 'OPEN',
      destination: 'BANK_TRANSFER',
      canceledVia: 'BOT',
      q: '  A-2612 ',
      tenantId: 'leak',
    } as never)

    expect(get).toHaveBeenCalledWith('/sales/refunds', {
      params: { page: 1, limit: 20, status: 'OPEN', destination: 'BANK_TRANSFER', canceledVia: 'BOT', q: 'A-2612' },
      signal: undefined,
    })
  })

  it('omits empty filters and a blank q, and caps q at 100 characters', async () => {
    get.mockResolvedValue({
      data: listResponse([], { pagination: { page: 2, limit: 20, total: 0, totalPages: 0 } }),
    })
    await saleApi.listRefunds({ page: 2, limit: 20, status: 'SETTLED', q: '   ' })
    expect(get.mock.calls[0]![1]).toEqual({ params: { page: 2, limit: 20, status: 'SETTLED' }, signal: undefined })

    get.mockResolvedValue({ data: listResponse() })
    await saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN', q: 'x'.repeat(130) })
    expect((get.mock.calls[1]![1] as { params: { q: string } }).params.q).toHaveLength(100)
  })

  it('decodes the §5.1 rows and the branch counts', async () => {
    get.mockResolvedValue({ data: listResponse() })
    const result = await saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN' })
    expect(result.counts).toEqual({ pending: 5, partiallySettled: 2 })
    expect(result.data[0]).toMatchObject({
      id: REFUND_ID,
      status: 'PARTIALLY_SETTLED',
      grossCents: 89800,
      netCents: 79900,
      destination: { type: 'BANK_TRANSFER', clabeLast4: '7891' },
    })
  })

  // L3: counts add `settled`; a count key the FE does not know yet never breaks the page.
  it('reads counts.settled and drops unknown count keys instead of rejecting the page', async () => {
    get.mockResolvedValue({ data: listResponse(undefined, { counts: { pending: 5, partiallySettled: 2, settled: 31, overdue: 4 } }) })
    const result = await saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN' })
    expect(result.counts).toEqual({ pending: 5, partiallySettled: 2, settled: 31 })
    expect(result.data).toHaveLength(1)
  })

  it('accepts STORE_CREDIT and null destinations, SETTLED rows and a store-credit payout', async () => {
    get.mockResolvedValue({
      data: listResponse([
        newRefund({ destination: { type: 'STORE_CREDIT' }, status: 'SETTLED', remainingCents: 0, outstandingCents: 0, settledCents: 79900, settledAt: '2026-12-10T18:02:12.000Z' }),
        newRefund({ id: 'r2', destination: null, canceledVia: 'POS' }),
        newRefund({ id: 'r3', origin: 'STORE_CREDIT_PAYOUT', sale: null, saleId: null, canceledVia: null, cancelReason: null, reason: null, method: null, customer: null }),
      ]),
    })
    const result = await saleApi.listRefunds({ page: 1, limit: 20, status: 'ALL' })
    expect(result.data.map((row) => row.destination?.type ?? null)).toEqual(['STORE_CREDIT', null, 'BANK_TRANSFER'])
  })

  it('rejects a full CLABE in the list, an unknown destination or an inconsistent net', async () => {
    const withClabe = newRefund({
      destination: { type: 'BANK_TRANSFER', holderName: 'J', bankName: null, clabeLast4: '7891', clabe: '012180001234567891' },
    })
    get.mockResolvedValue({ data: listResponse([withClabe]) })
    await expect(saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN' })).rejects.toThrow()

    get.mockResolvedValue({ data: listResponse([newRefund({ destination: { type: 'PAYPAL' } })]) })
    await expect(saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN' })).rejects.toThrow()

    get.mockResolvedValue({ data: listResponse([newRefund({ netCents: 70000 })]) })
    await expect(saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN' })).rejects.toThrow()

    get.mockResolvedValue({ data: listResponse([newRefund({ remainingCents: 1 })]) })
    await expect(saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN' })).rejects.toThrow()
  })

  it('rejects a response without counts', async () => {
    const body = listResponse()
    delete body.counts
    get.mockResolvedValue({ data: body })
    await expect(saleApi.listRefunds({ page: 1, limit: 20, status: 'OPEN' })).rejects.toThrow()
  })
})

describe('saleApi.listPendingRefunds keeps old refunds and takes the T1–T3 fields (§5.2)', () => {
  const pending = (rows: Record<string, unknown>[]) => ({
    data: rows,
    pagination: { page: 1, limit: 20, total: rows.length, totalPages: rows.length ? 1 : 0 },
  })

  it('parses a pre-T1 row (one per payment, no new fields)', async () => {
    get.mockResolvedValue({ data: pending([legacyRow()]) })
    const result = await saleApi.listPendingRefunds({ page: 1, limit: 20 })
    expect(result.data[0]).toEqual(legacyRow())
  })

  it('parses a T3 row with the new fields, a PARTIALLY_SETTLED status and bank_transfer', async () => {
    get.mockResolvedValue({ data: pending([newRefund()]) })
    const result = await saleApi.listPendingRefunds({ page: 1, limit: 20 })
    expect(result.data[0]).toMatchObject({ status: 'PARTIALLY_SETTLED', grossCents: 89800 })
  })

  it('accepts bank_transfer and store_credit methods', async () => {
    for (const method of ['bank_transfer', 'store_credit']) {
      get.mockResolvedValue({ data: pending([legacyRow({ method })]) })
      await expect(saleApi.listPendingRefunds({ page: 1, limit: 20 })).resolves.toBeDefined()
    }
  })

  it('still rejects SETTLED in the open queue and unknown keys', async () => {
    get.mockResolvedValue({ data: pending([legacyRow({ status: 'SETTLED' })]) })
    await expect(saleApi.listPendingRefunds({ page: 1, limit: 20 })).rejects.toThrow()
    get.mockResolvedValue({ data: pending([legacyRow({ currency: 'MXN' })]) })
    await expect(saleApi.listPendingRefunds({ page: 1, limit: 20 })).rejects.toThrow()
  })
})

describe('saleApi.getRefund (§5.3)', () => {
  it('GETs the detail with its history', async () => {
    get.mockResolvedValue({ data: refundDetail() })
    const result = await saleApi.getRefund(REFUND_ID)
    expect(get).toHaveBeenCalledWith(`/sales/refunds/${REFUND_ID}`, { signal: undefined })
    expect(result.history.map((entry) => entry.action)).toEqual(['DEDUCTIONS_CHANGED', 'SETTLEMENT', 'CREATED'])
  })

  it('rejects a detail of another refund', async () => {
    get.mockResolvedValue({ data: refundDetail({ id: 'other' }) })
    await expect(saleApi.getRefund(REFUND_ID)).rejects.toThrow()
  })
})

describe('saleApi.revealRefundBankDetails (§5.3)', () => {
  it('POSTs without a body and returns the full CLABE', async () => {
    post.mockResolvedValue({
      data: { clabe: '012180001234567891', holderName: 'Juan Pérez López', bankName: 'BBVA MEXICO' },
    })
    const result = await saleApi.revealRefundBankDetails(REFUND_ID)
    expect(post).toHaveBeenCalledWith(`/sales/refunds/${REFUND_ID}/bank-details/reveal`)
    expect(result.clabe).toBe('012180001234567891')
  })

  it('rejects a CLABE that is not 18 digits', async () => {
    post.mockResolvedValue({ data: { clabe: '0121', holderName: 'J', bankName: null } })
    await expect(saleApi.revealRefundBankDetails(REFUND_ID)).rejects.toThrow()
  })
})

describe('saleApi.updateRefundDeductions (§5.4)', () => {
  it('PATCHes the closed body with expectedVersion and decodes the refund', async () => {
    patch.mockResolvedValue({ data: newRefund({ version: 4 }) })
    const result = await saleApi.updateRefundDeductions(REFUND_ID, {
      expectedVersion: 3,
      reason: '  Se acordó cobrar solo el 5 % ',
      deductions: [
        { kind: 'PERCENT', percent: 5, reason: 'Acuerdo' },
        { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa de regalo abierta', reason: 'Bolsa abierta' },
        { kind: 'SHIPPING' },
      ],
      extra: 'never',
    } as never)

    expect(patch).toHaveBeenCalledWith(`/sales/refunds/${REFUND_ID}/deductions`, {
      expectedVersion: 3,
      reason: 'Se acordó cobrar solo el 5 %',
      deductions: [
        { kind: 'PERCENT', percent: 5, reason: 'Acuerdo' },
        { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa de regalo abierta', reason: 'Bolsa abierta' },
        { kind: 'SHIPPING' },
      ],
    })
    expect(result.version).toBe(4)
  })

  // Backend T2 (dev): the PATCH is a full replace {expectedVersion, reason, deductions} and rejects
  // unknown keys; `removedDeductions` arrives optional in backend T3. Until then it never goes out.
  // T10 / doc 74 §5.4 + «Diferencias (T3)»: `removedDeductions[]` {kind, reason} is optional again
  // (8bf3abf4 held it back for T2). The exact §5.4 sample.
  it('sends removedDeductions {kind, reason} (trimmed) when one was removed, and omits an empty one', async () => {
    patch.mockResolvedValue({ data: newRefund({ version: 4 }) })
    await saleApi.updateRefundDeductions(REFUND_ID, {
      expectedVersion: 3,
      reason: 'Acuerdo con el cliente',
      deductions: [{ kind: 'MANUAL', amountCents: 1000, note: 'Bolsa' }],
      removedDeductions: [{ kind: 'SHIPPING', reason: ' Cortesía de envío ' }],
    })
    expect(patch).toHaveBeenCalledWith(`/sales/refunds/${REFUND_ID}/deductions`, {
      expectedVersion: 3,
      reason: 'Acuerdo con el cliente',
      deductions: [{ kind: 'MANUAL', amountCents: 1000, note: 'Bolsa' }],
      removedDeductions: [{ kind: 'SHIPPING', reason: 'Cortesía de envío' }],
    })

    await saleApi.updateRefundDeductions(REFUND_ID, { expectedVersion: 3, reason: 'x', deductions: [], removedDeductions: [] })
    expect(patch.mock.calls[1]![1]).toEqual({ expectedVersion: 3, reason: 'x', deductions: [] })
  })
})

// T10 / doc 74 «Diferencias (T3)» #5–#8: the exact T3 shapes parse through the strict schemas.
describe('refunds v2 shapes (T3)', () => {
  it('a page with counts {pending, partiallySettled, settled}, full phone, byUser null, settledAt and a net-0 SETTLED row', async () => {
    get.mockResolvedValue({
      data: listResponse([t3SettledRow(), t3ZeroNetRow()], { counts: { pending: 4, partiallySettled: 1, settled: 12 } }),
    })
    const page = await saleApi.listRefunds({ page: 1, limit: 20, status: 'SETTLED' })
    expect(page.counts).toEqual({ pending: 4, partiallySettled: 1, settled: 12 })
    expect(page.data[0]).toMatchObject({ customer: { phone: '+525512349931' }, originalMethods: ['transfer', 'cash'], settledAt: '2026-12-11T10:00:00.000Z' })
    expect(page.data[0]!.settlements[0]!.byUser).toBeNull()
    expect(page.data[1]).toMatchObject({ status: 'SETTLED', netCents: 0, settledCents: 0, settledAt: '2026-12-10T18:02:11.000Z' })
  })

  it('a detail with one history entry of each type (STORE_CREDITED of T4 included)', async () => {
    get.mockResolvedValue({ data: refundDetail({ history: t3History() }) })
    const detail = await saleApi.getRefund(REFUND_ID)
    expect(detail.history.map((entry) => entry.action)).toEqual([
      'STORE_CREDITED', 'BANK_DETAILS_REVEALED', 'SETTLEMENT', 'DESTINATION_CHANGED', 'DEDUCTIONS_CHANGED', 'CREATED',
    ])
  })

  it('PATCH deductions and PATCH destination answer the full §5.1 object without history', async () => {
    patch.mockResolvedValue({ data: t3SettledRow({ id: REFUND_ID }) })
    expect((await saleApi.updateRefundDeductions(REFUND_ID, { expectedVersion: 4, reason: 'x', deductions: [] })).version).toBe(5)
    patch.mockResolvedValue({ data: newRefund({ version: 5, destination: { type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: null, clabeLast4: '1234' } }) })
    const changed = await saleApi.updateRefundDestination(REFUND_ID, {
      expectedVersion: 4,
      reason: 'Otra cuenta',
      destination: { type: 'BANK_TRANSFER', clabe: '002180700123456788', holderName: 'Juan Pérez López' },
    })
    expect(changed.destination).toEqual({ type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: null, clabeLast4: '1234' })
  })
})

// T9 / doc 74 «Diferencias (T2)» #10: backend T2 answers a partial refund until T3.
describe('saleApi.updateRefundDeductions — the T2 answer', () => {
  it('parses the exact T2 partial refund (strict: no other §5.1 field)', async () => {
    patch.mockResolvedValue({ data: t2PatchResponse() })
    const result = await saleApi.updateRefundDeductions(REFUND_ID, { expectedVersion: 3, reason: 'Acuerdo', deductions: [{ kind: 'PERCENT', percent: 5, reason: 'Acuerdo' }] })
    expect(result).toMatchObject({ id: REFUND_ID, version: 4, netCents: 85310, amountCents: 85310, remainingCents: 45310 })
  })

  it('still rejects an unknown key, another refund or broken money', async () => {
    patch.mockResolvedValue({ data: t2PatchResponse({ clabe: '012180001234567891' }) })
    await expect(saleApi.updateRefundDeductions(REFUND_ID, { expectedVersion: 3, reason: 'x', deductions: [] })).rejects.toThrow()
    patch.mockResolvedValue({ data: t2PatchResponse({ id: 'other' }) })
    await expect(saleApi.updateRefundDeductions(REFUND_ID, { expectedVersion: 3, reason: 'x', deductions: [] })).rejects.toThrow()
    patch.mockResolvedValue({ data: t2PatchResponse({ amountCents: 1 }) })
    await expect(saleApi.updateRefundDeductions(REFUND_ID, { expectedVersion: 3, reason: 'x', deductions: [] })).rejects.toThrow()
  })

  it('still parses the full §5.1 refund (T3)', async () => {
    patch.mockResolvedValue({ data: newRefund({ version: 4 }) })
    expect((await saleApi.updateRefundDeductions(REFUND_ID, { expectedVersion: 3, reason: 'x', deductions: [] })).version).toBe(4)
  })
})

describe('saleApi.updateRefundDestination (§5.5)', () => {
  it('PATCHes BANK_TRANSFER with the CLABE digits and the trimmed holder', async () => {
    patch.mockResolvedValue({ data: newRefund({ version: 5 }) })
    await saleApi.updateRefundDestination(REFUND_ID, {
      expectedVersion: 4,
      reason: 'El cliente mandó otra cuenta',
      destination: { type: 'BANK_TRANSFER', clabe: '0021 8070 0123 4567 81', holderName: ' Juan Pérez López ' },
    })
    expect(patch).toHaveBeenCalledWith(`/sales/refunds/${REFUND_ID}/destination`, {
      expectedVersion: 4,
      reason: 'El cliente mandó otra cuenta',
      destination: { type: 'BANK_TRANSFER', clabe: '002180700123456781', holderName: 'Juan Pérez López' },
    })
  })

  it('PATCHes STORE_CREDIT without bank fields', async () => {
    patch.mockResolvedValue({ data: newRefund({ destination: { type: 'STORE_CREDIT' } }) })
    await saleApi.updateRefundDestination(REFUND_ID, {
      expectedVersion: 4,
      reason: 'Prefiere saldo a favor',
      destination: { type: 'STORE_CREDIT', clabe: 'x', holderName: 'y' } as never,
    })
    expect(patch.mock.calls[0]![1]).toEqual({
      expectedVersion: 4,
      reason: 'Prefiere saldo a favor',
      destination: { type: 'STORE_CREDIT' },
    })
  })
})

describe('saleApi.settleRefund (§5.6 changes)', () => {
  const RESPONSE = {
    settlementId: 's1',
    refundId: REFUND_ID,
    saleId: 'sale',
    amountCents: 39900,
    method: 'bank_transfer',
    reference: 'SPEI 1',
    settledAt: '2026-12-11T16:30:00.000Z',
    settledCents: 79900,
    outstandingCents: 0,
  }

  it('accepts bank_transfer and the new status and version', async () => {
    post.mockResolvedValue({ data: { ...RESPONSE, status: 'SETTLED', version: 5 } })
    const result = await saleApi.settleRefund(
      REFUND_ID,
      { amountCents: 39900, method: 'bank_transfer', reference: 'SPEI 1', settledAt: '2026-12-11T10:30:00-06:00' },
      'key',
    )
    expect(result).toMatchObject({ status: 'SETTLED', version: 5 })
  })

  it('still accepts the old response without them', async () => {
    post.mockResolvedValue({ data: RESPONSE })
    await expect(
      saleApi.settleRefund(REFUND_ID, { amountCents: 1, method: 'cash', settledAt: '2026-12-11T10:30:00-06:00' }, 'k'),
    ).resolves.toBeDefined()
  })
})
