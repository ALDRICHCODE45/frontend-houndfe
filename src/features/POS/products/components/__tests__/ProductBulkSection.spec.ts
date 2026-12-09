/**
 * bulk-selling T1 (S2, S3, handoff 73 §3, §11): «Vender a granel» is offered only for KILOGRAMO /
 * LITRO non-service products, previews what happens, confirms and POSTs /products/:id/bulk; a
 * BULK_CONVERSION_BLOCKED answer lists one text per blocker kind.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { http } from '@/core/shared/api/http'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductBulkSection from '../ProductBulkSection.vue'
import { onBulkConverted } from '../../utils/bulkConversionEvents'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const kgProduct = {
  id: 'p1',
  name: 'Croqueta Adulto',
  type: 'PRODUCT',
  unit: 'KILOGRAMO',
  useStock: true,
  quantity: 12,
  minQuantity: 2,
  priceCents: 8000,
}

const bulkProduct = {
  ...kgProduct,
  quantity: 12000,
  soldInBulk: true,
  quantityScale: 1000,
  displayUnit: 'kg',
  quantityDisplay: '12.000',
  presentations: [],
}

const stockSnapshot = {
  product: { id: 'p1', name: 'x', useStock: true, quantity: 12, untracked: { quantity: 12, version: 4 }, sellable: 12 },
  lots: [],
  variants: [],
}

function mountSection(props: Record<string, unknown>) {
  return mountWithUApp(ProductBulkSection, { attachTo: document.body, props: { canUpdate: true, ...props } })
}

const body = () => document.body

async function openDialog(wrapper: ReturnType<typeof mountSection>) {
  await wrapper.find('[data-testid="bulk-convert-open"]').trigger('click')
  await flushPromises()
}

function confirmButton(): HTMLButtonElement {
  return body().querySelector('[data-testid="bulk-convert-confirm"]') as HTMLButtonElement
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  vi.mocked(http.get).mockResolvedValue({ data: stockSnapshot })
})

describe('ProductBulkSection — gating', () => {
  it.each([
    ['GRAMO', 'PRODUCT'],
    ['UNIDAD', 'PRODUCT'],
    ['KILOGRAMO', 'SERVICE'],
  ])('a %s %s never offers «Vender a granel»', (unit, type) => {
    const wrapper = mountSection({ product: { ...kgProduct, unit, type } })
    expect(wrapper.find('[data-testid="bulk-convert-open"]').exists()).toBe(false)
  })

  it('a kg product offers it; without update:Product the button is not shown', () => {
    expect(mountSection({ product: kgProduct }).find('[data-testid="bulk-convert-open"]').text()).toBe('Vender a granel')
    expect(mountSection({ product: kgProduct, canUpdate: false }).find('[data-testid="bulk-convert-open"]').exists()).toBe(
      false,
    )
  })

  it('a bulk product reads its price per kg and offers «Regresar a unidades»', () => {
    const wrapper = mountSection({ product: bulkProduct })
    expect(wrapper.text()).toContain('$80.00 / kg')
    expect(wrapper.text()).toContain('12.000 kg')
    expect(wrapper.find('[data-testid="bulk-convert-open"]').text()).toBe('Regresar a unidades')
  })
})

describe('ProductBulkSection — preview and confirm', () => {
  it('previews «12 kg pasan a 12.000 kg; el precio queda por kg» and POSTs soldInBulk with the stock version', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { ...bulkProduct, createdAt: 'x', updatedAt: 'x' } })
    const wrapper = mountSection({ product: kgProduct })
    await openDialog(wrapper)

    expect(body().textContent).toContain('12 kg pasan a 12.000 kg; el precio queda por kg.')
    expect(http.post).not.toHaveBeenCalled()

    confirmButton().click()
    await flushPromises()

    expect(http.get).toHaveBeenCalledWith('/inventory/products/p1/stock', expect.anything())
    expect(http.post).toHaveBeenCalledWith('/products/p1/bulk', { soldInBulk: true, expectedVersion: 4 })
    const converted = wrapper.emitted('converted')?.[0]?.[0] as { soldInBulk: boolean }
    expect(converted.soldInBulk).toBe(true)
  })

  it('without the stock snapshot (no inventory permission) it converts without expectedVersion', async () => {
    vi.mocked(http.get).mockRejectedValue({ response: { status: 403 } })
    vi.mocked(http.post).mockResolvedValue({ data: { ...bulkProduct, createdAt: 'x', updatedAt: 'x' } })
    const wrapper = mountSection({ product: kgProduct })
    await openDialog(wrapper)
    confirmButton().click()
    await flushPromises()
    expect(http.post).toHaveBeenCalledWith('/products/p1/bulk', { soldInBulk: true })
  })

  it('going back to units with whole kg POSTs soldInBulk false', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { ...kgProduct, soldInBulk: false, createdAt: 'x', updatedAt: 'x' } })
    const wrapper = mountSection({ product: bulkProduct })
    await openDialog(wrapper)
    expect(body().textContent).toContain('12.000 kg pasan a 12 unidades; el precio queda por unidad.')
    confirmButton().click()
    await flushPromises()
    expect(http.post).toHaveBeenCalledWith('/products/p1/bulk', { soldInBulk: false, expectedVersion: 4 })
  })

  it('going back with a fraction explains the whole-number rule and keeps confirm disabled', async () => {
    const wrapper = mountSection({ product: { ...bulkProduct, quantity: 12400, quantityDisplay: '12.400' } })
    await openDialog(wrapper)
    expect(body().querySelector('[data-testid="bulk-convert-issues"]')?.textContent).toContain('12.400 kg no es un número entero de kg')
    expect(confirmButton().disabled).toBe(true)
  })

  it('BULK_CONVERSION_BLOCKED lists one text per blocker kind and nothing changes', async () => {
    vi.mocked(http.post).mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          code: 'BULK_CONVERSION_BLOCKED',
          blockers: [
            { kind: 'DRAFT_SALES', count: 1 },
            { kind: 'OPEN_QUOTATIONS', count: 2 },
          ],
        },
      },
    })
    const wrapper = mountSection({ product: kgProduct })
    await openDialog(wrapper)
    confirmButton().click()
    await flushPromises()

    const items = [...body().querySelectorAll('[data-testid="bulk-blocker"]')].map((li) => li.textContent?.trim())
    expect(items).toHaveLength(2)
    expect(items[0]).toContain('1 venta en borrador con este producto')
    expect(items[0]).toContain('Cóbrala o elimínala.')
    expect(items[1]).toContain('2 cotizaciones abiertas con este producto')
    expect(wrapper.emitted('converted')).toBeUndefined()
  })

  it('BULK_CONVERSION_NOT_WHOLE lists the quantities to adjust from their display text', async () => {
    vi.mocked(http.post).mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          code: 'BULK_CONVERSION_NOT_WHOLE',
          details: [{ kind: 'LOT', id: 'l1', quantity: 6600, quantityDisplay: '6.600' }],
        },
      },
    })
    const wrapper = mountSection({ product: bulkProduct })
    await openDialog(wrapper)
    confirmButton().click()
    await flushPromises()
    expect(body().querySelector('[data-testid="bulk-not-whole"]')?.textContent).toContain('Un lote: 6.600 kg')
  })
})

// bulk-selling verify item 1: a conversion drops the POS «is it bulk?» answers for the product.
describe('ProductBulkSection — announces the conversion', () => {
  it('notifies the conversion once it succeeds, never on a refusal', async () => {
    const heard: string[] = []
    const stop = onBulkConverted((id) => heard.push(id))
    vi.mocked(http.post).mockRejectedValueOnce({ response: { status: 409, data: { code: 'BULK_CONVERSION_BLOCKED', blockers: [] } } })
    const wrapper = mountSection({ product: kgProduct })
    await openDialog(wrapper)
    confirmButton().click()
    await flushPromises()
    expect(heard).toEqual([])
    vi.mocked(http.post).mockResolvedValueOnce({ data: { ...bulkProduct, createdAt: 'x', updatedAt: 'x' } })
    confirmButton().click()
    await flushPromises()
    expect(heard).toEqual(['p1'])
    stop()
  })
})

// Live bulk audit M3 / M12 / M1.
describe('ProductBulkSection — audit', () => {
  it('M12: the reasons for a disabled primary sit in one issue checklist', async () => {
    const wrapper = mountSection({ product: { ...bulkProduct, quantity: 12400, quantityDisplay: '12.400' } })
    await openDialog(wrapper)
    const issues = body().querySelector('[data-testid="bulk-convert-issues"]')
    expect(issues?.getAttribute('role')).toBe('status')
    expect(confirmButton().disabled).toBe(true)
  })

  it('M3: the dialog focuses its confirm button on open, never the ✕', async () => {
    const wrapper = mountSection({ product: kgProduct })
    await openDialog(wrapper)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(document.activeElement?.getAttribute('data-testid')).toBe('bulk-convert-confirm')
  })
})
