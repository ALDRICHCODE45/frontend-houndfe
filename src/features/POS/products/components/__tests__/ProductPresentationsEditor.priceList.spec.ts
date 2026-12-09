/**
 * bulk-selling T5 (S7, handoff 73 §4.2, §12.6): a pack without a fixed price follows the price list
 * of the sale (PUBLICO here, the customer's list at the sale); a fixed price is the same on every list.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { http } from '@/core/shared/api/http'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductPresentationsEditor from '../ProductPresentationsEditor.vue'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const bolsa = {
  id: 'pr1',
  productId: 'p1',
  variantId: null,
  name: 'Bolsa 400 g',
  baseQuantity: 400,
  baseQuantityDisplay: '0.400',
  displayUnit: 'kg',
  fixedPriceCents: null,
  priceCents: 3200,
  priceSource: 'COMPUTED',
  sku: null,
  barcode: null,
  position: 0,
  archivedAt: null,
  createdAt: 'x',
  updatedAt: 'x',
}
const costal = { ...bolsa, id: 'pr2', name: 'Costal 1 kg', fixedPriceCents: 7500, priceCents: 7500, priceSource: 'FIXED' }

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('ProductPresentationsEditor — price lists', () => {
  it('says a pack without a fixed price follows the price list of the sale', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [bolsa, costal] })
    mountWithUApp(ProductPresentationsEditor, {
      attachTo: document.body,
      props: { productId: 'p1', displayUnit: 'kg', canUpdate: true, variants: [] },
    })
    await flushPromises()
    const text = document.body.textContent ?? ''
    expect(text).toContain('Sin precio fijo, el paquete sigue la lista de precios de la venta')
    const rows = [...document.body.querySelectorAll('[data-testid="presentation-row"]')].map((r) => r.textContent ?? '')
    expect(rows[0]).toContain('Calculado · PUBLICO')
    expect(rows[1]).toContain('Precio fijo · en todas las listas')
  })
})
