/**
 * bulk-selling T1 (S2, S3, handoff 73 §1–§3.4, §11): conversion gating, preview, blockers,
 * readings and the kg input rule. Pure helpers, exercised through their public functions.
 */
import { describe, expect, it } from 'vitest'
import {
  bulkBlockerText,
  canOfferBulk,
  conversionDetailText,
  conversionPreview,
  formatBulkQuantity,
  formatPricePerUnit,
  parseKgInput,
  presentationErrorMessage,
  productUnitWords,
  quantityText,
  scaledQuantityText,
  readBulkConversionError,
} from '../bulk'

function apiError(status: number, data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status, data } }
}

describe('canOfferBulk — «Vender a granel» only for KILOGRAMO / LITRO non-service products (§3, §11)', () => {
  it.each(['KILOGRAMO', 'LITRO'])('offers it for a %s product', (unit) => {
    expect(canOfferBulk({ unit, type: 'PRODUCT' })).toBe(true)
  })

  it.each(['GRAMO', 'UNIDAD', 'PIEZA', 'MILILITRO', ''])('never for unit %s (GRAMO stays scale 1)', (unit) => {
    expect(canOfferBulk({ unit, type: 'PRODUCT' })).toBe(false)
  })

  it('never for a service, even in kg', () => {
    expect(canOfferBulk({ unit: 'KILOGRAMO', type: 'SERVICE' })).toBe(false)
  })
})

describe('conversionPreview — what happens before converting (§11)', () => {
  it('to bulk: «12 kg pasan a 12.000 kg; el precio queda por kg»', () => {
    const preview = conversionPreview({ toBulk: true, unit: 'KILOGRAMO', useStock: true, quantityDisplay: '12' })
    expect(preview.headline).toBe('12 kg pasan a 12.000 kg; el precio queda por kg.')
    expect(preview.canConvert).toBe(true)
    expect(preview.notes.join(' ')).toContain('Los precios no cambian')
  })

  it('to bulk in litres says l', () => {
    const preview = conversionPreview({ toBulk: true, unit: 'LITRO', useStock: true, quantityDisplay: '3' })
    expect(preview.headline).toBe('3 l pasan a 3.000 l; el precio queda por l.')
  })

  it('to bulk without stock control only speaks of the price', () => {
    const preview = conversionPreview({ toBulk: true, unit: 'KILOGRAMO', useStock: false, quantityDisplay: '0' })
    expect(preview.headline).toBe('El precio queda por kg y se vende en fracciones (0.400 kg).')
  })

  it('back to units with a whole kg: «12.000 kg pasan a 12 unidades»', () => {
    const preview = conversionPreview({
      toBulk: false,
      unit: 'KILOGRAMO',
      useStock: true,
      quantityDisplay: '12.000',
      displayUnit: 'kg',
    })
    expect(preview.headline).toBe('12.000 kg pasan a 12 unidades; el precio queda por unidad.')
    expect(preview.canConvert).toBe(true)
  })

  it('back to units with a fraction warns that only whole kg go back (§3.3 BULK_CONVERSION_NOT_WHOLE)', () => {
    const preview = conversionPreview({
      toBulk: false,
      unit: 'KILOGRAMO',
      useStock: true,
      quantityDisplay: '12.400',
      displayUnit: 'kg',
    })
    expect(preview.canConvert).toBe(false)
    expect(preview.issues.join(' ')).toContain('12.400 kg no es un número entero de kg')
  })

  it('back to units with active presentations asks to archive them first', () => {
    const preview = conversionPreview({
      toBulk: false,
      unit: 'KILOGRAMO',
      useStock: true,
      quantityDisplay: '2.000',
      displayUnit: 'kg',
      activePresentations: 2,
    })
    expect(preview.issues.join(' ')).toContain('Archiva los 2 paquetes')
  })
})

