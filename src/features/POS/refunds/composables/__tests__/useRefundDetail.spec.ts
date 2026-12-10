import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { apiError, newRefund, REFUND_ID, refundDetail } from '../../__tests__/fixtures'
import { withQuery } from './withQuery'

vi.mock('@/features/POS/sales/api/sale.api', () => ({
  saleApi: {
    getRefund: vi.fn(),
    updateRefundDeductions: vi.fn(),
    updateRefundDestination: vi.fn(),
    revealRefundBankDetails: vi.fn(),
  },
}))

import { saleApi } from '@/features/POS/sales/api/sale.api'
import { useBankDetailsReveal, useRefundDetail } from '../useRefundDetail'

const getRefund = vi.mocked(saleApi.getRefund)
const patchDeductions = vi.mocked(saleApi.updateRefundDeductions)
const patchDestination = vi.mocked(saleApi.updateRefundDestination)
const reveal = vi.mocked(saleApi.revealRefundBankDetails)

function setup() {
  const refundId = ref<string | null>(REFUND_ID)
  const { result, client } = withQuery(() =>
    useRefundDetail({ tenantId: 'tenant-1', refundId, enabled: true, fallback: () => null }),
  )
  return { result, client, refundId }
}

describe('useRefundDetail (§5.3–§5.5)', () => {
  beforeEach(() => {
    getRefund.mockReset()
    patchDeductions.mockReset()
    patchDestination.mockReset()
    getRefund.mockResolvedValue(refundDetail() as never)
  })

  it('loads the detail with its history', async () => {
    const { result } = setup()
    await flushPromises()
    expect(getRefund).toHaveBeenCalledWith(REFUND_ID, expect.anything())
    expect(result.refund.value).toMatchObject({ grossCents: 89800, version: 3 })
    expect(result.history.value).toHaveLength(3)
  })

  it('PATCHes deductions with the version it shows and refreshes after saving', async () => {
    patchDeductions.mockResolvedValue(newRefund({ version: 4 }) as never)
    const { result } = setup()
    await flushPromises()

    const outcome = await result.saveDeductions({ reason: 'Acuerdo', deductions: [] })
    expect(patchDeductions).toHaveBeenCalledWith(REFUND_ID, { expectedVersion: 3, reason: 'Acuerdo', deductions: [] })
    expect(outcome.status).toBe('saved')
    await flushPromises()
    expect(getRefund).toHaveBeenCalledTimes(2)
  })

  it('a VERSION_CONFLICT refetches the refund and reports the conflict (the form stays open)', async () => {
    patchDestination.mockRejectedValue(apiError(409, { error: 'VERSION_CONFLICT', currentVersion: 4 }))
    const { result } = setup()
    await flushPromises()
    getRefund.mockResolvedValue(refundDetail({ version: 4 }) as never)

    const outcome = await result.saveDestination({ reason: 'Otra cuenta', destination: { type: 'STORE_CREDIT' } })
    expect(outcome).toMatchObject({ status: 'failed', error: { code: 'VERSION_CONFLICT' } })
    await flushPromises()
    expect(getRefund).toHaveBeenCalledTimes(2)
    expect(result.refund.value?.version).toBe(4)
  })

  it('a CLABE_INVALID does not refetch', async () => {
    patchDestination.mockRejectedValue(apiError(422, { error: 'CLABE_INVALID' }))
    const { result } = setup()
    await flushPromises()
    const outcome = await result.saveDestination({
      reason: 'x',
      destination: { type: 'BANK_TRANSFER', clabe: '002180700123456781', holderName: 'Juan' },
    })
    expect(outcome).toMatchObject({ status: 'failed', error: { code: 'CLABE_INVALID' } })
    await flushPromises()
    expect(getRefund).toHaveBeenCalledTimes(1)
  })

  it('without the detail endpoint (before T3) shows the list row', async () => {
    getRefund.mockRejectedValue(apiError(404, { statusCode: 404, error: 'Not Found' }))
    const refundId = ref<string | null>(REFUND_ID)
    const row = { id: REFUND_ID } as never
    const { result } = withQuery(() =>
      useRefundDetail({ tenantId: 'tenant-1', refundId, enabled: true, fallback: () => row }),
    )
    await flushPromises()
    expect(result.refund.value).toBe(row)
    expect(result.notFound.value).toBe(false)
  })

  it('REFUND_NOT_FOUND reads as not found', async () => {
    getRefund.mockRejectedValue(apiError(404, { error: 'REFUND_NOT_FOUND' }))
    const { result } = setup()
    await flushPromises()
    expect(result.notFound.value).toBe(true)
    expect(result.refund.value).toBeNull()
  })
})

describe('useBankDetailsReveal (§5.3)', () => {
  // Block body: a function returned from beforeEach is run as its teardown.
  beforeEach(() => {
    reveal.mockReset()
  })

  it('keeps the full CLABE only in memory and forgets it on hide', async () => {
    reveal.mockResolvedValue({ clabe: '012180001234567891', holderName: 'Juan', bankName: 'BBVA MEXICO' })
    const { result, client } = withQuery(() => useBankDetailsReveal())
    await result.reveal(REFUND_ID)
    expect(result.revealed.value?.clabe).toBe('012180001234567891')
    // Never in the query cache.
    expect(JSON.stringify(client.getQueryCache().getAll().map((query) => query.state.data))).not.toContain(
      '012180001234567891',
    )
    result.hide()
    expect(result.revealed.value).toBeNull()
  })

  it('maps BANK_DETAILS_NOT_FOUND', async () => {
    reveal.mockRejectedValue(apiError(404, { error: 'BANK_DETAILS_NOT_FOUND' }))
    const { result } = withQuery(() => useBankDetailsReveal())
    await result.reveal(REFUND_ID)
    expect(result.revealed.value).toBeNull()
    expect(result.error.value).toBe('Este reembolso no tiene una cuenta bancaria registrada.')
  })
  // T10 / doc 74 «Diferencias (T3)» #9: both 404s of the reveal, in the T3 envelope (details + root).
  it.each([
    ['REFUND_NOT_FOUND', 'No encontramos este reembolso en esta sucursal.'],
    ['BANK_DETAILS_NOT_FOUND', 'Este reembolso no tiene una cuenta bancaria registrada.'],
  ])('reveal 404 %s says it in Spanish and keeps nothing', async (code, message) => {
    reveal.mockRejectedValue(apiError(404, { statusCode: 404, error: code, message: code, details: {} }))
    const { result } = withQuery(() => useBankDetailsReveal())
    await result.reveal(REFUND_ID)
    expect(result.revealed.value).toBeNull()
    expect(result.error.value).toBe(message)
  })
})
