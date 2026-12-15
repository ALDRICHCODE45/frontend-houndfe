// ODD move-user-customer T4 (doc 80 §4.4): converting a quotation into a sale (or a sale draft into a
// quotation) puts its customer on the new record; a customer that moved answers 409 CUSTOMER_MOVED.
import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import { decodeQuotationConversionError } from '../quotation-conversion.errors'
import { conversionFailureCopy } from '../../composables/useConvertQuotationToSale'
import { saleToQuotationFailureMessage } from '@/features/POS/sales/composables/useSaleToQuotation'

function httpError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('fail', 'ERR', config, null, { status, statusText: '', headers: {}, config, data })
}

describe('CUSTOMER_MOVED in conversions', () => {
  it('decodes the 409 body (code in `error`), with the branch', () => {
    expect(decodeQuotationConversionError(httpError(409, { statusCode: 409, error: 'CUSTOMER_MOVED', message: 'Este cliente se movió a Norte.', movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } }))).toEqual({ code: 'CUSTOMER_MOVED', branchName: 'Sucursal Norte' })
    expect(decodeQuotationConversionError(httpError(409, { error: 'CUSTOMER_MOVED', movedTo: null }))).toEqual({ code: 'CUSTOMER_MOVED', branchName: null })
  })

  it('quotation → sale says it in words', () => {
    const copy = conversionFailureCopy({ code: 'CUSTOMER_MOVED', branchName: 'Sucursal Norte' })
    expect(copy.title).toBe('El cliente se movió a otra sucursal')
    expect(copy.description).toBe('Este cliente se movió a Sucursal Norte: ya no se le puede vender aquí. Trabaja con su ficha de allá.')
    expect(copy.retryable).toBe(false)
  })

  it('sale → quotation says it in words', () => {
    expect(saleToQuotationFailureMessage({ code: 'CUSTOMER_MOVED', branchName: null }).message).toBe(
      'Este cliente se movió a otra sucursal: ya no se le puede vender aquí. Trabaja con su ficha de allá.',
    )
  })

  it('pins: other codes decode as before', () => {
    expect(decodeQuotationConversionError(httpError(409, { error: 'QUOTATION_EXPIRED' }))).toEqual({ code: 'QUOTATION_EXPIRED' })
    expect(decodeQuotationConversionError(httpError(409, { error: 'WHO_KNOWS' }))).toEqual({ code: 'UNKNOWN', status: 409, error: 'WHO_KNOWS' })
  })
})
