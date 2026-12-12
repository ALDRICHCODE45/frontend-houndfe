/** linked-products T2 (S3, artboard 01-a / 07): the «También crear en» section of the alta. */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductAlsoCreateIn from '../ProductAlsoCreateIn.vue'
import type { LinkableBranch } from '../../interfaces/product-links.types'
import { emptyLinkedDraft, type LinkedBranchDraft } from '../../utils/linkedCreate'

const norte: LinkableBranch = { tenantId: 't-norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true }
const sur: LinkableBranch = { tenantId: 't-sur', name: 'Sucursal Sur', canRead: true, canCreate: false, canEdit: false }

const source = {
  useStock: true,
  hasVariants: false,
  variantCount: 0,
  useLots: false,
  bulk: false,
  sellInPos: true,
  includeInOnlineCatalog: true,
}
const inherited = { priceCents: 68900, minQuantity: 5, name: 'Croqueta', sku: 'HIL-GA-18', barcode: '', location: '' }

function mountSection(props: Record<string, unknown> = {}) {
  const drafts = ref<LinkedBranchDraft[]>((props.drafts as LinkedBranchDraft[]) ?? [])
  const Host = defineComponent({
    setup: () => () =>
      h(ProductAlsoCreateIn, {
        branches: [norte, sur],
        loading: false,
        currentBranchName: 'Sucursal Centro',
        source,
        inherited,
        variantLabels: [],
        errors: {},
        ...props,
        drafts: drafts.value,
        'onUpdate:drafts': (next: LinkedBranchDraft[]) => {
          drafts.value = next
        },
      }),
  })
  const wrapper = mountWithUApp(Host, { attachTo: document.body })
  return { wrapper, drafts: () => drafts.value }
}

const chip = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((el) => el.textContent?.includes(name))!

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductAlsoCreateIn', () => {
  it('renders nothing when there is no other branch', async () => {
    mountSection({ branches: [] })
    await flushPromises()
    expect(document.body.textContent).not.toContain('También crear en')
  })

  // Fix unit (risk item 3): no loading row that later disappears, no space reserved.
  it('renders nothing (no element at all) until the branches are loaded', async () => {
    mountSection({ branches: null, loading: true })
    await flushPromises()
    expect(document.querySelector('[data-testid="also-create-in"]')).toBeNull()
    expect(document.body.textContent).not.toContain('También crear en')
    expect(document.body.textContent).not.toContain('Buscando tus sucursales')
  })

  // Creation must never look broken: a failed load shows nothing in the form.
  it('renders nothing when the branches could not be loaded', async () => {
    mountSection({ branches: null, loadError: true })
    await flushPromises()
    expect(document.querySelector('[data-testid="also-create-in"]')).toBeNull()
    expect(document.body.textContent).not.toContain('Reintentar')
    expect(document.body.textContent).not.toContain('No se pudieron cargar')
  })

  it('shows a branch without create permission disabled with the reason, never hidden', async () => {
    mountSection()
    await flushPromises()
    const blocked = chip('Sucursal Sur')
    expect(blocked.disabled || blocked.getAttribute('aria-disabled') === 'true').toBe(true)
    const reasonId = blocked.getAttribute('aria-describedby')!
    expect(document.getElementById(reasonId)?.textContent).toContain('Te falta el permiso «Crear productos» en Sucursal Sur')
    expect(chip('Sucursal Norte').disabled).toBe(false)
  })

  it('toggling a branch adds its row with «Igual que aquí» chosen and an empty stock (= 0)', async () => {
    const { drafts } = mountSection()
    await flushPromises()
    chip('Sucursal Norte').click()
    await flushPromises()
    expect(drafts()).toEqual([emptyLinkedDraft('t-norte', source)])
    expect(chip('Sucursal Norte').getAttribute('aria-pressed')).toBe('true')
    const same = [...document.querySelectorAll('[role="radio"]')].find((el) => el.textContent?.includes('Igual que aquí'))!
    expect(same.getAttribute('aria-checked')).toBe('true')
    const stock = document.querySelector<HTMLInputElement>('input[aria-label="Stock inicial en Sucursal Norte"]')!
    expect(stock.placeholder).toBe('0')
    expect(document.body.textContent).toContain('Vacío = 0')
  })

  it('«Igual que aquí / Personalizar» has a visible label like the stock beside it, so both controls start on one line', async () => {
    mountSection()
    await flushPromises()
    chip('Sucursal Norte').click()
    await flushPromises()
    const label = [...document.querySelectorAll('span')].find((el) => el.textContent?.trim() === 'Datos en Norte')
    expect(label).toBeDefined()
    const row = [...document.querySelectorAll<HTMLElement>('[data-tenant="t-norte"] .grid')].find((el) => el.className.includes('@md:grid-cols'))!
    expect(row.className).toContain('@md:items-start')
  })

  it('«Personalizar» offers fields; an added field shows the value from here as its guide', async () => {
    const { drafts } = mountSection({ drafts: [{ ...emptyLinkedDraft('t-norte', source), mode: 'CUSTOM' }] })
    await flushPromises()
    expect(document.body.textContent).toContain('Todo queda igual que Sucursal Centro')
    const addPrice = [...document.querySelectorAll('button')].find((el) => el.textContent?.trim() === 'Precio de venta')!
    addPrice.click()
    await flushPromises()
    expect(drafts()[0]?.fields).toEqual(['priceCents'])
    const price = document.querySelector<HTMLInputElement>('input[aria-label="Precio de venta en Sucursal Norte"]')!
    expect(price.placeholder).toBe('689.00')
    expect(document.body.textContent).toContain('Igual que Sucursal Centro ($689.00)')
  })

  it('a product with variants asks the initial stock per variant', async () => {
    mountSection({
      source: { ...source, hasVariants: true, variantCount: 2 },
      variantLabels: ['Chico', 'Grande'],
      drafts: [emptyLinkedDraft('t-norte', source)],
    })
    await flushPromises()
    expect(document.querySelector('input[aria-label="Stock inicial de Chico en Sucursal Norte"]')).not.toBeNull()
    expect(document.querySelector('input[aria-label="Stock inicial de Grande en Sucursal Norte"]')).not.toBeNull()
    expect(document.querySelector('input[aria-label="Stock inicial en Sucursal Norte"]')).toBeNull()
  })

  it('shows a branch error next to its row', async () => {
    mountSection({ drafts: [{ ...emptyLinkedDraft('t-norte', source), stock: 'x' }], errors: { 't-norte': 'Escribe un número entero, 0 o más.' } })
    await flushPromises()
    const alert = document.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Escribe un número entero, 0 o más.')
  })
})
