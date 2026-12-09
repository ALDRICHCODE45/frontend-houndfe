/**
 * D33 (handoff 58): every price list has a «Nombre para clientes» (e.g. «Precio regular») that the
 * online store shows instead of the internal name. It is set when creating a list and edited from the
 * row menu, PUBLICO included (only its internal `name` stays locked).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import PriceListSection from '../PriceListSection.vue'
import RowActionsMenu from '@/core/shared/components/RowActionsMenu.vue'
import type { GlobalPriceList, PriceList } from '../../interfaces/product.types'

const mockToast = { add: vi.fn() }
vi.stubGlobal('useToast', () => mockToast)

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(() => ({ currentTenantId: 'tenant-1' })),
}))

const row = (id: string, name: string, globalPriceListId: string): PriceList => ({
  id, productId: 'p1', name, globalPriceListId, priceCents: 10000, tierPrices: [],
  createdAt: '2026-04-23T00:00:00.000Z', updatedAt: '2026-04-23T00:00:00.000Z',
})
const lists: PriceList[] = [row('pl-publico', 'PUBLICO', 'gl-publico'), row('pl-mayoreo', 'Mayoreo', 'gl-mayoreo')]
const globals: GlobalPriceList[] = [
  { id: 'gl-publico', name: 'PUBLICO', isDefault: true, customerFacingName: 'Precio regular', createdAt: '', updatedAt: '' },
  { id: 'gl-mayoreo', name: 'Mayoreo', isDefault: false, customerFacingName: null, createdAt: '', updatedAt: '' },
]

const apiMocks = vi.hoisted(() => ({
  getPriceLists: vi.fn(),
  getGlobalPriceLists: vi.fn(),
  createGlobalPriceList: vi.fn(),
  updateGlobalPriceList: vi.fn(),
}))
vi.mock('../../api/product.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product.api')>()
  return { ...actual, productApi: { ...actual.productApi, ...apiMocks } }
})

let queryClient: QueryClient
let root: VueWrapper | undefined

async function mountSection(props: Record<string, unknown> = {}) {
  root = mount(
    defineComponent({
      render: () =>
        h(UApp, null, {
          default: () =>
            h(PriceListSection as Component, { productId: 'p1', canUpdate: true, canDelete: true, canNameLists: true, ...props }),
        }),
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] }, attachTo: document.body },
  )
  await flushPromises()
}

const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
function menuOf(name: string) {
  return root!.findAllComponents(RowActionsMenu).find((menu) => menu.props('rowLabel') === `la lista ${name}`)!
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  apiMocks.getPriceLists.mockReset().mockResolvedValue(lists)
  apiMocks.getGlobalPriceLists.mockReset().mockResolvedValue(globals)
  apiMocks.createGlobalPriceList.mockReset().mockResolvedValue(globals[1])
  apiMocks.updateGlobalPriceList.mockReset().mockResolvedValue(globals[0])
  mockToast.add.mockClear()
})

afterEach(() => {
  root?.unmount()
  root = undefined
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('PriceListSection — «Nombre para clientes» (D33)', () => {
  it('shows under each list the name customers see in the store', async () => {
    await mountSection()
    const publico = [...document.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes('PUBLICO'))!
    expect(publico.textContent).toContain('En la tienda: Precio regular')
  })

  it('offers it in the row menu of every list, PUBLICO included', async () => {
    await mountSection()
    for (const name of ['PUBLICO', 'Mayoreo']) {
      const actions = menuOf(name).props('actions') as Array<{ key: string; label: string }>
      expect(actions.find((action) => action.key === 'customer-name')?.label).toBe('Nombre para clientes')
    }
  })

  it('hides it without permission to edit price lists', async () => {
    await mountSection({ canNameLists: false })
    const actions = menuOf('PUBLICO').props('actions') as Array<{ key: string }>
    expect(actions.some((action) => action.key === 'customer-name')).toBe(false)
  })

  it('edits PUBLICO with the help text and sends only customerFacingName', async () => {
    await mountSection()
    menuOf('PUBLICO').vm.$emit('select', 'customer-name')
    await flushPromises()

    const input = byTestId('price-list-customer-name') as HTMLInputElement
    expect(input.value).toBe('Precio regular')
    expect(document.body.textContent).toContain('Es el nombre que ven los clientes en la tienda en línea.')
    await new DOMWrapper(input).setValue('  Precio de mostrador ')
    byTestId('price-list-customer-name-save')!.click()
    await flushPromises()

    expect(apiMocks.updateGlobalPriceList).toHaveBeenCalledWith('gl-publico', { customerFacingName: 'Precio de mostrador' })
  })

  it('clears it with an empty value', async () => {
    await mountSection()
    menuOf('PUBLICO').vm.$emit('select', 'customer-name')
    await flushPromises()
    await new DOMWrapper(byTestId('price-list-customer-name') as HTMLInputElement).setValue('   ')
    byTestId('price-list-customer-name-save')!.click()
    await flushPromises()

    expect(apiMocks.updateGlobalPriceList).toHaveBeenCalledWith('gl-publico', { customerFacingName: null })
  })

  it('refuses more than 60 characters', async () => {
    await mountSection()
    menuOf('Mayoreo').vm.$emit('select', 'customer-name')
    await flushPromises()
    await new DOMWrapper(byTestId('price-list-customer-name') as HTMLInputElement).setValue('x'.repeat(61))
    byTestId('price-list-customer-name-save')!.click()
    await flushPromises()

    expect(apiMocks.updateGlobalPriceList).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Máximo 60 caracteres')
  })

  it('asks for it when creating a list and sends it with the name', async () => {
    await mountSection()
    const add = [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Agregar lista de precios'))!
    add.click()
    await flushPromises()

    expect(document.body.textContent).toContain('Es el nombre que ven los clientes en la tienda en línea.')
    await new DOMWrapper(document.querySelector<HTMLInputElement>('input[placeholder="Ej: Mayoreo"]')!).setValue('Distribuidor')
    await new DOMWrapper(byTestId('price-list-create-customer-name') as HTMLInputElement).setValue('Precio distribuidor')
    document.querySelector<HTMLFormElement>('#price-list-form')!.requestSubmit()
    await flushPromises()

    expect(apiMocks.createGlobalPriceList).toHaveBeenCalledWith({ name: 'Distribuidor', customerFacingName: 'Precio distribuidor' })
  })
})

// Browser recheck N5 (system «Inherited-value field»): a list without its own price sells at the
// default list's price (the sale says «Sin precio en Mayoreo: se usa PUBLICO»), so the field stays
// empty with that price as placeholder and a note, never a literal «0.00».
describe('PriceListSection — a list without its own price (recheck N5)', () => {
  it('is empty with the default price as placeholder and says where the price comes from', async () => {
    apiMocks.getPriceLists.mockResolvedValue([
      { ...lists[0]!, priceCents: 38900 },
      { ...lists[1]!, priceCents: 0 },
    ])
    await mountSection()
    const input = document.querySelector<HTMLInputElement>('input[aria-label^="Precio de venta de Mayoreo"]')!
    expect(input.value).toBe('')
    expect(input.placeholder).toBe('389.00')
    expect(byTestId('price-list-inherited-pl-mayoreo')?.textContent).toBe('Sin precio propio: usa PUBLICO ($389.00)')
    expect(byTestId('price-list-inherited-pl-publico')).toBeNull()
  })
})

