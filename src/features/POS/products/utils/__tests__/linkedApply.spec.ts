/**
 * linked-products T4 (S4, handoff 75 §5, §7; artboard 04): the change keys of an edit, the rows of
 * «¿Aplicar también en otras sucursales?», the apply targets per preference and each per-branch
 * result in words.
 */
import { describe, expect, it } from 'vitest'
import type { LinkedApplyResult, LinkedPreview } from '../../interfaces/product-links.types'
import type { ProductFormInput } from '../../interfaces/product.types'
import { productToFormInput } from '../../composables/useProductForm'
import {
  clipChangePair,
  buildLinkedApplyRows,
  linkedApplyResultView,
  linkedAutoTargets,
  linkedChangeRows,
  linkedTargetsFor,
  linkedValueText,
  LINKED_APPLY_MODE_LABELS,
  productFormChangeKeys,
  productFormLinkedValues,
  sanitizeLinkedChanges,
  variantPatchChangeKeys,
} from '../linkedApply'

const baseProduct = {
  id: 'p1',
  name: 'Croqueta',
  type: 'PRODUCT',
  sku: 'CRO-1',
  barcode: '',
  categoryId: 'cat-1',
  brandId: '',
  description: 'Fórmula para gato adulto',
  location: '',
  satKey: '',
  unit: 'UNIDAD',
  priceCents: 68900,
  quantity: 12,
  minQuantity: 5,
  useStock: true,
  useLotsAndExpirations: false,
  hasVariants: false,
  sellInPos: true,
  includeInOnlineCatalog: true,
  requiresPrescription: false,
  chargeProductTaxes: true,
  ivaRate: 'IVA_16',
  iepsRate: 'NO_APLICA',
  purchaseCostMode: 'NET',
  purchaseNetCostCents: 51200,
  purchaseGrossCostCents: 0,
  serviceDetail: null,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as unknown as Parameters<typeof productToFormInput>[0]

const form = (): ProductFormInput => productToFormInput(baseProduct)

const ctx = {
  priceListName: (id: string) => ({ 'gl-pub': 'PUBLICO', 'gl-may': 'Mayoreo' })[id] ?? null,
  variantName: (key: string) => ({ k1: 'Chico / Azul' })[key] ?? null,
  categoryName: (id: string) => ({ 'cat-1': 'Alimento', 'cat-2': 'Accesorios' })[id] ?? null,
}

describe('change keys of an edit (§5.1)', () => {
  it('maps the changed product fields of the form to their keys', () => {
    const after = { ...form(), name: 'Croqueta 1.8 kg', minQuantity: 8, description: 'Con omega 3', categoryId: 'cat-2' }
    expect(productFormChangeKeys(form(), after).sort()).toEqual(['categoryId', 'description', 'minQuantity', 'name'])
  })

  it('reads the price as priceCents and both cost fields as one purchaseCost key', () => {
    const after = { ...form(), price: '749.00', purchaseCost: '540.00', purchaseCostMode: 'GROSS' as const }
    expect(productFormChangeKeys(form(), after).sort()).toEqual(['priceCents', 'purchaseCost'])
    expect(productFormChangeKeys(form(), after, { ignore: ['priceCents'] })).toEqual(['purchaseCost'])
  })

  it('never yields a stock key (quantity, hasVariants)', () => {
    const after = { ...form(), quantity: 99, hasVariants: true }
    expect(productFormChangeKeys(form(), after)).toEqual([])
  })

  it('does not count a blank that only changes shape', () => {
    const before = { ...form(), location: '' }
    const after = { ...form(), location: '   ' }
    expect(productFormChangeKeys(before, after)).toEqual([])
  })

  it('gives the new values in the preview shape for «antes → ahora»', () => {
    const values = productFormLinkedValues({ ...form(), price: '749.00', purchaseCost: '540.00', categoryId: '' })
    expect(values.priceCents).toBe(74900)
    expect(values.purchaseCost).toEqual({ mode: 'NET', netCents: 54000, grossCents: null })
    expect(values.categoryId).toBeNull()
    expect(values.minQuantity).toBe(5)
  })

  it('maps a variant PATCH to variant keys, never its stock', () => {
    expect(
      variantPatchChangeKeys('k1', { sku: 'A', barcode: 'B', minQuantity: 2, purchaseNetCostCents: 100, quantity: 5 } as never).sort(),
    ).toEqual(['variant:k1:barcode', 'variant:k1:minQuantity', 'variant:k1:purchaseCost', 'variant:k1:sku'])
  })

  it('drops stock keys, repeats and an archive together with a restore', () => {
    expect(sanitizeLinkedChanges(['name', 'quantity', 'name', 'variant:k1:stockOnHand', 'lots', 'images'])).toEqual(['name', 'images'])
    expect(sanitizeLinkedChanges(['archiveProduct', 'restoreProduct'])).toEqual(['restoreProduct'])
    expect(sanitizeLinkedChanges(['restoreProduct', 'archiveProduct'])).toEqual(['archiveProduct'])
  })
})

describe('values in words', () => {
  it('formats money, price lists, costs, booleans and names', () => {
    expect(linkedValueText('priceCents', 72000)).toBe('$720.00')
    expect(linkedValueText('priceList:gl-may', { priceCents: 70000, tiers: [{ minQuantity: 10, priceCents: 65000 }] })).toBe(
      '$700.00 · 1 escalonado',
    )
    expect(linkedValueText('priceList:gl-may', null)).toBe('Sin precio')
    expect(linkedValueText('purchaseCost', { mode: 'NET', netCents: 51200, grossCents: 59392 })).toBe('$512.00')
    expect(linkedValueText('variant:k1:purchaseCost', 1500)).toBe('$15.00')
    expect(linkedValueText('sellInPos', false)).toBe('No')
    expect(linkedValueText('categoryId', 'cat-2', ctx)).toBe('Accesorios')
    expect(linkedValueText('location', '')).toBe('—')
    expect(linkedValueText('ivaRate', 'IVA_16')).toBe('16%')
    expect(linkedValueText('archiveProduct', true)).toBe('Archivado')
    expect(linkedValueText('images', [{}, {}])).toBe('2 imágenes')
    expect(linkedValueText('removeVariant:k1', null)).toBe('Eliminada')
    expect(linkedValueText('addVariant:v9', { variantId: 'v9', name: 'Grande' })).toBe('Grande')
  })
})

// ── Dialog rows (artboard 04) ────────────────────────────────────────────────

const preview: LinkedPreview = {
  groupId: 'g1',
  source: { values: { priceCents: 68900, purchaseCost: { mode: 'NET', netCents: 51200, grossCents: 0 }, minQuantity: 5 }, redacted: [] },
  branches: [
    {
      tenantId: 'norte',
      name: 'Norte',
      productId: 'p-n',
      access: 'EDIT',
      token: 'v1.n',
      skipReason: null,
      fields: {
        priceCents: { kind: 'value', value: 72000, sameAsSource: false },
        purchaseCost: { kind: 'redacted' },
        minQuantity: { kind: 'value', value: 5, sameAsSource: true },
      },
    },
    {
      tenantId: 'sur',
      name: 'Sur',
      productId: 'p-s',
      access: 'EDIT',
      token: 'v1.s',
      skipReason: null,
      fields: {
        priceCents: { kind: 'value', value: 68900, sameAsSource: true },
        purchaseCost: { kind: 'value', value: { mode: 'NET', netCents: 51200, grossCents: 0 }, sameAsSource: true },
        minQuantity: { kind: 'value', value: 5, sameAsSource: true },
      },
    },
    { tenantId: 'pon', name: 'Poniente', productId: null, access: 'NONE', token: null, skipReason: 'NOT_A_MEMBER', fields: {} },
    { tenantId: 'ori', name: 'Oriente', productId: 'p-o', access: 'READ', token: 'v1.o', skipReason: null, fields: {} },
    { tenantId: 'este', name: 'Este', productId: 'p-e', access: 'EDIT', token: 'v1.e', skipReason: 'NO_PERMISSION', fields: {} },
    { tenantId: 'oeste', name: 'Oeste', productId: null, access: 'NONE', token: null, skipReason: null, fields: {} },
  ],
}
const changes = ['priceCents', 'purchaseCost', 'minQuantity']
const after = { priceCents: 74900, purchaseCost: { mode: 'NET', netCents: 54000, grossCents: null }, minQuantity: 8 }

describe('dialog rows', () => {
  const rows = buildLinkedApplyRows(preview, { changes, after, context: ctx })
  const row = (id: string) => rows.find((r) => r.tenantId === id)!

  it('lists «Tus cambios» with antes → ahora', () => {
    expect(linkedChangeRows(changes, preview.source, after, ctx)).toEqual([
      { key: 'priceCents', label: 'Precio de venta', before: '$689.00', after: '$749.00' },
      { key: 'purchaseCost', label: 'Costo', before: '$512.00', after: '$540.00' },
      { key: 'minQuantity', label: 'Existencias mínimas', before: '5', after: '8' },
    ])
  })

  it('makes an EDIT branch selectable and warns where it has its own value', () => {
    expect(row('norte').selectable).toBe(true)
    expect(row('norte').warnings).toEqual(['Norte tiene precio propio: $720.00 → quedará $749.00'])
    expect(row('sur').warnings).toEqual([])
    expect(row('sur').summary).toBe('Tiene los mismos valores que aquí antes de tu cambio. Quedará igual que aquí.')
  })

  it('excludes a redacted cost and says why', () => {
    expect(row('norte').forcedExcluded).toEqual(['purchaseCost'])
    const cost = row('norte').keys.find((k) => k.key === 'purchaseCost')!
    expect(cost.toggleable).toBe(false)
    expect(cost.text).toBe('Sin permiso para ver el costo en Norte: no se aplica ahí')
  })

  it('disables NONE / READ / skipped branches with the reason in words', () => {
    expect(row('pon')).toMatchObject({ selectable: false, reason: 'No perteneces a Poniente: se queda como está.' })
    expect(row('ori')).toMatchObject({ selectable: false, reason: 'Solo puedes ver los productos de Oriente, no editarlos: se queda como está.' })
    expect(row('este')).toMatchObject({ selectable: false, reason: 'No tienes permiso para editar productos en Este: se queda como está.' })
    expect(row('oeste')).toMatchObject({ selectable: false, reason: 'No puedes ver los productos de Oeste: se queda como está.' })
  })

  it('builds targets with the token and every excluded key per branch', () => {
    expect(linkedTargetsFor(rows, ['norte', 'sur', 'pon'], { norte: ['minQuantity'], sur: [] })).toEqual([
      { tenantId: 'norte', token: 'v1.n', excludeChanges: ['purchaseCost', 'minQuantity'] },
      { tenantId: 'sur', token: 'v1.s' },
    ])
  })

  it('never targets a branch with nothing left to apply', () => {
    expect(linkedTargetsFor(rows, ['norte'], { norte: ['priceCents', 'minQuantity'] })).toEqual([])
  })

  it('treats a variant not linked there as excluded', () => {
    const missing = buildLinkedApplyRows(
      {
        ...preview,
        branches: [{ ...preview.branches[0]!, fields: { 'variant:k1:priceCents': { kind: 'missing' }, priceCents: { kind: 'value', value: 1, sameAsSource: true } } }],
      },
      { changes: ['variant:k1:priceCents', 'priceCents'], after: {}, context: ctx },
    )[0]!
    expect(missing.forcedExcluded).toEqual(['variant:k1:priceCents'])
    expect(missing.keys[0]!.text).toBe('Chico / Azul no está vinculada en Norte: no se aplica ahí')
  })
})

describe('preference modes without the dialog (§7)', () => {
  const rows = buildLinkedApplyRows(preview, { changes, after, context: ctx })

  it('ALL_EXCEPT_OWN applies to every EDIT branch but keeps its own values', () => {
    expect(linkedAutoTargets(rows, 'ALL_EXCEPT_OWN')).toEqual([
      { tenantId: 'norte', token: 'v1.n', excludeChanges: ['purchaseCost', 'priceCents'] },
      { tenantId: 'sur', token: 'v1.s' },
    ])
  })

  it('ALL applies every key, own values included', () => {
    expect(linkedAutoTargets(rows, 'ALL')).toEqual([
      { tenantId: 'norte', token: 'v1.n', excludeChanges: ['purchaseCost'] },
      { tenantId: 'sur', token: 'v1.s' },
    ])
  })

  it('has the four labels of the owner', () => {
    expect(LINKED_APPLY_MODE_LABELS).toEqual({
      ASK: 'Preguntarme siempre',
      ALL_EXCEPT_OWN: 'Aplicar siempre en todas, salvo valores propios',
      ALL: 'Aplicar siempre en todas (incluso valores propios)',
      NEVER: 'No preguntar',
    })
  })
})

describe('result per branch in words (§5.3)', () => {
  const view = (result: LinkedApplyResult) => linkedApplyResultView(result, 'Norte', ctx)
  const skipped = (reason: string, extra: object = {}) =>
    view({ tenantId: 'n', status: 'SKIPPED', reason, code: null, message: null, fields: null, ...extra } as LinkedApplyResult)

  it('Aplicado lists what changed and notes the warnings', () => {
    const applied = view({
      tenantId: 'n',
      status: 'APPLIED',
      applied: ['priceCents', 'minQuantity'],
      excluded: ['purchaseCost'],
      warnings: ['COST_NOT_COPIED', 'IMAGES_NOT_COPIED'],
    })
    expect(applied).toMatchObject({ tone: 'success', badge: 'Aplicado', action: 'none' })
    expect(applied.text).toBe('Precio de venta y Existencias mínimas. No se aplicó: Costo.')
    expect(applied.notes).toEqual([
      'La variante se creó sin costo en Norte: no tienes permiso para ver el costo aquí.',
      'Las imágenes no se copiaron a Norte.',
    ])
  })

  it('Sin cambios', () => {
    expect(view({ tenantId: 'n', status: 'UNCHANGED' })).toMatchObject({ badge: 'Sin cambios', text: 'Ya tenía esos mismos valores.' })
  })

  it('each skip reason in words', () => {
    expect(skipped('NOT_A_MEMBER')).toMatchObject({ badge: 'Omitido', text: 'No perteneces a Norte. Se quedó como estaba.' })
    expect(skipped('NO_PERMISSION').text).toBe('No tienes permiso para editar productos en Norte. Pídelo a quien administra tu negocio.')
    expect(skipped('TENANT_INACTIVE').text).toBe('Norte está inactiva; no se cambió.')
    expect(skipped('NOT_LINKED').text).toBe('Este producto ya no está vinculado en Norte; no se cambió.')
    expect(skipped('VARIANT_NOT_LINKED').text).toBe('Una variante de este cambio no está vinculada en Norte. No se cambió nada en Norte.')
    expect(skipped('SKU_TAKEN').text).toBe('Otro producto de Norte ya usa ese SKU. No se cambió nada en Norte.')
    expect(skipped('BARCODE_TAKEN').text).toBe('Otro producto de Norte ya usa ese código de barras. No se cambió nada en Norte.')
    expect(skipped('VALIDATION', { code: 'LINKED_VARIANT_HAS_STOCK' }).text).toBe(
      'La variante tiene stock en Norte. Déjala en 0 allí (ajuste o traspaso) y vuelve a intentarlo.',
    )
    expect(skipped('VALIDATION', { code: 'IMAGES_NOT_COPIED' })).toMatchObject({
      text: 'No se pudieron copiar las imágenes a Norte. No se cambió nada allí.',
      action: 'retry',
    })
    expect(skipped('VALIDATION', { code: 'LINKED_STOCK_NOT_PROPAGATED' }).text).toBe(
      'En Norte el producto no tiene variantes: agregarla pondría en 0 su stock, así que no se cambió.',
    )
    expect(skipped('VALIDATION', { code: 'OTHER', message: 'x' }).text).toBe('Norte no aceptó el cambio. Revísalo allí.')
  })

  it('CONFLICT says what Norte has now and offers «Revisar de nuevo»', () => {
    const conflict = skipped('CONFLICT', { fields: { priceCents: { kind: 'value', value: 73500, sameAsSource: null } } })
    expect(conflict).toMatchObject({ badge: 'Cambió mientras editabas', action: 'review' })
    expect(conflict.text).toBe('Norte cambió mientras editabas. Ahora tiene Precio de venta $735.00. No se cambió nada en Norte.')
    expect(skipped('CONFLICT').text).toBe('Norte cambió mientras editabas. No se cambió nada en Norte.')
  })

  it('Falló offers «Reintentar»', () => {
    expect(view({ tenantId: 'n', status: 'FAILED' })).toMatchObject({
      tone: 'danger',
      badge: 'Falló',
      text: 'No se pudo aplicar. No se cambió nada en Norte. Reintentar es seguro.',
      action: 'retry',
    })
  })
})

describe('long values keep the change visible (live audit 2026-12-12)', () => {
  const before = 'Prueba T7 live 20261212100100 paginado 3'
  const after = 'Prueba T7 live 20261212100100 paginado light-1440'
  const source = { values: { name: before }, redacted: [] }

  it('«Tus cambios»: both sides start near where they differ, not at the shared start (a word joiner keeps «…» with its text)', () => {
    expect(linkedChangeRows(['name'], source, { name: after })).toEqual([
      { key: 'name', label: 'Nombre', before: '…\u206020261212100100 paginado 3', after: '…\u206020261212100100 paginado light-1440' },
    ])
  })

  it('a long value that differs early keeps its start', () => {
    const long = 'Croqueta para gato adulto sabor salmón y arroz integral 1.8 kg'
    const [row] = linkedChangeRows(['name'], { values: { name: long }, redacted: [] }, { name: `Galleta${long.slice(8)}` })
    expect(row!.before).toBe('Croqueta para gato adulto sabor salmón…')
    expect(row!.after).toBe('Galleta para gato adulto sabor salmón y…')
  })

  it('«Ver detalle»: the value there and the new one are clipped the same way', () => {
    const rows = buildLinkedApplyRows(
      {
        groupId: 'g1',
        source: { values: { name: after }, redacted: [] },
        branches: [
          {
            tenantId: 'norte',
            name: 'Norte',
            productId: 'p-n',
            access: 'EDIT',
            token: 'v1.n',
            skipReason: null,
            fields: { name: { kind: 'value', value: before, sameAsSource: false } },
          },
        ],
      },
      { changes: ['name'], after: { name: after }, before: { name: before } },
    )
    expect(rows[0]!.keys[0]!.text).toBe('…\u206020261212100100 paginado 3 → …\u206020261212100100 paginado light-1440')
  })
})

describe('clipChangePair with equal long values (verify acff63a9 #4)', () => {
  it('shows the start of the value, not only its tail', () => {
    const value = 'Croqueta Hill\'s Science Diet Gato Adulto Pollo 1.8 kg edición limitada'
    const [before, after] = clipChangePair(value, value)
    expect(after.startsWith('Croqueta')).toBe(true)
    expect(before).toBe(after)
  })
})
