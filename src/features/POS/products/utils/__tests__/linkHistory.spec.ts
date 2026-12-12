/** linked-products T7 (S5, S6; handoff 75 §8.1): each link-history event as one line in words. */
import { describe, expect, it } from 'vitest'
import type { LinkHistoryEvent, LinkHistorySide } from '../../interfaces/product-links.types'
import { linkHistoryEventView, linkHistoryFullDate, linkHistoryReasonText, type LinkHistoryContext } from '../linkHistory'

const here: LinkHistorySide = { tenantId: 'centro', name: 'Sucursal Centro', productId: 'p1', productName: 'Croquetas 2kg' }
const norte: LinkHistorySide = { tenantId: 'norte', name: 'Sucursal Norte', productId: 'n1', productName: 'Croquetas 2 kg' }
const norteHidden: LinkHistorySide = { tenantId: 'norte', name: 'Sucursal Norte', productId: null, productName: null }
const norteDeleted: LinkHistorySide = { tenantId: 'norte', name: 'Sucursal Norte', productId: 'n1', productName: null }

const context: LinkHistoryContext = {
  productId: 'p1',
  tenantId: 'centro',
  priceListName: (id) => (id === 'l1' ? 'Mayoreo' : null),
  variantName: (key) => ({ k1: 'Chico', k2: 'Grande' })[key] ?? null,
}

function event(overrides: Partial<LinkHistoryEvent> = {}): LinkHistoryEvent {
  return {
    id: 'e1',
    at: '2026-11-03T02:43:00.000Z',
    op: 'APPLY',
    status: 'APPLIED',
    reason: null,
    code: null,
    by: { userId: 'u1', name: 'Ana López' },
    source: here,
    target: norte,
    keys: { applied: [], excluded: [] },
    warnings: [],
    ...overrides,
  }
}

const view = (overrides: Partial<LinkHistoryEvent> = {}) => linkHistoryEventView(event(overrides), context)

describe('COPY', () => {
  it('created a copy in the other branch', () => {
    expect(view({ op: 'COPY', status: 'CREATED' })).toMatchObject({ title: 'Creó una copia en Sucursal Norte', tone: 'neutral', details: [] })
  })
  it('skipped with its reason in words', () => {
    expect(view({ op: 'COPY', status: 'SKIPPED', reason: 'SKU_TAKEN' })).toMatchObject({
      title: 'Copia en Sucursal Norte omitida: SKU ya usado',
      tone: 'warning',
    })
  })
  it('failed', () => {
    expect(view({ op: 'COPY', status: 'FAILED' })).toMatchObject({ title: 'Falló la copia en Sucursal Norte', tone: 'danger' })
  })
  it('this product was created as a copy from another branch', () => {
    expect(view({ op: 'COPY', status: 'CREATED', source: norte, target: here }).title).toBe('Creó este producto como copia de Sucursal Norte')
  })
  it('warnings in words', () => {
    expect(view({ op: 'COPY', status: 'CREATED', warnings: ['IMAGES_NOT_COPIED', 'COST_NOT_COPIED'] }).details).toEqual([
      'Las imágenes no se copiaron.',
      'El costo no se copió: faltaba permiso para ver el costo.',
    ])
  })
})

