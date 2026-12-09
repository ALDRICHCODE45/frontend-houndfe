import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { appLocale } from '@/core/shared/utils/app-locale'
import GlobalSearchPalette from '../components/GlobalSearchPalette.vue'
import { takeSaleIntent } from '../context/saleIntent'
import type { GlobalSearchRecentsSource, GlobalSearchRemoteSource, RemoteSearchResponse } from '../remote/remote.types'

/**
 * ODD global-search T3b/T3c in the rendered palette: the row primary action
 * («Vender ahora» outside the sale, Ctrl ↵ hint), group header actions
 * («Ver los N», «Borrar recientes») and the «Recientes» group.
 */

const held = vi.hoisted(() => ({ tuples: [] as Array<[string, string]> }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    isSuperAdmin: false,
    userCan: (a: string, s: string) => held.tuples.some(([ha, hs]) => ha === a && hs === s),
  }),
}))

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const RESPONSE: RemoteSearchResponse = {
  groups: [
    {
      scope: 'products',
      total: 23,
      totalCapped: false,
      hasMore: true,
      items: [
        {
          id: 'p1',
          title: 'Croquetas Pro Plan',
          subtitle: 'Pro Plan · PP-1',
          meta: { productId: 'p1', variantId: null, sellInPos: true, stock: 18, addable: true, priceCents: 68900, sku: 'PP-1', barcode: null, brand: 'Pro Plan', isService: false, hasVariants: false },
        },
      ],
    },
  ],
  exact: null,
}

const open = ref(false)
let wrapper: VueWrapper | null = null
let router: Router

async function openPalette(props: Record<string, unknown>) {
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }] })
  const Host = defineComponent({
    setup: () => () =>
      h(UApp, { locale: appLocale, toaster: null }, {
        default: () =>
          h(GlobalSearchPalette, {
            open: open.value,
            'onUpdate:open': (v: boolean) => (open.value = v),
            debounceMs: 0,
            ...props,
          }),
      }),
  })
  wrapper = mount(Host, { attachTo: document.body, global: { plugins: [router] } })
  open.value = true
  await flushPromises()
  await nextTick()
}

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel)
const $$ = (sel: string) => Array.from(document.body.querySelectorAll<HTMLElement>(sel))
const input = () => $<HTMLInputElement>('input[role="combobox"]')!

async function type(text: string) {
  input().value = text
  input().dispatchEvent(new Event('input'))
  await flushPromises()
  await new Promise((r) => setTimeout(r, 5))
  await flushPromises()
}

function recents(): GlobalSearchRecentsSource {
  return {
    list: vi.fn(async () => [{ kind: 'sale' as const, refId: 's1', label: 'A-202612-000123', at: '2026-12-04T12:00:00.000Z' }]),
    add: vi.fn(async () => {}),
    clear: vi.fn(async () => {}),
  }
}

