// odd owner-decisions-permissions T2 / S2 (backend handoff 60): converting a quotation whose quoted
// promotions expired answers 409 EXPIRED_PROMOTIONS and writes nothing. The user chooses: respect the
// quoted price (`honorExpiredPromotions: true`) or drop the expired promotions (`false`). The one
// retry carries the flag and a NEW Idempotency-Key (the flag is part of the key's fingerprint).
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
const toastAdd = vi.fn()
vi.mock('@nuxt/ui/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

import { useConvertQuotationToSale } from '../useConvertQuotationToSale'

function rejection(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } })
}

const expiredPromotionsBody = {
  statusCode: 409,
  code: 'EXPIRED_PROMOTIONS',
  error: 'EXPIRED_PROMOTIONS',
  message: '2 quoted promotion(s) expired; choose whether to honor them',
  timestamp: '2026-12-06T18:20:11.512Z',
  promotions: [
    { promotionId: 'promo-1', title: "10% en croquetas Hill's", expiredAt: '2026-11-30T05:59:59.999Z' },
    { promotionId: 'promo-2', title: 'Buen Fin 10%', expiredAt: '2026-11-18T05:59:59.999Z' },
  ],
}
const expiredPromotions = () => rejection(409, expiredPromotionsBody)

const approvalRequired = () =>
  rejection(422, {
    statusCode: 422,
    error: 'APPROVAL_REQUIRED',
    message: 'APPROVAL_REQUIRED',
    requestedReductionPercent: 40,
    thresholdPercent: 15,
    referencePriceCents: 1000,
    kind: 'DISCOUNT',
  })

const success = () => ({
  quotation: { id: 'q-1', status: 'CONVERTED_TO_SALE', saleId: 'sale-9' },
  sale: { id: 'sale-9' },
  suppressedPromotions: [],
})

beforeEach(() => {
  queryClientMock.getQueryData.mockReset()
  queryClientMock.setQueryData.mockReset()
  queryClientMock.invalidateQueries.mockReset().mockResolvedValue(undefined)
  routerPush.mockReset().mockResolvedValue(undefined)
  convertToSale.mockReset()
  toastAdd.mockReset()
  localStorage.clear()
})

