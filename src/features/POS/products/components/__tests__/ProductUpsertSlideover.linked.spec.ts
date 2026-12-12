/**
 * linked-products T2 (S3): «También crear en» lives only in the alta of the compact slideover.
 * Without a selected branch the payload carries no `alsoCreateIn` (never `null`: a 400).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductUpsertSlideover from '../ProductUpsertSlideover.vue'
import type { ProductDetail } from '../../interfaces/product.types'
import type { LinkableBranch } from '../../interfaces/product-links.types'

vi.mock('vue-router', () => ({
  useRoute: vi.fn(() => ({ params: {} })),
  useRouter: () => ({ push: vi.fn() }),
}))

const norte: LinkableBranch = { tenantId: 't-norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true }

const product = {
  id: 'prod-1',
  name: 'Croquetas',
  type: 'PRODUCT',
  sku: 'CRO-1',
  barcode: null,
  categoryId: null,
  categoryName: 'Sin categoría',
  brandId: null,
  brandName: 'Sin marca',
  priceCents: 19900,
  quantity: 0,
  minQuantity: 3,
  useStock: true,
  hasVariants: false,
  useLotsAndExpirations: false,
  sellInPos: true,
  includeInOnlineCatalog: true,
  requiresPrescription: false,
  chargeProductTaxes: true,
  variantStockTotal: null,
  variantCount: null,
  status: 'active',
  linkedBranchCount: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  description: null,
  location: null,
  satKey: null,
  unit: 'PIEZA',
  ivaRate: 'IVA_16',
  iepsRate: 'NO_APLICA',
  purchaseCostMode: 'NET',
  purchaseNetCostCents: 0,
  purchaseGrossCostCents: 0,
  serviceDetail: null,
} satisfies ProductDetail

const onCreate = vi.fn()
const onEdit = vi.fn()

function mountSlide(mode: 'create' | 'edit', props: Record<string, unknown> = {}) {
  return mountWithUApp(ProductUpsertSlideover, {
    props: {
      mode,
      onCreate,
      onEdit,
      product: mode === 'edit' ? product : null,
      open: true,
      currentBranchName: 'Sucursal Centro',
      ...props,
    },
    attachTo: document.body,
    global: { stubs: { SatKeySelect: { name: 'SatKeySelect', template: '<div />' } } },
  })
}

const findButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label)
const chip = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((el) => el.textContent?.includes(name))!

async function fillName(text: string) {
  const input = document.querySelector<HTMLInputElement>('input[placeholder="Ej: Jabón artesanal"]')!
  input.value = text
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

async function submit(id = 'create-product-form') {
  ;(document.getElementById(id) as HTMLFormElement).requestSubmit()
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}

afterEach(() => {
  onCreate.mockClear()
  onEdit.mockClear()
  document.body.innerHTML = ''
})

const ORIGINAL_CREATE_DESCRIPTION = 'Completa los datos básicos del producto para POS.'

describe('ProductUpsertSlideover — create description (fix unit, risk item 3)', () => {
  it('a single-branch user (no branches): exactly the origin/main description', async () => {
    mountSlide('create', { linkedBranches: null })
    await flushPromises()
    expect(document.body.textContent).toContain(ORIGINAL_CREATE_DESCRIPTION)
    expect(document.body.textContent).not.toContain('Se crea en')
  })

  it('no other branch offered: exactly the origin/main description', async () => {
    mountSlide('create', { linkedBranches: [] })
    await flushPromises()
    expect(document.body.textContent).toContain(ORIGINAL_CREATE_DESCRIPTION)
    expect(document.body.textContent).not.toContain('Se crea en')
  })

  it('with «También crear en» visible: the original text plus the branch line', async () => {
    mountSlide('create', { linkedBranches: [norte] })
    await flushPromises()
    expect(document.body.textContent).toContain(ORIGINAL_CREATE_DESCRIPTION)
    expect(document.body.textContent).toContain('Se crea en Sucursal Centro.')
  })
})

describe('ProductUpsertSlideover — footer markup (re-verify finding 1, risk item 3)', () => {
  // origin/main: the footer's only child is `div.flex.justify-end.gap-3` holding the submit button,
  // which the shared phone rule `[data-slot=footer] > div:only-child` turns into a full-width bar.
  const footerOnlyChild = () => {
    const footer = document.querySelector('[data-slot="footer"]')!
    expect(footer.children).toHaveLength(1)
    return footer.children[0] as HTMLElement
  }

  it.each([
    ['create without other branches', 'create', { linkedBranches: null }],
    ['create with branches but none selected', 'create', { linkedBranches: [norte] }],
    ['edit', 'edit', {}],
  ] as const)('%s: the footer keeps the origin/main wrapper', async (_label, mode, props) => {
    mountSlide(mode, props)
    await flushPromises()
    const child = footerOnlyChild()
    expect(child.className).toBe('flex justify-end gap-3')
    expect([...child.children].every((el) => el.tagName === 'BUTTON')).toBe(true)
  })
})

describe('ProductUpsertSlideover — «También crear en»', () => {
  it('with a summary in the footer, the submit is a full-width 44px bar on phones (390px live audit)', async () => {
    mountSlide('create', { linkedBranches: [norte] })
    await flushPromises()
    chip('Sucursal Norte').click()
    await flushPromises()
    const submitButton = findButton('Crear en 2 sucursales')!
    expect(submitButton.className).toContain('max-sm:w-full')
    expect(submitButton.className).toContain('justify-center')
  })

  it('hides the section with no other branch and keeps «Crear producto»', async () => {
    mountSlide('create', { linkedBranches: [] })
    await flushPromises()
    expect(document.body.textContent).not.toContain('También crear en')
    expect(findButton('Crear producto')).toBeDefined()
  })

  it('without a selected branch the payload has no alsoCreateIn key', async () => {
    mountSlide('create', { linkedBranches: [norte] })
    await flushPromises()
    await fillName('Croqueta nueva')
    await submit()
    await vi.waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    const payload = onCreate.mock.calls[0]![0] as Record<string, unknown>
    expect('alsoCreateIn' in payload).toBe(false)
  })

  it('with a branch: «Crear en 2 sucursales», a summary, and alsoCreateIn in the payload', async () => {
    mountSlide('create', { linkedBranches: [norte] })
    await flushPromises()
    await fillName('Croqueta nueva')
    chip('Sucursal Norte').click()
    await flushPromises()
    expect(findButton('Crear en 2 sucursales')).toBeDefined()
    expect(document.body.textContent).toContain('Se creará en 2 sucursales')
    const stock = document.querySelector<HTMLInputElement>('input[aria-label="Stock inicial en Sucursal Norte"]')!
    stock.value = '7'
    stock.dispatchEvent(new Event('input'))
    await flushPromises()
    await submit()
    await vi.waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    const payload = onCreate.mock.calls[0]![0] as Record<string, unknown>
    expect(payload.alsoCreateIn).toEqual([{ tenantId: 't-norte', mode: 'SAME', initialStock: 7 }])
  })

  it('does not submit while a branch stock is invalid', async () => {
    mountSlide('create', { linkedBranches: [norte] })
    await flushPromises()
    await fillName('Croqueta nueva')
    chip('Sucursal Norte').click()
    await flushPromises()
    const stock = document.querySelector<HTMLInputElement>('input[aria-label="Stock inicial en Sucursal Norte"]')!
    stock.value = '1.5'
    stock.dispatchEvent(new Event('input'))
    await flushPromises()
    await submit()
    expect(onCreate).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Escribe un número entero, 0 o más.')
  })

  it('edit mode is unaffected: no section, «Guardar cambios», no alsoCreateIn', async () => {
    mountSlide('edit', { linkedBranches: [norte] })
    await flushPromises()
    expect(document.body.textContent).not.toContain('También crear en')
    expect(findButton('Guardar cambios')).toBeDefined()
    await submit('edit-product-form')
    await vi.waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1))
    const payload = onEdit.mock.calls[0]![0] as Record<string, unknown>
    expect(payload.name).toBe('Croquetas')
    expect('alsoCreateIn' in payload).toBe(false)
    expect('quantity' in payload).toBe(false)
    // linked-products T4: an untouched form changes no §5.1 key.
    expect(onEdit.mock.calls[0]![1]).toMatchObject({ changes: [] })
  })

  it('edit mode tells which §5.1 keys changed (price and name), never stock', async () => {
    mountSlide('edit')
    await flushPromises()
    const type = (from: string, to: string) => {
      const input = [...document.querySelectorAll<HTMLInputElement>('input')].find((el) => el.value === from)!
      input.value = to
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    type('Croquetas', 'Croquetas premium')
    type('199.00', '210.00')
    await flushPromises()
    await submit('edit-product-form')
    await vi.waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1))
    const linked = onEdit.mock.calls[0]![1] as { changes: string[]; after: Record<string, unknown> }
    expect([...linked.changes].sort()).toEqual(['name', 'priceCents'])
    expect(linked.after).toMatchObject({ name: 'Croquetas premium', priceCents: 21000 })
  })

  it('after creating, shows the per-branch results instead of the form', async () => {
    mountSlide('create', {
      linkedBranches: [norte],
      linkedResult: {
        productId: 'p1',
        productName: 'Croqueta nueva',
        outcome: { groupId: 'g', results: [{ tenantId: 't-norte', status: 'CREATED', productId: 'p2', warnings: [] }] },
        targets: [{ tenantId: 't-norte', mode: 'SAME' }],
        codes: { sku: null, barcode: null },
      },
    })
    await flushPromises()
    expect(document.body.textContent).toContain('Producto creado')
    expect(document.body.textContent).toContain('Sucursal Norte')
    expect(findButton('Ver producto')).toBeDefined()
    expect(document.querySelector('form#create-product-form')).toBeNull()
  })
})
