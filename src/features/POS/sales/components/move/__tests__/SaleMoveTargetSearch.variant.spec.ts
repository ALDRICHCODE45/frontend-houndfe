// ODD move-sale T4 Part A (L10 M1; doc 79 §3.1, §4): «Buscar uno de Norte» lists only the rows a line can
// use — plain products for a plain line, variants for a variant line — and the pick carries the variant.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleMoveTargetSearch from '../SaleMoveTargetSearch.vue'
import { saleMoveApi } from '../../../api/saleMove.api'

vi.mock('../../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: { targetProducts: vi.fn() } }
})
const search = vi.mocked(saleMoveApi.targetProducts)

const PLAIN = { productId: 'p-plain', name: 'Arnés liso', variantId: null, variantName: null, sku: 'AR', barcode: null, linked: false, stock: 2 }
const VAR_S = { productId: 'p-var', name: 'Arnés', variantId: 'v-s', variantName: 'Chico', sku: 'AR-S', barcode: null, linked: false, stock: 4 }
const VAR_M = { ...VAR_S, variantId: 'v-m', variantName: 'Mediano', sku: 'AR-M' }

function mountSearch(variantLine: boolean) {
  return mountWithUApp(SaleMoveTargetSearch, {
    props: { saleId: 'sale-1', targetTenantId: 'norte', targetName: 'Sucursal Norte', lineName: 'Arnés · Chico', variantLine },
    attachTo: document.body,
  })
}

async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('[data-testid="sale-move-target-search"]')!
  input.value = value
  input.dispatchEvent(new Event('input'))
  await vi.advanceTimersByTimeAsync(400)
  await flushPromises()
}

const options = () => [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent ?? '')

beforeEach(() => {
  vi.useFakeTimers()
  search.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('SaleMoveTargetSearch · variants (M1)', () => {
  it('a variant line lists only variants, says so, and the pick carries productId + variantId + the row name', async () => {
    search.mockResolvedValueOnce({ items: [PLAIN, VAR_S, VAR_M], nextCursor: null })
    const wrapper = mountSearch(true)
    expect(document.body.textContent).toContain('Esta línea es una variante: solo se muestran variantes de Norte.')
    await type('arnés')
    expect(options()).toHaveLength(2)
    expect(options()[0]).toContain('Arnés · Chico')
    expect(options()[1]).toContain('Arnés · Mediano')
    expect(document.body.textContent).toContain('2 variantes para «arnés». Elige una de la lista.')
    ;(document.querySelectorAll('[role="option"]')[1] as HTMLElement).click()
    expect(wrapper.emitted('pick')?.[0]?.[0]).toEqual({ productId: 'p-var', variantId: 'v-m', name: 'Arnés · Mediano' })
  })

  it('a plain line lists only products without variants', async () => {
    search.mockResolvedValueOnce({ items: [PLAIN, VAR_S, VAR_M], nextCursor: null })
    const wrapper = mountSearch(false)
    expect(document.body.textContent).not.toContain('Esta línea es una variante')
    await type('arnés')
    expect(options()).toHaveLength(1)
    expect(options()[0]).toContain('Arnés liso')
    ;(document.querySelector('[role="option"]') as HTMLElement).click()
    expect(wrapper.emitted('pick')?.[0]?.[0]).toEqual({ productId: 'p-plain', variantId: null, name: 'Arnés liso' })
  })

  it('a page whose rows all are of the other kind says so and still offers «Cargar más»', async () => {
    search.mockResolvedValueOnce({ items: [VAR_S], nextCursor: 'c2' })
    mountSearch(false)
    await type('arnés')
    expect(options()).toHaveLength(0)
    expect(document.body.textContent).toContain('Ningún producto sin variantes de Norte coincide con «arnés» en esta página.')
    expect(document.querySelector('[data-testid="sale-move-target-more"]')).not.toBeNull()
  })
})