describe('APPLY', () => {
  it('applied keys in words, and the excluded ones', () => {
    expect(view({ keys: { applied: ['priceCents', 'description'], excluded: ['purchaseCost'] } })).toMatchObject({
      title: 'Aplicó Precio de venta y Descripción en Sucursal Norte',
      details: ['Sin aplicar: Costo'],
      tone: 'neutral',
    })
  })
  it('price lists and variant keys use their names', () => {
    expect(view({ keys: { applied: ['priceList:l1', 'variant:k1:sku'], excluded: [] } }).title).toBe(
      'Aplicó Precio en Mayoreo y Chico: SKU en Sucursal Norte',
    )
  })
  it('applied from another branch to this product', () => {
    expect(view({ source: norte, target: here, keys: { applied: ['name'], excluded: [] } }).title).toBe('Aplicó Nombre desde Sucursal Norte')
  })
  it('without keys still says it applied', () => {
    expect(view().title).toBe('Aplicó cambios en Sucursal Norte')
  })
  it('unchanged', () => {
    expect(view({ status: 'UNCHANGED', keys: { applied: ['name'], excluded: [] } })).toMatchObject({
      title: 'Sin cambios en Sucursal Norte',
      details: ['Ya tenía los mismos valores: Nombre'],
      tone: 'neutral',
    })
  })
  it('skipped with the reason and what was tried', () => {
    expect(view({ status: 'SKIPPED', reason: 'CONFLICT', keys: { applied: ['name'], excluded: [] } })).toMatchObject({
      title: 'Omitido en Sucursal Norte: cambió mientras se editaba',
      details: ['Se intentó: Nombre'],
      tone: 'warning',
    })
  })
  it('VALIDATION reads its code', () => {
    expect(view({ status: 'SKIPPED', reason: 'VALIDATION', code: 'LINKED_VARIANT_HAS_STOCK' }).title).toBe(
      'Omitido en Sucursal Norte: la variante tenía stock',
    )
  })
  it('failed', () => {
    expect(view({ status: 'FAILED', keys: { applied: ['name'], excluded: [] } })).toMatchObject({
      title: 'Falló en Sucursal Norte',
      details: ['Se intentó: Nombre'],
      tone: 'danger',
    })
  })
  it('the other product was deleted: says so, never invents its name', () => {
    expect(view({ target: norteDeleted, keys: { applied: ['name'], excluded: [] } }).details).toEqual([
      'El producto de Sucursal Norte ya fue eliminado.',
    ])
  })
})

describe('LINK / UNLINK', () => {
  it('linked with the other product when its name is known', () => {
    expect(view({ op: 'LINK', status: 'LINKED' }).title).toBe('Vinculó con Croquetas 2 kg (Sucursal Norte)')
  })
  it('only the branch when the product is not visible (productId null)', () => {
    expect(view({ op: 'LINK', status: 'LINKED', target: norteHidden }).title).toBe('Vinculó con Sucursal Norte')
  })
  it('a deleted other product', () => {
    expect(view({ op: 'LINK', status: 'LINKED', target: norteDeleted }).title).toBe('Vinculó con un producto eliminado (Sucursal Norte)')
  })
  it('the other side may be the source', () => {
    expect(view({ op: 'LINK', status: 'LINKED', source: norteHidden, target: here }).title).toBe('Vinculó con Sucursal Norte')
  })
  it('skipped and failed', () => {
    expect(view({ op: 'LINK', status: 'SKIPPED', reason: 'GROUP_CONFLICT', target: norteHidden }).title).toBe(
      'Vínculo con Sucursal Norte omitido: ya estaban en grupos distintos',
    )
    expect(view({ op: 'LINK', status: 'FAILED', target: norteHidden })).toMatchObject({
      title: 'Falló el vínculo con Sucursal Norte',
      tone: 'danger',
    })
  })
  it('unlinked this product (source and target are the same product)', () => {
    expect(view({ op: 'UNLINK', status: 'UNLINKED', source: here, target: here }).title).toBe('Desvinculó este producto')
  })
  it('an older event of another branch unlinking its product', () => {
    expect(view({ op: 'UNLINK', status: 'UNLINKED', source: norteHidden, target: norteHidden }).title).toBe(
      'Desvinculó el producto de Sucursal Norte',
    )
  })
})

describe('PAIR_VARIANTS', () => {
  it('paired with the variant names here', () => {
    expect(view({ op: 'PAIR_VARIANTS', status: 'PAIRED', keys: { applied: ['k1', 'k2'], excluded: [] } })).toMatchObject({
      title: 'Emparejó variantes con Croquetas 2 kg (Sucursal Norte)',
      details: ['Variantes: Chico y Grande'],
    })
  })
  it('unknown variant keys are counted, never named', () => {
    expect(view({ op: 'PAIR_VARIANTS', status: 'PAIRED', keys: { applied: ['k1', 'zz', 'yy'], excluded: [] } }).details).toEqual([
      'Variantes: Chico y 2 más',
    ])
    expect(view({ op: 'PAIR_VARIANTS', status: 'PAIRED', keys: { applied: ['zz'], excluded: [] } }).details).toEqual(['1 variante'])
  })
  it('nothing changed for that branch', () => {
    expect(view({ op: 'PAIR_VARIANTS', status: 'PAIRED', target: norteHidden }).details).toEqual(['Sin cambios en las parejas'])
  })
})

