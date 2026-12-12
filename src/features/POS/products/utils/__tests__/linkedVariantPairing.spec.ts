/** linked-products T5 (handoff 75 §6.3): «Emparejar variantes» model and payload. */
import { describe, expect, it } from 'vitest'
import type { LinkedBranchProduct, LinkVariantMatches } from '../../interfaces/product-links.types'
import { assignPair, pairingChanges, pairingFromLinkResult, pairingFromLinked } from '../linkedVariantPairing'

const norte: LinkedBranchProduct = {
  tenantId: 'norte',
  name: 'Norte',
  access: 'EDIT',
  productId: 'n1',
  productName: 'Arnés',
  archived: false,
  differingFields: [],
  differingValues: {},
  stock: {
    stockOnHand: 7, availableToSell: 7, stockOnHandDisplay: '7', availableToSellDisplay: '7', displayUnit: null,
    variants: [
      { variantLinkKey: 'k1', variantId: 'w1', name: 'Chico / Azul', sku: 'AR-S', barcode: '0727711', stockOnHand: 3, availableToSell: 3, stockOnHandDisplay: '3', availableToSellDisplay: '3' },
      { variantLinkKey: 'k2', variantId: 'w2', name: null, sku: null, barcode: null, stockOnHand: 4, availableToSell: 4, stockOnHandDisplay: '4', availableToSellDisplay: '4' },
      { variantLinkKey: null, variantId: 'w3', name: null, sku: null, barcode: null, stockOnHand: 0, availableToSell: 0, stockOnHandDisplay: '0', availableToSellDisplay: '0' },
    ],
  },
}

const here = [
  { id: 'v1', name: 'Chico / Azul', sku: 'AR-S', barcode: null, variantLinkKey: 'k1' },
  { id: 'v2', name: 'Grande / Rojo', sku: null, barcode: '0727712', variantLinkKey: 'k2' },
  { id: 'v3', name: 'Mediano / Verde', sku: null, barcode: null, variantLinkKey: null },
]

describe('pairing from the product detail (GET /products/:id + /linked)', () => {
  it('pairs by link key and names the variants there (sku / barcode as a second line)', () => {
    const model = pairingFromLinked(here, norte)
    expect(model.initial).toEqual({ v1: 'w1', v2: 'w2', v3: null })
    expect(model.here.map((variant) => [variant.variantId, variant.name, variant.detail])).toEqual([
      ['v1', 'Chico / Azul', 'SKU AR-S'],
      ['v2', 'Grande / Rojo', 'Código 0727712'],
      ['v3', 'Mediano / Verde', null],
    ])
    expect(model.there.map((variant) => [variant.variantId, variant.name, variant.detail])).toEqual([
      ['w1', 'Chico / Azul', 'SKU AR-S · Código 0727711 · 3 en stock'],
      // Without a name from the server: the name of its pair here, said as such.
      ['w2', 'Igual que «Grande / Rojo» de aquí', '4 en stock'],
      ['w3', 'Variante sin nombre 1', 'Sin stock'],
    ])
  })
})

describe('pairing from a link result (variantMatches)', () => {
  const matches: LinkVariantMatches = {
    matched: [
      { variantLinkKey: 'k1', matchedBy: 'BARCODE', variants: [{ tenantId: 'centro', variantId: 'v1', name: 'Rojo / M' }, { tenantId: 'norte', variantId: 'w1', name: 'Rojo / M' }] },
    ],
    unmatched: [
      { tenantId: 'centro', variantId: 'v2', name: 'Azul / L' },
      { tenantId: 'norte', variantId: 'w2', name: 'Azul Large' },
      { tenantId: 'sur', variantId: 'x9', name: 'Otro' },
    ],
  }

  it('lists both sides with their names and the automatic pairs', () => {
    const model = pairingFromLinkResult(matches, 'centro', 'norte')
    expect(model.here.map((variant) => variant.name)).toEqual(['Rojo / M', 'Azul / L'])
    expect(model.there.map((variant) => variant.name)).toEqual(['Rojo / M', 'Azul Large'])
    expect(model.initial).toEqual({ v1: 'w1', v2: null })
  })
})

describe('payload of PUT /products/:id/linked/variants', () => {
  it('sends only what changed: unpairs (null) first, then pairs', () => {
    const initial = { v1: 'w1', v2: 'w2', v3: null }
    let draft = assignPair(initial, 'v3', 'w3')
    draft = assignPair(draft, 'v2', null)
    expect(pairingChanges(initial, draft, 'norte')).toEqual([
      { variantId: 'v2', tenantId: 'norte', targetVariantId: null },
      { variantId: 'v3', tenantId: 'norte', targetVariantId: 'w3' },
    ])
  })

  it('choosing a variant there that another one had moves it (one pair per branch)', () => {
    const initial = { v1: 'w1', v2: null }
    const draft = assignPair(initial, 'v2', 'w1')
    expect(draft).toEqual({ v1: null, v2: 'w1' })
    expect(pairingChanges(initial, draft, 'norte')).toEqual([
      { variantId: 'v1', tenantId: 'norte', targetVariantId: null },
      { variantId: 'v2', tenantId: 'norte', targetVariantId: 'w1' },
    ])
  })

  it('no changes → nothing to send', () => {
    expect(pairingChanges({ v1: 'w1' }, { v1: 'w1' }, 'norte')).toEqual([])
  })
})
