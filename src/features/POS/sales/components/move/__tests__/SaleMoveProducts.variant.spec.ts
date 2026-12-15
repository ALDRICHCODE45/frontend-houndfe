// ODD move-sale T4 Part A (L10 M1; doc 79 §4, §11): a variant line picks a VARIANT of the destination; two
// variants of the same product are two choices, and the row shown is exactly what the move uses.
import { afterEach, describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleMoveProducts from '../SaleMoveProducts.vue'
import type { SaleMoveLine, SaleMoveLineChoice } from '../../../interfaces/sale-move.types'

const LINE: SaleMoveLine = {
  lineId: 'var',
  name: 'Arnés',
  variantName: 'Chico',
  quantity: 1,
  totalCents: 100,
  target: {
    status: 'NOT_LINKED',
    options: ['COPY', 'LINK_EXISTING'],
    candidates: [
      { productId: 'pa', variantId: 'va-s', name: 'Arnés Norte · Chico', sku: 'AR-S', barcode: null, matchedBy: ['SKU'], linked: false },
      { productId: 'pa', variantId: 'va-m', name: 'Arnés Norte · Mediano', sku: 'AR-S', barcode: null, matchedBy: ['SKU'], linked: false },
    ],
  },
}

function mountProducts(choice: SaleMoveLineChoice | null) {
  return mountWithUApp(SaleMoveProducts, {
    props: { lines: [LINE], choices: choice ? { var: choice } : {}, targetName: 'Sucursal Norte' },
    attachTo: document.body,
  })
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('SaleMoveProducts · variant candidates (M1)', () => {
  it('two variants of one product are two separate choices; choosing one emits its variant', async () => {
    const wrapper = mountProducts({ mode: 'LINK_EXISTING', targetProductId: null })
    const radios = [...document.querySelectorAll('[role="radiogroup"]')].at(-1)!.querySelectorAll('[role="radio"]')
    expect(radios).toHaveLength(2)
    ;(radios[1] as HTMLElement).click()
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('choose')?.at(-1)).toEqual(['var', { mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-m' }])
  })

  it('only the chosen variant is selected, and the title names exactly that variant', () => {
    mountProducts({ mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-m' })
    const radios = [...document.querySelectorAll('[role="radiogroup"]')].at(-1)!.querySelectorAll('[role="radio"]')
    expect(radios[0]!.getAttribute('aria-checked')).toBe('false')
    expect(radios[1]!.getAttribute('aria-checked')).toBe('true')
    expect(document.body.textContent).toContain('En Sucursal Norte: vincular con «Arnés Norte · Mediano»')
  })

  it('a single candidate variant is preselected with its variant (never just the product)', async () => {
    const one: SaleMoveLine = { ...LINE, target: { ...LINE.target, candidates: [(LINE.target as { candidates: never[] }).candidates[0]!] } as SaleMoveLine['target'] }
    const wrapper = mountWithUApp(SaleMoveProducts, { props: { lines: [one], choices: {}, targetName: 'Sucursal Norte' }, attachTo: document.body })
    const link = [...document.querySelectorAll('[role="radio"]')].find((radio) => radio.textContent?.includes('Vincular con uno existente')) as HTMLElement
    link.click()
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('choose')?.at(-1)).toEqual(['var', { mode: 'LINK_EXISTING', targetProductId: 'pa', targetVariantId: 'va-s' }])
  })
})