describe('useConvertQuotationToSale — expired promotions (S2)', () => {
  it('409 EXPIRED_PROMOTIONS opens the choice with every promotion, not a failure', async () => {
    convertToSale.mockRejectedValueOnce(expiredPromotions())
    const conversion = useConvertQuotationToSale()

    const ok = await conversion.convert('q-1')

    expect(ok).toBe(false)
    expect(conversion.expiredPromotions.value).toEqual(expiredPromotionsBody.promotions)
    expect(conversion.failure.value).toBeNull()
    expect(conversion.approvalRequest.value).toBeNull()
    expect(conversion.isPending.value).toBe(false)
    expect(convertToSale).toHaveBeenCalledTimes(1)
    expect(routerPush).not.toHaveBeenCalled()
  })

  it.each([true, false])(
    'choosing honor=%s retries ONCE with that flag and a NEW Idempotency-Key, then opens the POS',
    async (honor) => {
      convertToSale.mockRejectedValueOnce(expiredPromotions()).mockResolvedValueOnce(success())
      const conversion = useConvertQuotationToSale()
      await conversion.convert('q-1')

      const ok = await conversion.resolveExpiredPromotions(honor)

      expect(ok).toBe(true)
      expect(convertToSale).toHaveBeenCalledTimes(2)
      const [firstId, firstKey] = convertToSale.mock.calls[0]!
      const [secondId, secondKey, body] = convertToSale.mock.calls[1]!
      expect(secondId).toBe(firstId)
      expect(secondKey).toEqual(expect.any(String))
      expect(secondKey).not.toBe(firstKey)
      expect(body).toEqual({ honorExpiredPromotions: honor })
      expect(conversion.expiredPromotions.value).toBeNull()
      expect(localStorage.getItem(POS_ACTIVE_TAB_STORAGE_KEY)).toBe('sale-9')
      expect(routerPush).toHaveBeenCalledWith('/pos/ventas/nueva')
    },
  )

  // T7 (L11): after «Quitar las promociones vencidas» the user is told why the total went up.
  it('dropping the expired promotions tells the user, once the sale is open', async () => {
    convertToSale.mockRejectedValueOnce(expiredPromotions()).mockResolvedValueOnce(success())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')
    expect(toastAdd).not.toHaveBeenCalled()

    expect(await conversion.resolveExpiredPromotions(false)).toBe(true)

    expect(toastAdd).toHaveBeenCalledTimes(1)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Se quitaron las promociones vencidas; la venta usa los precios de hoy.',
    }))
    expect(routerPush.mock.invocationCallOrder[0]!).toBeLessThan(toastAdd.mock.invocationCallOrder[0]!)
  })

  it('dropping them still tells the user when the manager had to approve first', async () => {
    convertToSale
      .mockRejectedValueOnce(expiredPromotions())
      .mockRejectedValueOnce(approvalRequired())
      .mockResolvedValueOnce(success())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')
    await conversion.resolveExpiredPromotions(false)
    expect(toastAdd).not.toHaveBeenCalled()

    await conversion.convertWithApproval({ honorExpiredPromotions: false, reason: 'Ok', approval: { approverUserId: 'mgr-1', pin: '1' } })

    expect(toastAdd).toHaveBeenCalledTimes(1)
  })

  it('respecting the quoted price, or a plain conversion, shows no such notice', async () => {
    convertToSale.mockRejectedValueOnce(expiredPromotions()).mockResolvedValueOnce(success()).mockResolvedValueOnce(success())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')
    expect(await conversion.resolveExpiredPromotions(true)).toBe(true)
    expect(await conversion.convert('q-1')).toBe(true)
    expect(toastAdd).not.toHaveBeenCalled()
  })

  it('a failed retry after dropping shows no notice', async () => {
    convertToSale
      .mockRejectedValueOnce(expiredPromotions())
      .mockRejectedValueOnce(rejection(409, { error: 'IDEMPOTENCY_KEY_CONFLICT' }))
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')
    expect(await conversion.resolveExpiredPromotions(false)).toBe(false)
    expect(toastAdd).not.toHaveBeenCalled()
  })

  it('cancel forgets the choice and sends nothing more', async () => {
    convertToSale.mockRejectedValueOnce(expiredPromotions())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    conversion.cancelExpiredPromotions()

    expect(conversion.expiredPromotions.value).toBeNull()
    expect(await conversion.resolveExpiredPromotions(true)).toBe(false)
    expect(convertToSale).toHaveBeenCalledTimes(1)
    expect(conversion.failure.value).toBeNull()
  })

  it('respecting the price can still ask for the manager: the approval re-send keeps the flag and the retry key', async () => {
    convertToSale
      .mockRejectedValueOnce(expiredPromotions())
      .mockRejectedValueOnce(approvalRequired())
      .mockResolvedValueOnce(success())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    expect(await conversion.resolveExpiredPromotions(true)).toBe(false)
    expect(conversion.expiredPromotions.value).toBeNull()
    expect(conversion.approvalRequest.value).toEqual({
      details: {
        requestedReductionPercent: 40,
        thresholdPercent: 15,
        referencePriceCents: 1000,
        kind: 'DISCOUNT',
      },
      body: { honorExpiredPromotions: true },
    })

    const approved = {
      honorExpiredPromotions: true,
      reason: 'Precio pactado',
      approval: { approverUserId: 'mgr-1', pin: '4821' },
    }
    await conversion.convertWithApproval(approved)

    expect(convertToSale).toHaveBeenCalledTimes(3)
    const [, retryKey] = convertToSale.mock.calls[1]!
    const [, approvalKey, approvalBody] = convertToSale.mock.calls[2]!
    expect(approvalKey).toBe(retryKey)
    expect(approvalBody).toEqual(approved)
    expect(routerPush).toHaveBeenCalledWith('/pos/ventas/nueva')
  })

  it('a different error on the retry closes the choice and lands in failure', async () => {
    convertToSale
      .mockRejectedValueOnce(expiredPromotions())
      .mockRejectedValueOnce(rejection(409, { error: 'IDEMPOTENCY_KEY_CONFLICT' }))
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    expect(await conversion.resolveExpiredPromotions(false)).toBe(false)

    expect(conversion.expiredPromotions.value).toBeNull()
    expect(conversion.failure.value).toEqual({ code: 'IDEMPOTENCY_KEY_CONFLICT' })
    expect(convertToSale).toHaveBeenCalledTimes(2)
  })

  it('without expired promotions the conversion is unchanged: no body, one call, POS opened', async () => {
    convertToSale.mockResolvedValueOnce(success())
    const conversion = useConvertQuotationToSale()

    expect(await conversion.convert('q-1')).toBe(true)

    expect(convertToSale).toHaveBeenCalledTimes(1)
    expect(convertToSale.mock.calls[0]).toEqual(['q-1', expect.any(String)])
    expect(conversion.expiredPromotions.value).toBeNull()
    expect(routerPush).toHaveBeenCalledWith('/pos/ventas/nueva')
  })

  it.each([
    [rejection(422, { error: 'QUOTATION_EXPIRED' }), { code: 'QUOTATION_EXPIRED' }],
    [rejection(409, { error: 'IDEMPOTENCY_KEY_CONFLICT' }), { code: 'IDEMPOTENCY_KEY_CONFLICT' }],
    [new Error('offline'), { code: 'NETWORK' }],
  ])('other errors keep their handling (%#): failure, no choice', async (error, expected) => {
    convertToSale.mockRejectedValueOnce(error)
    const conversion = useConvertQuotationToSale()

    expect(await conversion.convert('q-1')).toBe(false)

    expect(conversion.failure.value).toEqual(expected)
    expect(conversion.expiredPromotions.value).toBeNull()
    expect(convertToSale).toHaveBeenCalledTimes(1)
  })

  it('a new conversion press forgets a previous unanswered choice', async () => {
    convertToSale.mockRejectedValueOnce(expiredPromotions()).mockResolvedValueOnce(success())
    const conversion = useConvertQuotationToSale()
    await conversion.convert('q-1')

    await conversion.convert('q-1')

    expect(conversion.expiredPromotions.value).toBeNull()
    expect(convertToSale.mock.calls[1]).toEqual(['q-1', expect.any(String)])
  })
})
