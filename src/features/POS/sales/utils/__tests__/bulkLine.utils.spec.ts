/**
 * bulk-selling T2 (S2, S3, handoff 73 §9): request bodies per mode, the line reading rule (never
 * dividing client-side), the ticket line format and the error mapping.
 */
import { describe, expect, it } from 'vitest'
import {
  addItemQuantityBody,
  bulkLineErrorMessage,
  changeQuantityBody,
  isWeightLine,
  lineFormula,
  lineGrossCents,
  lineQuantityText,
  lineUnitCount,
  requestedAmountText,
  ticketLineText,
} from '../bulkLine.utils'

const weightLine = {
  quantity: 400,
  quantityScale: 1000,
  displayUnit: 'kg' as const,
  quantityDisplay: '0.400',
  requestedAmountCents: null,
  presentation: null,
  unitPriceCents: 10000,
}
const amountLine = { ...weightLine, quantity: 200, quantityDisplay: '0.200', requestedAmountCents: 2000 }
const presentationLine = {
  quantity: 2,
  quantityScale: 1,
  displayUnit: null,
  quantityDisplay: '2',
  requestedAmountCents: null,
  presentation: { id: 'pr1', name: 'Bolsa 400 g', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg' as const },
  unitPriceCents: 4000,
}
const normalLine = { quantity: 3, unitPriceCents: 1000 }

describe('request bodies (§9.1) — exactly one quantity field', () => {
  it('by weight sends quantityKg as text («0.4» = 400 g)', () => {
    expect(addItemQuantityBody({ mode: 'weight', quantityKg: '0.4' })).toEqual({ quantityKg: '0.4' })
  })

  it('by amount sends amountCents («$20» = 2000)', () => {
    expect(addItemQuantityBody({ mode: 'amount', amountCents: 2000 })).toEqual({ amountCents: 2000 })
  })

  it('by presentation sends presentationId plus the package count as quantity', () => {
    expect(addItemQuantityBody({ mode: 'presentation', presentationId: 'pr1', packages: 2 })).toEqual({
      presentationId: 'pr1',
      quantity: 2,
    })
  })

  it('changing a line sends the same fields, never a presentationId', () => {
    expect(changeQuantityBody({ mode: 'weight', quantityKg: '1.25' })).toEqual({ quantityKg: '1.25' })
    expect(changeQuantityBody({ mode: 'amount', amountCents: 5000 })).toEqual({ amountCents: 5000 })
    expect(changeQuantityBody({ mode: 'presentation', presentationId: 'pr1', packages: 3 })).toEqual({ quantity: 3 })
  })
})

describe('line readings (§9.2) — quantityDisplay + displayUnit, never divided', () => {
  it('a weight line reads «0.400 kg»', () => {
    expect(isWeightLine(weightLine)).toBe(true)
    expect(lineQuantityText(weightLine)).toBe('0.400 kg')
  })

  it('a presentation line reads its package count; it is not a weight line', () => {
    expect(isWeightLine(presentationLine)).toBe(false)
    expect(lineQuantityText(presentationLine)).toBe('2')
  })

  it('a normal line reads its integer as before', () => {
    expect(isWeightLine(normalLine)).toBe(false)
    expect(lineQuantityText(normalLine)).toBe('3')
  })

  it('without quantityDisplay the gram integer is never turned into kg on the client', () => {
    expect(lineQuantityText({ quantity: 400, quantityScale: 1000, displayUnit: 'kg', unitPriceCents: 100 })).toBe('400')
  })

  it('the formula reads «0.400 kg × $100.00/kg» for weight and «2 × $40.00» for packages', () => {
    expect(lineFormula(weightLine)).toBe('0.400 kg × $100.00/kg')
    expect(lineFormula(presentationLine)).toBe('2 × $40.00')
    expect(lineFormula(normalLine)).toBe('3 × $10.00')
  })

  it('a line sold by amount says what was asked', () => {
    expect(requestedAmountText(amountLine)).toBe('Pidió $20.00')
    expect(requestedAmountText(weightLine)).toBeNull()
  })

  it('a weight line counts as 1 piece; packages and units count as they are', () => {
    expect(lineUnitCount(weightLine)).toBe(1)
    expect(lineUnitCount(presentationLine)).toBe(2)
    expect(lineUnitCount(normalLine)).toBe(3)
  })

  it('the gross of a weight line is rounded half up per kg (§2), never price × grams', () => {
    expect(lineGrossCents(8000, weightLine)).toBe(3200)
    expect(lineGrossCents(12345, { ...weightLine, quantity: 333 })).toBe(4111)
    expect(lineGrossCents(1000, normalLine)).toBe(3000)
    expect(lineGrossCents(4000, presentationLine)).toBe(8000)
  })
})

describe('ticket line format (§9.7)', () => {
  it('weight: «0.400 kg × $100.00/kg»', () => {
    expect(ticketLineText(weightLine)).toBe('0.400 kg × $100.00/kg')
  })

  it('presentation: «2 × Bolsa 400 g $40.00»', () => {
    expect(ticketLineText(presentationLine)).toBe('2 × Bolsa 400 g $40.00')
  })

  it('normal products unchanged: «3 × $10.00»', () => {
    expect(ticketLineText(normalLine)).toBe('3 × $10.00')
  })
})

describe('bulkLineErrorMessage (§9.4, §9.5)', () => {
  const err = (status: number, data: Record<string, unknown>) => ({ response: { status, data } })

  it('BULK_AMOUNT_TOO_SMALL names the price per kg', () => {
    expect(
      bulkLineErrorMessage(err(422, { code: 'BULK_AMOUNT_TOO_SMALL', amountCents: 1, pricePerKgCents: 8000 }), 'kg'),
    ).toBe('El monto no alcanza ni 1 g al precio de $80.00/kg. Escribe un monto mayor.')
  })

  it('PRODUCT_NOT_BULK and PROMOTION_BULK_NOT_SUPPORTED', () => {
    expect(bulkLineErrorMessage(err(400, { code: 'PRODUCT_NOT_BULK' }))).toBe(
      'Este producto ya no se vende a granel. Agrégalo por unidades.',
    )
    expect(bulkLineErrorMessage(err(400, { error: 'PROMOTION_BULK_NOT_SUPPORTED' }))).toBe(
      '«Lleva X paga Y» no aplica a productos a granel. Usa un descuento por porcentaje o por monto.',
    )
  })

  it.each([
    ['BULK_QUANTITY_INVALID', 'Escribe un peso mayor que 0 con hasta 3 decimales.'],
    ['BULK_AMOUNT_UNPRICED', 'Este producto no tiene precio por kg: véndelo por peso.'],
    ['PRESENTATION_ARCHIVED', 'Esa presentación está archivada. Elige otra.'],
    ['PRESENTATION_NOT_FOUND', 'Esa presentación ya no existe. Elige otra.'],
    ['PRESENTATION_QUANTITY_INVALID', 'Una presentación se vende por paquetes enteros.'],
    ['PRESENTATION_PRICE_LIST_NOT_SUPPORTED', 'Las presentaciones no usan listas de precios: cambia el precio por paquete.'],
    ['QUANTITY_INVALID', 'La cantidad debe ser un número entero mayor que 0.'],
  ])('%s', (code, message) => {
    expect(bulkLineErrorMessage(err(400, { code }), 'kg')).toBe(message)
  })

  it('an unrelated error is not claimed (the caller keeps its own mapping)', () => {
    expect(bulkLineErrorMessage(err(422, { error: 'PRODUCT_ARCHIVED' }))).toBeNull()
    expect(bulkLineErrorMessage(new Error('x'))).toBeNull()
  })
})
