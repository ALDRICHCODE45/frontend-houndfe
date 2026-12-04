// ODD pos-sale-ux-redesign T4h2 (handoff 44 §4.2): converting a quotation whose lines go over the
// manager threshold answers 422 APPROVAL_REQUIRED; the approved re-send reuses the SAME
// Idempotency-Key with `{ reason, approval }` and is never retried automatically.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POS_ACTIVE_TAB_STORAGE_KEY } from '@/features/POS/sales/constants/sale.constants'

const queryClientMock = {
  getQueryData: vi.fn(),
  setQueryData: vi.fn(),
  invalidateQueries: vi.fn().mockResolvedValue(undefined),
}
const routerPush = vi.fn().mockResolvedValue(undefined)
const convertToSale = vi.fn()

vi.mock('@tanstack/vue-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/vue-query')>()
  return { ...actual, useQueryClient: () => queryClientMock }
})
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push: routerPush }) }
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1' }),
}))
vi.mock('../../api/quotation.api', () => ({
  quotationApi: { convertToSale: (...args: unknown[]) => convertToSale(...args) },
}))

import { useConvertQuotationToSale } from '../useConvertQuotationToSale'

function rejection(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })
}

const approvalRequired = () =>
  rejection(422, {
    statusCode: 422,
    error: 'APPROVAL_REQUIRED',
    message: 'APPROVAL_REQUIRED',
    requestedReductionPercent: 40,
    thresholdPercent: 15,
    referencePriceCents: 1000,
    kind: 'PRICE_OVERRIDE',
    itemId: 'ql-2',
    itemIds: ['ql-1', 'ql-2'],
  })

const success = () => ({
  quotation: { id: 'q-1', status: 'CONVERTED_TO_SALE', saleId: 'sale-9' },
  sale: { id: 'sale-9' },
})

const approvedBody = { reason: 'Precio pactado', approval: { approverUserId: 'mgr-1', pin: '4821' } }

beforeEach(() => {
  queryClientMock.setQueryData.mockReset()
  queryClientMock.invalidateQueries.mockReset().mockResolvedValue(undefined)
  routerPush.mockReset().mockResolvedValue(undefined)
  convertToSale.mockReset()
  localStorage.clear()
})

describe('useConvertQuotationToSale — manager approval (§4.2)', () => {
  it('APPROVAL_REQUIRED asks for approval instead of failing, with the numbers and an empty body', async () => {
    convertToSale.mockRejectedValueOnce(approvalRequired())
    const conversion = useConvertQuotationToSale()

    const ok = await conversion.convert('q-1')

    expect(ok).toBe(false)
    expect(conversion.failure.value).toBeNull()
    expect(conversion.isPending.value).toBe(false)
    expect(conversion.approvalRequest.value).toEqual({
      details: {
        requestedReductionPercent: 40,
        thresholdPercent: 15,
        referencePriceCents: 1000,
        kind: 'PRICE_OVERRIDE',
        itemId: 'ql-2',
        itemIds: ['ql-1', 'ql-2'],
      },
      body: {},
    })
    expect(convertToSale).toHaveBeenCalledTimes(1)
  })

  it('the approved re-send reuses the same Idempotency-Key with { reason, approval } and opens the POS', async () => {
    convertToSale.mockRejectedValueOnce(approvalRequired()).mockResolvedValueOnce(success())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    await conversion.convertWithApproval(approvedBody)

    expect(convertToSale).toHaveBeenCalledTimes(2)
    const [id, firstKey] = convertToSale.mock.calls[0]!
    const [againId, secondKey, body] = convertToSale.mock.calls[1]!
    expect(againId).toBe(id)
    expect(secondKey).toBe(firstKey)
    expect(body).toEqual(approvedBody)
    expect(conversion.approvalRequest.value).toBeNull()
    expect(localStorage.getItem(POS_ACTIVE_TAB_STORAGE_KEY)).toBe('sale-9')
    expect(routerPush).toHaveBeenCalledWith('/pos/ventas/nueva')
  })

  it('an approval error (wrong PIN) is re-thrown for the dialog, keeps the request and does not retry', async () => {
    convertToSale
      .mockRejectedValueOnce(approvalRequired())
      .mockRejectedValueOnce(rejection(422, { error: 'APPROVAL_PIN_INVALID', remainingAttempts: 2 }))
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    await expect(conversion.convertWithApproval(approvedBody)).rejects.toBeTruthy()

    expect(convertToSale).toHaveBeenCalledTimes(2)
    expect(conversion.approvalRequest.value).not.toBeNull()
    expect(conversion.failure.value).toBeNull()
    expect(conversion.isPending.value).toBe(false)
  })

  it('any other error closes the approval step and shows the conversion failure', async () => {
    convertToSale
      .mockRejectedValueOnce(approvalRequired())
      .mockRejectedValueOnce(rejection(422, { error: 'QUOTATION_EXPIRED' }))
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    await expect(conversion.convertWithApproval(approvedBody)).rejects.toBeTruthy()

    expect(conversion.approvalRequest.value).toBeNull()
    expect(conversion.failure.value).toEqual({ code: 'QUOTATION_EXPIRED' })
  })

  it('cancelApproval forgets the request; without one convertWithApproval sends nothing', async () => {
    convertToSale.mockRejectedValueOnce(approvalRequired())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    conversion.cancelApproval()

    expect(conversion.approvalRequest.value).toBeNull()
    await expect(conversion.convertWithApproval(approvedBody)).rejects.toBeTruthy()
    expect(convertToSale).toHaveBeenCalledTimes(1)
  })
})
