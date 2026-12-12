/**
 * linked-products T6 (S4): an edit that is already saved (images, the variant modal session) knows
 * the value before the change, so a branch that still has it is not «own»; SKU_TAKEN /
 * BARCODE_TAKEN offer «Aplicar sin el SKU / el código».
 */
import { describe, expect, it } from 'vitest'
import type { LinkedApplyResult, LinkedPreview } from '../../interfaces/product-links.types'
import {
  buildLinkedApplyRows,
  linkedApplyResultView,
  linkedAutoTargets,
  linkedFieldKeys,
  linkedValuesEqual,
  LINKED_EXCLUDE_LABELS,
} from '../linkedApply'

const fp = (sizeBytes: number) => ({ variant: false, variantLinkKey: null, isMain: true, file: { mimeType: 'image/jpeg', sizeBytes }, url: null })

// Source already saved with 2 images; Norte still has the old single image, Sur its own one.
const preview: LinkedPreview = {
  groupId: 'g1',
  source: { values: { images: [fp(10), fp(20)], 'variant:k1:sku': 'NEW' }, redacted: [] },
  branches: [
    {
      tenantId: 'norte',
      name: 'Norte',
      productId: 'p-n',
      access: 'EDIT',
      token: 'v1.n',
      skipReason: null,
      fields: {
        images: { kind: 'value', value: [fp(10)], sameAsSource: false },
        'variant:k1:sku': { kind: 'value', value: 'OLD', sameAsSource: false },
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
        images: { kind: 'value', value: [fp(99)], sameAsSource: false },
        'variant:k1:sku': { kind: 'value', value: 'SUR-OWN', sameAsSource: false },
      },
    },
  ],
}

describe('rows of an already-saved edit with the value before the change', () => {
  const changes = ['images', 'variant:k1:sku']
  const rows = buildLinkedApplyRows(preview, {
    changes,
    after: {},
    afterSave: true,
    before: { images: [fp(10)], 'variant:k1:sku': 'OLD' },
  })

  it('a branch that still has the old value is not «own»', () => {
    const norte = rows.find((row) => row.tenantId === 'norte')!
    expect(norte.keys.every((key) => !key.ownValue)).toBe(true)
    expect(norte.warnings).toEqual([])
  })

  it('a branch with another value keeps the own-value warning', () => {
    const sur = rows.find((row) => row.tenantId === 'sur')!
    expect(sur.keys.map((key) => key.ownValue)).toEqual([true, true])
    expect(sur.warnings[0]).toBe('Sur tiene imágenes propias: se reemplazarán por las de aquí')
  })

  it('ALL_EXCEPT_OWN applies where the branch had the old value and keeps the own one', () => {
    // Sur: every key is its own value, so nothing is sent there.
    expect(linkedAutoTargets(rows, 'ALL_EXCEPT_OWN')).toEqual([{ tenantId: 'norte', token: 'v1.n' }])
  })

  it('without `before` it behaves as T4 (sameAsSource decides)', () => {
    const plain = buildLinkedApplyRows(preview, { changes, after: {}, afterSave: true })
    expect(plain[0]!.keys.every((key) => key.ownValue)).toBe(true)
  })
})

describe('linkedValuesEqual', () => {
  it('ignores blanks, key order and a variant price of 0 without tiers', () => {
    expect(linkedValuesEqual('variant:k:sku', '', null)).toBe(true)
    expect(linkedValuesEqual('variant:k:price:l1', { tiers: [], priceCents: 0 }, null)).toBe(true)
    expect(linkedValuesEqual('variant:k:price:l1', { priceCents: 500, tiers: [] }, { tiers: [], priceCents: 500 })).toBe(true)
    expect(linkedValuesEqual('variant:k:price:l1', { priceCents: 500, tiers: [] }, { priceCents: 600, tiers: [] })).toBe(false)
    expect(linkedValuesEqual('images', [fp(1)], [fp(2)])).toBe(false)
  })
})

describe('SKU_TAKEN / BARCODE_TAKEN', () => {
  const skipped = (reason: 'SKU_TAKEN' | 'BARCODE_TAKEN'): LinkedApplyResult => ({
    tenantId: 'norte',
    status: 'SKIPPED',
    reason,
    code: null,
    message: null,
    fields: null,
  })

  it('offers «Aplicar sin el SKU» / «Aplicar sin el código»', () => {
    const sku = linkedApplyResultView(skipped('SKU_TAKEN'), 'Norte')
    expect(sku.action).toBe('exclude')
    expect(sku.excludeField).toBe('sku')
    expect(LINKED_EXCLUDE_LABELS[sku.excludeField!]).toBe('Aplicar sin el SKU')
    const code = linkedApplyResultView(skipped('BARCODE_TAKEN'), 'Norte')
    expect(code.excludeField).toBe('barcode')
    expect(LINKED_EXCLUDE_LABELS.barcode).toBe('Aplicar sin el código')
  })

  it('finds the product and variant keys of that field', () => {
    expect(linkedFieldKeys(['name', 'sku', 'variant:k1:sku', 'variant:k1:barcode'], 'sku')).toEqual(['sku', 'variant:k1:sku'])
    expect(linkedFieldKeys(['addVariant:v1'], 'barcode')).toEqual([])
  })
})