describe('readBulkConversionError — BULK_CONVERSION_BLOCKED and friends (§3.3, §3.4)', () => {
  it('maps BULK_CONVERSION_BLOCKED to one text per kind', () => {
    const result = readBulkConversionError(
      apiError(409, {
        statusCode: 409,
        code: 'BULK_CONVERSION_BLOCKED',
        message: 'Finish or cancel…',
        blockers: [
          { kind: 'DRAFT_SALES', count: 1 },
          { kind: 'ACTIVE_BACKORDERS', count: 2 },
        ],
      }),
    )
    expect(result.type).toBe('blocked')
    if (result.type !== 'blocked') return
    expect(result.items).toEqual([
      { kind: 'DRAFT_SALES', title: '1 venta en borrador con este producto', action: 'Cóbrala o elimínala.' },
      {
        kind: 'ACTIVE_BACKORDERS',
        title: '2 pedidos por reposición en espera o apartados',
        action: 'Confírmalos o cancélalos.',
      },
    ])
  })

  it('maps BULK_CONVERSION_NOT_WHOLE to the quantities to adjust, read from their display text', () => {
    const result = readBulkConversionError(
      apiError(409, {
        code: 'BULK_CONVERSION_NOT_WHOLE',
        details: [{ kind: 'LOT', id: 'l1', quantity: 6600, quantityDisplay: '6.600' }],
      }),
      'kg',
    )
    expect(result).toEqual({ type: 'not-whole', items: ['Un lote: 6.600 kg'] })
  })

  it('maps the version conflict, the unit and service refusals and an unknown error', () => {
    expect(readBulkConversionError(apiError(409, { code: 'BULK_VERSION_CONFLICT', currentVersion: 5 })).type).toBe(
      'version-conflict',
    )
    expect(readBulkConversionError(apiError(422, { code: 'BULK_UNIT_NOT_ALLOWED', unit: 'GRAMO' }))).toEqual({
      type: 'message',
      message: 'Solo los productos en kilogramos o litros se pueden vender a granel.',
    })
    expect(readBulkConversionError(apiError(422, { code: 'BULK_NOT_ALLOWED_FOR_SERVICE' }))).toEqual({
      type: 'message',
      message: 'Un servicio no se puede vender a granel.',
    })
    expect(readBulkConversionError(new Error('boom'))).toEqual({
      type: 'message',
      message: 'No se pudo cambiar la forma de venta. Intenta de nuevo.',
    })
  })
})

describe('bulkBlockerText — every §3.4 kind has its own text', () => {
  it.each([
    ['DRAFT_SALES', 2, '2 ventas en borrador con este producto'],
    ['OPEN_QUOTATIONS', 1, '1 cotización abierta con este producto'],
    ['DEFERRED_SALE_HOLDS', 3, '3 ventas con producto apartado sin entregar'],
    ['SALE_STOCK_SHORTAGES', 1, '1 venta con stock faltante sin resolver'],
    ['TRANSFERS_IN_PROGRESS', 2, '2 traspasos sin cerrar con este producto'],
    ['PENDING_PURCHASE_ORDERS', 1, '1 orden de compra con pendiente de recibir'],
    ['ACTIVE_PRESENTATIONS', 2, '2 paquetes activos'],
  ])('%s × %i', (kind, count, title) => {
    expect(bulkBlockerText({ kind, count }).title).toBe(title)
  })

  it('an unknown kind still reads as a count', () => {
    expect(bulkBlockerText({ kind: 'NEW_KIND', count: 1 }).title).toBe('1 documento abierto con este producto')
  })
})

describe('conversionDetailText', () => {
  it('names each kind of quantity with its display text', () => {
    expect(conversionDetailText({ kind: 'PRODUCT_UNTRACKED', id: 'p', quantity: 400, quantityDisplay: '0.400' }, 'kg')).toBe(
      'Existencias sin lote: 0.400 kg',
    )
    expect(conversionDetailText({ kind: 'VARIANT_MIN_QUANTITY', id: 'v', quantity: 1500, quantityDisplay: '1.500' }, 'kg')).toBe(
      'Mínimo de una variante: 1.500 kg',
    )
  })
})

describe('readings — always quantityDisplay + displayUnit, never divided (§1, §11)', () => {
  it('a bulk quantity reads its display text with the unit', () => {
    expect(formatBulkQuantity({ quantity: 12400, quantityDisplay: '12.400', displayUnit: 'kg' })).toBe('12.400 kg')
  })

  it('a normal product reads its integer as before', () => {
    expect(formatBulkQuantity({ quantity: 7, quantityDisplay: '7', displayUnit: null })).toBe('7')
    expect(formatBulkQuantity({ quantity: 7 })).toBe('7')
  })

  it('never divides the integer: without a display text the bulk integer is not turned into kg', () => {
    expect(formatBulkQuantity({ quantity: 12400, displayUnit: 'kg' })).not.toBe('12.400 kg')
  })

  it('price labels of a bulk product read «$80.00 / kg»; a normal product keeps the plain price', () => {
    expect(formatPricePerUnit(8000, 'kg')).toBe('$80.00 / kg')
    expect(formatPricePerUnit(8000, 'l')).toBe('$80.00 / l')
    expect(formatPricePerUnit(8000, null)).toBe('$80.00')
  })
})

describe('parseKgInput — kg with up to 3 decimals', () => {
  it.each([
    ['0.4', '0.4'],
    ['0,4', '0.4'],
    [' 1.250 ', '1.250'],
    ['2', '2'],
    ['.5', '0.5'],
  ])('accepts %j as %j', (input, value) => {
    expect(parseKgInput(input)).toEqual({ ok: true, value })
  })

  it.each(['', '0', '0.000', '-1', '1.2345', 'abc', '1.2.3'])('rejects %j', (input) => {
    expect(parseKgInput(input).ok).toBe(false)
  })
})

