// ODD move-sale T3 item 8 (doc 79 §3.1; system.md «Picker that accepts only results of the typed
// text», «Picker result row as a listbox»): «Buscar uno de Norte» for «Vincular con uno existente».
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import SaleMoveTargetSearch from '../SaleMoveTargetSearch.vue'
import { saleMoveApi, SaleMoveRequestError } from '../../../api/saleMove.api'

vi.mock('../../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: { targetProducts: vi.fn() } }
})
const search = vi.mocked(saleMoveApi.targetProducts)

const ROW = { productId: 'p1', name: 'Collar Kong', variantId: 'v1', variantName: 'M', sku: 'KNG-M', barcode: '750', linked: false, stock: -1 }
// T4 (M1): the line is a variant line, so both rows are variants (plain rows are tested in .variant.spec).
const LINKED = { ...ROW, productId: 'p2', name: 'Collar Rogz', variantId: 'v2', variantName: 'L', linked: true, stock: null }

function mountSearch() {
  return mountWithUApp(SaleMoveTargetSearch, {
    props: { saleId: 'sale-1', targetTenantId: 'norte', targetName: 'Sucursal Norte', lineName: 'Collar Prueba MV · M', variantLine: true },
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

beforeEach(() => {
  vi.useFakeTimers()
  search.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('SaleMoveTargetSearch', () => {
  it('searches the destination after typing, lists name, variant, SKU, code and stock; a click picks it', async () => {
    search.mockResolvedValueOnce({ items: [ROW, LINKED], nextCursor: null })
    const wrapper = mountSearch()
    expect(document.body.textContent).toContain('Buscar uno de Norte')
    await type('collar')
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('sale-1', 'norte', 'collar', null)
    const options = document.querySelectorAll('[role="option"]')
    expect(options).toHaveLength(2)
    expect(options[0]!.textContent).toContain('Collar Kong · M')
    expect(options[0]!.textContent).toContain('SKU KNG-M · Código 750 · Stock −1')
    expect(options[1]!.textContent).toContain('Ya está vinculado con otras sucursales')
    expect(document.body.textContent).toContain('2 variantes para «collar». Elige una de la lista.')
    ;(options[0] as HTMLElement).click()
    expect(wrapper.emitted('pick')?.[0]?.[0]).toEqual({ productId: 'p1', variantId: 'v1', name: 'Collar Kong · M' })
  })

  it('shows only the answer to the text on screen (a stale answer is never listed)', async () => {
    let first!: (value: unknown) => void
    search.mockReturnValueOnce(new Promise((resolve) => (first = resolve)) as never)
    search.mockResolvedValueOnce({ items: [LINKED], nextCursor: null })
    mountSearch()
    await type('coll')
    await type('rogz')
    first({ items: [ROW], nextCursor: null })
    await flushPromises()
    const options = [...document.querySelectorAll('[role="option"]')].map((el) => el.textContent)
    expect(options).toHaveLength(1)
    expect(options[0]).toContain('Collar Rogz')
  })

  it('no results and errors are said in words', async () => {
    search.mockResolvedValueOnce({ items: [], nextCursor: null })
    mountSearch()
    await type('zzz')
    expect(document.body.textContent).toContain('Ningún producto de Norte coincide con «zzz».')
    search.mockRejectedValueOnce(new SaleMoveRequestError(403, 'NO_PERMISSION'))
    await type('zz')
    expect(document.body.textContent).toContain('No puedes ver los productos de Sucursal Norte.')
  })

  it('«Cargar más» asks the next page with the same text', async () => {
    search.mockResolvedValueOnce({ items: [ROW], nextCursor: 'c2' })
    search.mockResolvedValueOnce({ items: [LINKED], nextCursor: null })
    mountSearch()
    await type('collar')
    const more = document.querySelector<HTMLButtonElement>('[data-testid="sale-move-target-more"]')!
    more.click()
    await flushPromises()
    expect(search).toHaveBeenLastCalledWith('sale-1', 'norte', 'collar', 'c2')
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(2)
  })
})
