/**
 * bulk-selling verify item 1 + L1: the POS product lookup that tells a bulk product from a unit one.
 * A failure is never cached and never turns into an add; a success expires, and a product
 * conversion drops it at once; a hung lookup times out.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saleApi } from '../../api/sale.api'
import { notifyBulkConverted } from '@/features/POS/products/utils/bulkConversionEvents'
import {
  LOOKUP_TIMEOUT_MS,
  LOOKUP_TTL_MS,
  lookupPosProduct,
  resetPosProductLookups,
} from '../posProductLookup'

vi.mock('../../api/sale.api', () => ({ saleApi: { getProductDetail: vi.fn() } }))

const unitProduct = { id: 'p1', name: 'Collar', soldInBulk: false, price: null, variants: [] }
const bulkProduct = { ...unitProduct, soldInBulk: true, displayUnit: 'kg' }

beforeEach(() => {
  vi.mocked(saleApi.getProductDetail).mockReset()
  resetPosProductLookups()
})
afterEach(() => vi.useRealTimers())

describe('lookupPosProduct', () => {
  it('returns the POS product and caches a success', async () => {
    vi.mocked(saleApi.getProductDetail).mockResolvedValue(unitProduct as never)
    expect(await lookupPosProduct('p1')).toEqual({ ok: true, item: unitProduct })
    expect(await lookupPosProduct('p1')).toEqual({ ok: true, item: unitProduct })
    expect(saleApi.getProductDetail).toHaveBeenCalledTimes(1)
  })

  it('a failure is reported and never cached: the next lookup asks again', async () => {
    vi.mocked(saleApi.getProductDetail).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(bulkProduct as never)
    expect(await lookupPosProduct('p1')).toEqual({ ok: false })
    expect(await lookupPosProduct('p1')).toEqual({ ok: true, item: bulkProduct })
  })

  it('a malformed answer is a failure too', async () => {
    vi.mocked(saleApi.getProductDetail).mockResolvedValue(undefined as never)
    expect(await lookupPosProduct('p1')).toEqual({ ok: false })
  })

  it('a converted product is looked up again (the «not bulk» answer is dropped)', async () => {
    vi.mocked(saleApi.getProductDetail).mockResolvedValueOnce(unitProduct as never).mockResolvedValueOnce(bulkProduct as never)
    await lookupPosProduct('p1')
    notifyBulkConverted('p1')
    expect(await lookupPosProduct('p1')).toEqual({ ok: true, item: bulkProduct })
  })

  it('a cached answer expires after the TTL', async () => {
    vi.useFakeTimers()
    vi.mocked(saleApi.getProductDetail).mockResolvedValueOnce(unitProduct as never).mockResolvedValueOnce(bulkProduct as never)
    await lookupPosProduct('p1')
    vi.advanceTimersByTime(LOOKUP_TTL_MS + 1)
    expect(await lookupPosProduct('p1')).toEqual({ ok: true, item: bulkProduct })
  })

  it('a hung lookup times out as a failure', async () => {
    vi.useFakeTimers()
    vi.mocked(saleApi.getProductDetail).mockReturnValue(new Promise(() => {}) as never)
    const pending = lookupPosProduct('p1')
    vi.advanceTimersByTime(LOOKUP_TIMEOUT_MS + 1)
    expect(await pending).toEqual({ ok: false })
  })
})
