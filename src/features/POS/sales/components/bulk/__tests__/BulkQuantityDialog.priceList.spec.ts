import { SALE_PRICE_LIST_FALLBACK } from '../../../utils/salePriceList'
/**
 * bulk-selling T5 (S7, handoff 73 §4.2, §9.3): the POS catalog only knows PUBLICO prices. A pack
 * without a fixed price is charged at the sale's list (the line's `unitPriceCents`), so with a
 * non-public list the dialog never shows a PUBLICO figure as if it were the price: it hides the
 * computed figures and says the cart shows the price of that list. A fixed pack costs the same on
 * every list, so it keeps its price. Without a list (PUBLICO) nothing changes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import BulkQuantityDialog from '../BulkQuantityDialog.vue'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const presentation = (id: string, name: string, fixedPriceCents: number | null) => ({
  id,
  productId: 'p1',
  variantId: null,
  name,
  baseQuantity: 400,
  baseQuantityDisplay: '0.400',
  displayUnit: 'kg',
  fixedPriceCents,
  priceCents: fixedPriceCents ?? 4000,
  priceSource: fixedPriceCents == null ? 'COMPUTED' : 'FIXED',
  sku: null,
  barcode: null,
  position: 0,
  archivedAt: null,
  createdAt: 'x',
  updatedAt: 'x',
})

const target = {
  productId: 'p1',
  variantId: null,
  productName: 'Croqueta Adulto',
  variantName: null,
  displayUnit: 'kg',
  priceCents: 10000,
  presentations: [presentation('pr1', 'Bolsa 400 g', null), presentation('pr2', 'Costal 1 kg', 9000)],
}

function mountDialog(props: Record<string, unknown> = {}) {
  return mountWithUApp(BulkQuantityDialog, {
    attachTo: document.body,
    props: { open: true, target, mode: 'add', onSubmit: vi.fn().mockResolvedValue(undefined), ...props },
  })
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const segment = (label: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('[role="radio"].hf-segmented__segment')].find(
    (button) => button.textContent?.trim() === label,
  )
const packCard = (name: string) =>
  [...document.body.querySelectorAll<HTMLElement>('[role="radio"]')].find((b) => b.textContent?.includes(name))

async function type(selector: string, value: string) {
  const input = q<HTMLInputElement>(selector)!
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('BulkQuantityDialog — price list of the sale', () => {
  it('PUBLICO (no list): packs show their price, as before, and no note', async () => {
    mountDialog()
    await flushPromises()
    segment('Paquete')!.click()
    await flushPromises()
    expect(packCard('Bolsa 400 g')!.textContent).toContain('0.400 kg · $40.00')
    expect(q('[data-testid="bulk-qty-list-note"]')).toBeNull()
  })

  it('a non-public list hides the computed pack price and names the list', async () => {
    mountDialog({ priceListName: 'MAYOREO' })
    await flushPromises()
    segment('Paquete')!.click()
    await flushPromises()
    const bolsa = packCard('Bolsa 400 g')!.textContent ?? ''
    expect(bolsa).toContain('0.400 kg · Precio de MAYOREO')
    expect(bolsa).not.toContain('$40.00')
    expect(q('[data-testid="bulk-qty-list-note"]')!.textContent).toBe(
      'Con la lista MAYOREO, el precio final aparece al agregarlo.',
    )
  })

  // Re-verify N2: a list not loaded yet has no name; never «la lista la lista de la venta».
  it('a list without a loaded name reads «la lista de la venta» once', async () => {
    mountDialog({ priceListName: SALE_PRICE_LIST_FALLBACK })
    await flushPromises()
    expect(document.body.textContent).not.toContain('la lista la lista')
    expect(q('[data-testid="bulk-qty-list-note"]')!.textContent).toBe(
      'Con la lista de la venta, el precio final aparece al agregarlo.',
    )
  })

  it('a fixed pack keeps its price on every list', async () => {
    mountDialog({ priceListName: 'MAYOREO' })
    await flushPromises()
    segment('Paquete')!.click()
    await flushPromises()
    expect(packCard('Costal 1 kg')!.textContent).toContain('$90.00')
  })

  it('a non-public list shows no PUBLICO figure at all: neither the price per kg nor a preview', async () => {
    mountDialog({ priceListName: 'MAYOREO' })
    await flushPromises()
    expect(q('[data-testid="bulk-qty-price"]')!.textContent).toBe('Precio por kg de la lista MAYOREO')
    expect(document.body.textContent).not.toContain('$100.00')
    await type('[data-testid="bulk-qty-kg"]', '0.400')
    expect(q('[data-testid="bulk-qty-preview"]')).toBeNull()
  })

  it('a non-public list still previews a fixed pack (its price does not change)', async () => {
    mountDialog({ priceListName: 'MAYOREO' })
    await flushPromises()
    segment('Paquete')!.click()
    await flushPromises()
    packCard('Costal 1 kg')!.click()
    await flushPromises()
    expect(q('[data-testid="bulk-qty-preview"]')?.textContent).toBe('1 × $90.00 = $90.00')
    packCard('Bolsa 400 g')!.click()
    await flushPromises()
    expect(q('[data-testid="bulk-qty-preview"]')).toBeNull()
  })
})
