// ODD move-user-customer T4 (backend 80335f2c): a conversion that crossed another operation answers
// 409 CONCURRENT_UPDATE_CONFLICT; nothing changed and it can be retried. Other codes pinned.
import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import { decodeQuotationConversionError } from '../quotation-conversion.errors'
import { conversionFailureCopy } from '../../composables/useConvertQuotationToSale'
import { saleToQuotationFailureMessage } from '@/features/POS/sales/composables/useSaleToQuotation'

function httpError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('fail', 'ERR', config, null, { status, statusText: '', headers: {}, config, data })
}
const CONFLICT = httpError(409, { statusCode: 409, error: 'CONCURRENT_UPDATE_CONFLICT', message: 'x' })

describe('CONCURRENT_UPDATE_CONFLICT in conversions', () => {
  it('decodes to its own code', () => {
    expect(decodeQuotationConversionError(CONFLICT)).toEqual({ code: 'CONCURRENT_UPDATE_CONFLICT' })
  })
  it('quotation → sale: words and «Reintentar»', () => {
    const copy = conversionFailureCopy({ code: 'CONCURRENT_UPDATE_CONFLICT' })
    expect(copy.title).toBe('Otra operación usaba esta cotización')
    expect(copy.description).toBe('No se creó la venta. Inténtalo de nuevo: nunca se crea una venta doble.')
    expect(copy.retryable).toBe(true)
  })
  it('sale → quotation: words', () => {
    expect(saleToQuotationFailureMessage({ code: 'CONCURRENT_UPDATE_CONFLICT' }).message).toBe(
      'Otra operación usaba esta venta. No se creó la cotización: vuelve a intentar; no se duplica.',
    )
  })
  it('pins: other codes decode as before', () => {
    expect(decodeQuotationConversionError(httpError(409, { error: 'IDEMPOTENCY_KEY_IN_FLIGHT' }))).toEqual({ code: 'IDEMPOTENCY_KEY_IN_FLIGHT' })
    expect(decodeQuotationConversionError(httpError(409, { error: 'NOPE' }))).toEqual({ code: 'UNKNOWN', status: 409, error: 'NOPE' })
  })
})