describe('presentationErrorMessage (§4.3)', () => {
  it('BARCODE_IN_USE names the owner, a presentation included', () => {
    expect(
      presentationErrorMessage(
        apiError(409, {
          code: 'BARCODE_IN_USE',
          owner: { productId: 'p', variantId: null, name: 'Croqueta Adulto', variantName: null, presentationId: 'pr1' },
        }),
      ),
    ).toBe('Ese código ya es de un paquete de «Croqueta Adulto».')
    expect(
      presentationErrorMessage(
        apiError(409, {
          code: 'BARCODE_IN_USE',
          owner: { productId: 'p', variantId: 'v', name: 'Arena', variantName: 'Grande' },
        }),
      ),
    ).toBe('Ese código ya es de «Arena Grande».')
  })

  it('maps the other codes in clear Spanish', () => {
    expect(presentationErrorMessage(apiError(409, { code: 'SKU_IN_USE' }))).toBe(
      'Ese SKU ya lo tiene otro producto, variante o paquete.',
    )
    expect(presentationErrorMessage(apiError(422, { code: 'PRODUCT_NOT_BULK' }))).toBe(
      'Solo un producto a granel puede tener paquetes.',
    )
    expect(presentationErrorMessage(apiError(422, { code: 'PRESENTATION_VARIANT_REQUIRED' }))).toBe(
      'Elige la variante de la que se descuenta este paquete.',
    )
    expect(presentationErrorMessage(apiError(400, { code: 'PRESENTATION_QUANTITY_INVALID' }))).toBe(
      'Escribe la cantidad en kg, mayor que 0 y con hasta 3 decimales.',
    )
  })
})

// bulk-selling verify item 2: THE single exception to «never divide»: a figure that has no server
// display text is scaled by its own quantityScale, with the server's format (3 decimals, no grouping).
describe('scaledQuantityText / quantityText', () => {
  it('scale 1000 reads kg with 3 decimals and no thousands grouping', () => {
    expect(scaledQuantityText(12400, 1000, 'kg')).toBe('12.400 kg')
    expect(scaledQuantityText(-400, 1000, 'l')).toBe('-0.400 l')
    expect(scaledQuantityText(1234500, 1000, 'kg')).toBe('1234.500 kg')
  })

  it('scale 1 (or none) reads the integer as it is', () => {
    expect(scaledQuantityText(7, 1, null)).toBe('7')
    expect(scaledQuantityText(7, undefined, undefined)).toBe('7')
  })

  it('quantityText prefers the server display text', () => {
    expect(quantityText({ value: 12400, display: '12.400', scale: 1000, unit: 'kg' })).toBe('12.400 kg')
    expect(quantityText({ value: 12400, scale: 1000, unit: 'kg' })).toBe('12.400 kg')
    expect(quantityText({ value: 3, display: '3', scale: 1, unit: null })).toBe('3')
  })
})

// Live bulk audit B4 / M12: the back-to-units preview names the product's unit only and keeps the
// reasons that block the primary apart from the informative notes.
describe('conversionPreview — audit B4 / M12', () => {
  it('B4: the whole-number note names only the product unit', () => {
    const preview = conversionPreview({ toBulk: false, unit: 'KILOGRAMO', useStock: true, quantityDisplay: '2.000', displayUnit: 'kg' })
    expect(preview.notes.join(' ')).toContain('número entero de kg.')
    expect(preview.notes.join(' ')).not.toContain('kg o l')
  })

  it('M12: blocking reasons are listed apart, and say open documents may still block', () => {
    const preview = conversionPreview({
      toBulk: false, unit: 'KILOGRAMO', useStock: true, quantityDisplay: '5.250', displayUnit: 'kg', activePresentations: 2,
    })
    expect(preview.issues).toEqual([
      'Archiva los 2 paquetes activos antes de regresar a unidades.',
      '5.250 kg no es un número entero de kg: ajusta el inventario antes de regresar a unidades.',
    ])
    expect(preview.notes.join(' ')).not.toContain('Archiva')
    expect(preview.notes.join(' ')).toContain('documentos abiertos')
  })
})

// Live bulk audit B6 / M11: the product form names the product's unit («por kg», «Kilogramos»).
describe('productUnitWords (audit B6 / M11)', () => {
  it.each([
    ['KILOGRAMO', 'por kg', 'Kilogramos'],
    ['LITRO', 'por l', 'Litros'],
    ['GRAMO', 'por g', 'Gramos'],
    ['MILILITRO', 'por ml', 'Mililitros'],
    ['UNIDAD', 'por Unidad', 'Unidades'],
    ['PIEZA', 'por Unidad', 'Unidades'],
  ])('%s → %s / %s', (unit, per, plural) => {
    expect(productUnitWords(unit)).toEqual({ per, plural })
  })
})
