// zero-price-lines T2 (S3, S6): the charge errors of handoff 67 and their Spanish copy.
import { describe, expect, it } from 'vitest'
import type { SaleItem } from '../../interfaces/sale.types'
import {
  ambiguousApprovalMessage,
  linePriceMissingMessage,
  readLinePriceMissing,
  readUnpricedApprovalNotApplicable,
  scrubUnpricedLineApprovals,
  unpricedNotApplicableMessage,
} from '../zeroPriceChargeErrors.utils'

const reject = (status: number, data: Record<string, unknown>) => ({ response: { status, data } })

const item = (id: string, productName: string, variantName: string | null = null): SaleItem => ({
  id,
  productId: `p-${id}`,
  variantId: null,
  productName,
  variantName,
  quantity: 1,
  unitPriceCents: 0,
  unitPriceCurrency: 'MXN',
})

describe('readLinePriceMissing', () => {
  it('reads the items of a 422 LINE_PRICE_MISSING', () => {
    const error = reject(422, {
      error: 'LINE_PRICE_MISSING',
      items: [{ itemId: 'i-1', productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano' }, { bad: true }],
    })
    expect(readLinePriceMissing(error)).toEqual([
      { itemId: 'i-1', productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano' },
    ])
  })

  it('is null for any other error', () => {
    expect(readLinePriceMissing(reject(409, { error: 'PRICE_OUT_OF_DATE' }))).toBeNull()
    expect(readLinePriceMissing(reject(422, { error: 'LINE_PRICE_MISSING' }))).toEqual([])
    expect(readLinePriceMissing(null)).toBeNull()
  })
})

describe('linePriceMissingMessage', () => {
  it('names one product and the way out', () => {
    expect(
      linePriceMissingMessage([{ itemId: 'i-1', productName: 'Arnés Acolchado para Paseo', variantName: 'Mediano' }]),
    ).toBe('«Arnés Acolchado para Paseo · Mediano» no tiene precio. Pide autorización o cambia su precio.')
  })

  it('names several products', () => {
    expect(
      linePriceMissingMessage([
        { itemId: 'a', productName: 'Arnés', variantName: 'Mediano' },
        { itemId: 'b', productName: 'Collar', variantName: null },
        { itemId: 'c', productName: 'Correa', variantName: null },
      ]),
    ).toBe('«Arnés · Mediano», «Collar» y «Correa» no tienen precio. Pide autorización o cambia su precio.')
  })

  it('has a fallback without names', () => {
    expect(linePriceMissingMessage([])).toBe('Hay productos sin precio. Pide autorización o cambia su precio.')
  })
})

describe('UNPRICED_LINE_APPROVAL_NOT_APPLICABLE', () => {
  const error = reject(422, {
    error: 'UNPRICED_LINE_APPROVAL_NOT_APPLICABLE',
    items: [
      { itemId: 'a', cause: 'LINE_HAS_PRICE' },
      { itemId: 'z', cause: 'ITEM_NOT_FOUND' },
    ],
  })

  it('reads every invalid entry', () => {
    expect(readUnpricedApprovalNotApplicable(error)).toEqual([
      { itemId: 'a', cause: 'LINE_HAS_PRICE' },
      { itemId: 'z', cause: 'ITEM_NOT_FOUND' },
    ])
    expect(readUnpricedApprovalNotApplicable(reject(422, { error: 'LINE_PRICE_MISSING' }))).toBeNull()
  })

  it('explains each cause by product name', () => {
    expect(
      unpricedNotApplicableMessage(readUnpricedApprovalNotApplicable(error)!, [item('a', 'Arnés', 'Mediano')]),
    ).toBe(
      '«Arnés · Mediano» ya tiene precio; quitamos su autorización. Un producto autorizado ya no está en la venta; quitamos su autorización. Revisa la venta y cobra de nuevo.',
    )
  })
})

describe('ambiguousApprovalMessage', () => {
  it('a locked PIN of an unknown approver says what to do', () => {
    expect(ambiguousApprovalMessage('APPROVAL_PIN_LOCKED')).toBe(
      'El PIN de una de las personas que autorizaron está bloqueado por intentos fallidos. Intenta más tarde o pide la autorización a otra persona.',
    )
    expect(ambiguousApprovalMessage('APPROVAL_PIN_INVALID')).toBe('Uno de los PIN no es correcto. Revísalo e intenta de nuevo.')
  })
})

describe('scrubUnpricedLineApprovals (risk item 2)', () => {
  it('blanks every PIN of the sent body and drops the serialized request', () => {
    const body = {
      unpricedLineApprovals: [{ itemId: 'a', approval: { approverUserId: 'm', pin: '2468' } }],
      approval: { approverUserId: 'm', pin: '1357' },
    }
    const error = { config: { data: JSON.stringify(body) } }
    scrubUnpricedLineApprovals(body, error)
    expect(body.unpricedLineApprovals[0]!.approval.pin).toBe('')
    expect(error.config.data).toBeUndefined()
  })
})
