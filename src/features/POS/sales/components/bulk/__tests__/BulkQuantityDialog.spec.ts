/**
 * bulk-selling T2 (S2, handoff 73 §9.1): the cashier chooses a bulk quantity by weight (kg with up
 * to 3 decimals), by amount ($) or by presentation (plus the package count). The dialog hands the
 * choice to its owner and shows the bulk errors inline.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { http } from '@/core/shared/api/http'
import { mountWithUApp } from '@/test/mountWithUApp'
import UInputNumber from '@nuxt/ui/runtime/components/InputNumber.vue'
import BulkQuantityDialog from '../BulkQuantityDialog.vue'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const presentation = (id: string, name: string, variantId: string | null = null) => ({
  id,
  productId: 'p1',
  variantId,
  name,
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
})

const target = {
  productId: 'p1',
  variantId: null,
  productName: 'Croqueta Adulto',
  variantName: null,
  displayUnit: 'kg',
  priceCents: 8000,
}

function mountDialog(props: Record<string, unknown> = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  const wrapper = mountWithUApp(BulkQuantityDialog, {
    attachTo: document.body,
    props: { open: true, target, mode: 'add', onSubmit, ...props },
  })
  return { wrapper, onSubmit: (props.onSubmit as typeof onSubmit | undefined) ?? onSubmit }
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const segment = (label: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('[role="radio"].hf-segmented__segment')].find(
    (button) => button.textContent?.trim() === label,
  )

async function type(selector: string, value: string) {
  const input = q<HTMLInputElement>(selector)!
  input.value = value
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new Event('blur'))
  await flushPromises()
}

async function submit() {
  q<HTMLButtonElement>('[data-testid="bulk-qty-submit"]')!.click()
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  vi.mocked(http.get).mockResolvedValue({ data: [presentation('pr1', 'Bolsa 400 g'), presentation('pr2', 'Costal 1 kg')] })
})

describe('BulkQuantityDialog — Peso / Monto / Presentación', () => {
  it('shows the price per kg and the three segments', async () => {
    mountDialog()
    await flushPromises()
    expect(document.body.textContent).toContain('$80.00 / kg')
    expect(segment('Peso')).toBeTruthy()
    expect(segment('Monto')).toBeTruthy()
    expect(segment('Presentación')).toBeTruthy()
    expect(http.get).toHaveBeenCalledWith('/products/p1/presentations', { params: { archived: 'exclude' } })
  })

  it('by weight hands over the kg text («0,4» → "0.4")', async () => {
    const { onSubmit } = mountDialog()
    await flushPromises()
    await type('[data-testid="bulk-qty-kg"]', '0,4')
    await submit()
    expect(onSubmit).toHaveBeenCalledWith({ mode: 'weight', quantityKg: '0.4' })
  })

  it('by weight refuses a 4th decimal before any request', async () => {
    const { onSubmit } = mountDialog()
    await flushPromises()
    await type('[data-testid="bulk-qty-kg"]', '0.4005')
    await submit()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('hasta 3 decimales')
  })

  it('by amount hands over cents («20» → 2000)', async () => {
    const { onSubmit } = mountDialog()
    await flushPromises()
    segment('Monto')!.click()
    await flushPromises()
    await type('[data-testid="bulk-qty-amount"]', '20')
    await submit()
    expect(onSubmit).toHaveBeenCalledWith({ mode: 'amount', amountCents: 2000 })
  })

  it('by presentation hands over the presentation and the package count', async () => {
    const { wrapper, onSubmit } = mountDialog()
    await flushPromises()
    segment('Presentación')!.click()
    await flushPromises()
    const card = [...document.body.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((b) =>
      b.textContent?.includes('Costal 1 kg'),
    )!
    card.click()
    await flushPromises()
    // The quantity stepper (UInputNumber) moves to 2 packages.
    const stepper = wrapper.findAllComponents(UInputNumber as never)[0] as unknown as { vm: { $emit: (event: string, value: number) => void } }
    stepper.vm.$emit('update:modelValue', 2)
    await flushPromises()
    await submit()
    expect(onSubmit).toHaveBeenCalledWith({ mode: 'presentation', presentationId: 'pr2', packages: 2 })
  })

  it('a variant only offers its own presentations', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: [presentation('pr1', 'Bolsa Pollo', 'v1'), presentation('pr2', 'Bolsa Res', 'v2')],
    })
    mountDialog({ target: { ...target, variantId: 'v1', variantName: 'Pollo' } })
    await flushPromises()
    segment('Presentación')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('Bolsa Pollo')
    expect(document.body.textContent).not.toContain('Bolsa Res')
  })

  it('without presentations the segment is disabled', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: [] })
    mountDialog()
    await flushPromises()
    expect(segment('Presentación')!.disabled).toBe(true)
  })

  it('a refused amount shows BULK_AMOUNT_TOO_SMALL in clear Spanish and keeps the dialog open', async () => {
    const onSubmit = vi.fn().mockRejectedValue({
      response: { status: 422, data: { code: 'BULK_AMOUNT_TOO_SMALL', amountCents: 1, pricePerKgCents: 8000 } },
    })
    const { wrapper } = mountDialog({ onSubmit })
    await flushPromises()
    segment('Monto')!.click()
    await flushPromises()
    await type('[data-testid="bulk-qty-amount"]', '0.01')
    await submit()
    expect(q('[data-testid="bulk-qty-error"]')?.textContent).toContain('El monto no alcanza ni 1 g al precio de $80.00/kg')
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })
})

describe('BulkQuantityDialog — changing a weight line', () => {
  it('offers only Peso and Monto, prefilled with the line', async () => {
    const { onSubmit } = mountDialog({ mode: 'edit', initialKg: '0.400' })
    await flushPromises()
    expect(segment('Presentación')).toBeUndefined()
    expect(http.get).not.toHaveBeenCalled()
    expect(q<HTMLInputElement>('[data-testid="bulk-qty-kg"]')!.value).toBe('0.400')
    await type('[data-testid="bulk-qty-kg"]', '1.25')
    await submit()
    expect(onSubmit).toHaveBeenCalledWith({ mode: 'weight', quantityKg: '1.25' })
  })
})