beforeEach(() => {
  held.tuples = [
    ['read', 'Sale'],
    ['update', 'Sale'],
    ['read', 'Product'],
  ]
  open.value = false
  takeSaleIntent()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('GlobalSearchPalette — live results', () => {
  it('outside the sale the product row offers «Vender ahora» (Ctrl ↵), which opens a new sale with it', async () => {
    const remote: GlobalSearchRemoteSource = { available: true, searchRemote: vi.fn(async () => RESPONSE) }
    await openPalette({ remote })
    await type('cro')
    const row = $$('[role="option"]').find((o) => o.textContent?.includes('Croquetas Pro Plan'))!
    expect(row.textContent).toContain('$689.00')
    expect(row.textContent).toContain('18 disponibles')
    expect(row.getAttribute('aria-keyshortcuts')).toBe('Control+Enter')
    const button = row.querySelector<HTMLButtonElement>('[data-slot="gs-primary"]')!
    expect(button.getAttribute('aria-label')).toBe('Vender ahora Croquetas Pro Plan')
    expect(button.tabIndex).toBe(-1)
    const footer = $('[data-slot="gs-footer"]')!.textContent!.replace(/\s+/g, ' ')
    expect(footer).toContain('ver producto')
    expect(footer).toContain('vender ahora')
    button.click()
    await flushPromises()
    await new Promise((r) => setTimeout(r, 5))
    await flushPromises()
    expect(takeSaleIntent()).toEqual({ productId: 'p1', variantId: null })
    expect(router.currentRoute.value.path).toBe('/pos/ventas/nueva')
  })

  // Live bulk audit A4 (handoff 73 §5.2): kg readings, and a pack row sells that pack.
  it('a bulk product reads kg; «Vender ahora» on a pack row hands over the pack', async () => {
    const bulk: RemoteSearchResponse = {
      groups: [
        {
          scope: 'products',
          total: 2,
          totalCapped: false,
          hasMore: false,
          items: [
            {
              id: 'g1',
              title: 'Croqueta granel',
              meta: { kind: 'PRODUCT', productId: 'g1', variantId: null, sellInPos: true, stock: 5250, stockDisplay: '5.250', addable: true, priceCents: 10000, sku: null, barcode: null, brand: null, isService: false, hasVariants: false, soldInBulk: true, quantityScale: 1000, displayUnit: 'kg', presentationId: null, presentation: null },
            },
            {
              id: 'pr-1',
              title: 'Croqueta granel — Bolsa 400 g',
              meta: {
                kind: 'PRESENTATION', productId: 'g1', variantId: null, presentationId: 'pr-1', sellInPos: true, stock: 5250, stockDisplay: '5.250', addable: true, priceCents: 4000, sku: null, barcode: null, brand: null, isService: false, hasVariants: false, soldInBulk: true, quantityScale: 1000, displayUnit: 'kg',
                presentation: { id: 'pr-1', name: 'Bolsa 400 g', baseQuantity: 400, baseQuantityDisplay: '0.400', displayUnit: 'kg', priceCents: 4000, priceSource: 'FIXED' },
              },
            },
          ],
        },
      ],
      exact: null,
    }
    const remote: GlobalSearchRemoteSource = { available: true, searchRemote: vi.fn(async () => bulk) }
    await openPalette({ remote })
    await type('croqueta')
    const rows = $$('[role="option"]')
    const product = rows.find((o) => o.textContent?.includes('Croqueta granel') && !o.textContent.includes('Bolsa'))!
    expect(product.textContent).toContain('$100.00 / kg')
    expect(product.textContent).toContain('5.250 kg disponibles')
    expect(product.textContent).not.toContain('5250')
    const pack = rows.find((o) => o.textContent?.includes('Bolsa 400 g'))!
    expect(pack.textContent).toContain('Paquete de 0.400 kg')
    expect(pack.textContent).toContain('$40.00 / paquete')
    pack.querySelector<HTMLButtonElement>('[data-slot="gs-primary"]')!.click()
    await flushPromises()
    await new Promise((r) => setTimeout(r, 5))
    await flushPromises()
    expect(takeSaleIntent()).toEqual({ productId: 'g1', variantId: null, presentationId: 'pr-1' })
  })

  it('«Ver los 23» in the group header applies the Productos scope', async () => {
    const remote: GlobalSearchRemoteSource = { available: true, searchRemote: vi.fn(async () => RESPONSE) }
    await openPalette({ remote })
    await type('cro')
    const more = $$('[data-slot="gs-group-action"]').find((b) => b.textContent?.includes('Ver los 23'))!
    more.click()
    await flushPromises()
    const pressed = $('[aria-label="Filtrar resultados"] [aria-pressed="true"]')
    expect(pressed?.textContent?.trim()).toBe('Productos')
  })

  it('shows «Recientes» on open and «Borrar recientes» clears them', async () => {
    const source = recents()
    await openPalette({ recents: source })
    await flushPromises()
    const labels = $$('[role="listbox"] [role="group"]').map((g) => document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent?.trim())
    expect(labels[0]).toContain('Recientes')
    expect($$('[role="option"]')[0]!.textContent).toContain('A-202612-000123')
    $$('[data-slot="gs-group-action"]').find((b) => b.textContent?.includes('Borrar recientes'))!.click()
    await flushPromises()
    expect(source.clear).toHaveBeenCalled()
    expect($$('[role="option"]').some((o) => o.textContent?.includes('A-202612-000123'))).toBe(false)
  })
})