describe('DISMISS / UNDISMISS', () => {
  it('marked «No son el mismo» with the other product', () => {
    expect(view({ op: 'DISMISS', status: 'DISMISSED' }).title).toBe('Marcó “No son el mismo” con Croquetas 2 kg (Sucursal Norte)')
  })
  it('undid it', () => {
    expect(view({ op: 'UNDISMISS', status: 'UNDISMISSED', target: norteHidden }).title).toBe('Deshizo “No son el mismo” con Sucursal Norte')
  })
})

describe('who, unknown values', () => {
  it('meta says who did it', () => {
    expect(view().who).toBe('por Ana López')
  })
  it('a null by (or a by without name) reads «por un usuario»', () => {
    expect(view({ by: null }).who).toBe('por un usuario')
    expect(view({ by: { userId: 'u1', name: null } }).who).toBe('por un usuario')
  })
  it('an unknown op is shown generically with the other branch', () => {
    expect(view({ op: 'UNKNOWN', status: 'UNKNOWN', target: norteHidden })).toMatchObject({ title: 'Movimiento con Sucursal Norte', tone: 'neutral' })
  })
  it('an unknown status never claims success', () => {
    expect(view({ op: 'COPY', status: 'UNKNOWN' }).title).toBe('Copia en Sucursal Norte')
    expect(view({ op: 'APPLY', status: 'UNKNOWN', keys: { applied: ['name'], excluded: [] } }).title).toBe('Cambios en Sucursal Norte')
  })
  it('without a target branch', () => {
    expect(view({ op: 'COPY', status: 'FAILED', target: null }).title).toBe('Falló la copia en otra sucursal')
  })
})

describe('reasons in words', () => {
  it.each([
    ['SKU_TAKEN', null, 'SKU ya usado'],
    ['BARCODE_TAKEN', null, 'código de barras ya usado'],
    ['ALREADY_LINKED', null, 'ya estaba vinculado'],
    ['NOT_A_MEMBER', null, 'sin acceso a esa sucursal'],
    ['NO_PERMISSION', null, 'sin permiso en esa sucursal'],
    ['TENANT_INACTIVE', null, 'sucursal inactiva'],
    ['NOT_LINKED', null, 'ya no estaba vinculado'],
    ['VARIANT_NOT_LINKED', null, 'una variante no estaba vinculada'],
    ['NOT_FOUND', null, 'el producto ya no existía'],
    ['BRANCH_TWICE', null, 'dos productos de la misma sucursal'],
    ['TOO_FEW_MEMBERS', null, 'faltaba un producto de otra sucursal'],
    ['VALIDATION', 'LINKED_STOCK_NOT_PROPAGATED', 'el producto no tenía variantes allí'],
    ['VALIDATION', 'IMAGES_NOT_COPIED', 'no se pudieron copiar las imágenes'],
    ['VALIDATION', null, 'no pasó la revisión'],
    ['SOMETHING_NEW', null, 'otro motivo'],
    [null, null, 'otro motivo'],
  ])('%s / %s → %s', (reason, code, words) => {
    expect(linkHistoryReasonText(reason, code)).toBe(words)
  })
})

describe('full date (title of the short date)', () => {
  it('long date with time in Mexico City', () => {
    expect(linkHistoryFullDate('2026-11-03T02:43:00.000Z')).toBe('2 de noviembre de 2026, 20:43')
  })
  it('an invalid date is empty', () => {
    expect(linkHistoryFullDate('nope')).toBe('')
  })
})
