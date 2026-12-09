/**
 * bulk-selling T1 (S2 «armar presentaciones», handoff 73 §4): CRUD on /products/:id/presentations.
 * The quantity is asked in kg with decimals and sent as `baseQuantityKg`; price, SKU and barcode
 * are optional; «Archivar» instead of delete; BARCODE_IN_USE names the owner.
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
  sku: 'CROQ-400',
  barcode: null,
  position: 0,
  archivedAt: null,
  createdAt: 'x',
  updatedAt: 'x',
}
const costal = {
  ...bolsa,
  id: 'pr2',
  name: 'Costal 1 kg',
  baseQuantity: 1000,
  baseQuantityDisplay: '1.000',
  fixedPriceCents: 7500,
  priceCents: 7500,
  priceSource: 'FIXED',
  sku: null,
  archivedAt: '2026-12-08T00:00:00.000Z',
}

function mountEditor(props: Record<string, unknown> = {}) {
  return mountWithUApp(ProductPresentationsEditor, {
    attachTo: document.body,
    props: { productId: 'p1', displayUnit: 'kg', canUpdate: true, variants: [], ...props },
  })
}

function q<T extends Element = HTMLElement>(selector: string): T {
  const el = document.body.querySelector<T>(selector)
  if (!el) throw new Error(`missing ${selector}`)
  return el
}

async function type(selector: string, value: string) {
  const input = q<HTMLInputElement>(selector)
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  vi.mocked(http.get).mockResolvedValue({ data: [bolsa, costal] })
})

describe('ProductPresentationsEditor — list', () => {
  it('reads every presentation (archived included) with its display quantity and price', async () => {
    const wrapper = mountEditor()
    await flushPromises()
    expect(http.get).toHaveBeenCalledWith('/products/p1/presentations', { params: { archived: 'include' } })
    const rows = wrapper.findAll('[data-testid="presentation-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Bolsa 400 g')
    expect(rows[0]!.text()).toContain('0.400 kg')
    expect(rows[0]!.text()).toContain('$32.00')
    expect(rows[0]!.text()).toContain('Calculado')
    expect(rows[1]!.text()).toContain('Precio fijo')
    expect(rows[1]!.text()).toContain('Archivada')
  })

  it('without update:Product there is no «Armar presentación» nor row actions', async () => {
    const wrapper = mountEditor({ canUpdate: false })
    await flushPromises()
    expect(wrapper.find('[data-testid="presentation-add"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="presentation-archive"]').exists()).toBe(false)
  })
})

describe('ProductPresentationsEditor — create / edit bodies', () => {
  it('creates with baseQuantityKg from kg with decimals, optional fields as null', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: bolsa })
    const wrapper = mountEditor()
    await flushPromises()
    await wrapper.find('[data-testid="presentation-add"]').trigger('click')
    await flushPromises()

    await type('[data-testid="presentation-name"]', '  Bolsa 400 g ')
    await type('[data-testid="presentation-kg"]', '0,4')
    await type('[data-testid="presentation-sku"]', 'CROQ-400')
    q<HTMLButtonElement>('[data-testid="presentation-save"]').click()
    await flushPromises()

    expect(http.post).toHaveBeenCalledWith('/products/p1/presentations', {
      name: 'Bolsa 400 g',
      baseQuantityKg: '0.4',
      fixedPriceCents: null,
      sku: 'CROQ-400',
      barcode: null,
    })
  })

  it('a product with variants sends the chosen variantId', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: bolsa })
    const wrapper = mountEditor({ variants: [{ id: 'v1', name: 'Pollo' }] })
    await flushPromises()
    await wrapper.find('[data-testid="presentation-add"]').trigger('click')
    await flushPromises()
    await type('[data-testid="presentation-name"]', 'Bolsa')
    await type('[data-testid="presentation-kg"]', '2')
    q<HTMLButtonElement>('[data-testid="presentation-save"]').click()
    await flushPromises()
    expect(http.post).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Elige la variante')
  })

  it('a quantity with more than 3 decimals is refused before any request', async () => {
    const wrapper = mountEditor()
    await flushPromises()
    await wrapper.find('[data-testid="presentation-add"]').trigger('click')
    await flushPromises()
    await type('[data-testid="presentation-name"]', 'Bolsa')
    await type('[data-testid="presentation-kg"]', '0.4005')
    q<HTMLButtonElement>('[data-testid="presentation-save"]').click()
    await flushPromises()
    expect(http.post).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('hasta 3 decimales')
  })

  it('edits with PATCH, the quantity as baseQuantityKg and the fixed price in cents', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: bolsa })
    const wrapper = mountEditor()
    await flushPromises()
    await wrapper.findAll('[data-testid="presentation-edit"]')[0]!.trigger('click')
    await flushPromises()
    expect(q<HTMLInputElement>('[data-testid="presentation-kg"]').value).toBe('0.400')
    await type('[data-testid="presentation-kg"]', '0.5')
    await type('[data-testid="presentation-price"]', '40')
    q<HTMLButtonElement>('[data-testid="presentation-save"]').click()
    await flushPromises()
    expect(http.patch).toHaveBeenCalledWith('/products/p1/presentations/pr1', {
      name: 'Bolsa 400 g',
      baseQuantityKg: '0.5',
      fixedPriceCents: 4000,
      sku: 'CROQ-400',
      barcode: null,
    })
  })

  it('BARCODE_IN_USE names the owner inside the form', async () => {
    vi.mocked(http.post).mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: { code: 'BARCODE_IN_USE', owner: { productId: 'x', variantId: null, name: 'Arena Fina', variantName: null } },
      },
    })
    const wrapper = mountEditor()
    await flushPromises()
    await wrapper.find('[data-testid="presentation-add"]').trigger('click')
    await flushPromises()
    await type('[data-testid="presentation-name"]', 'Bolsa')
    await type('[data-testid="presentation-kg"]', '1')
    await type('[data-testid="presentation-barcode"]', '7501234567893')
    q<HTMLButtonElement>('[data-testid="presentation-save"]').click()
    await flushPromises()
    expect(q('[data-testid="presentation-form-error"]').textContent).toContain('Ese código ya es de «Arena Fina».')
  })
})

describe('ProductPresentationsEditor — archive instead of delete', () => {
  it('archives with PATCH archived:true and restores with archived:false; never DELETE', async () => {
    vi.mocked(http.patch).mockResolvedValue({ data: bolsa })
    const wrapper = mountEditor()
    await flushPromises()
    await wrapper.find('[data-testid="presentation-archive"]').trigger('click')
    await flushPromises()
    expect(http.patch).toHaveBeenCalledWith('/products/p1/presentations/pr1', { archived: true })
    await wrapper.find('[data-testid="presentation-restore"]').trigger('click')
    await flushPromises()
    expect(http.patch).toHaveBeenLastCalledWith('/products/p1/presentations/pr2', { archived: false })
    expect(http.delete).not.toHaveBeenCalled()
    expect(wrapper.emitted('changed')).toBeTruthy()
  })
})
