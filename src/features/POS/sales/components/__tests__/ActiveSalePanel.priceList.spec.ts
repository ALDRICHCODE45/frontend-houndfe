// ODD global-search T3b: «Cambiar lista de precios» from the Ctrl K palette opens
// the cart's own price-list selector (the same confirm-gated flow as a click);
// the panel only lends a small `openPriceList()`.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import ActiveSalePanel from '../ActiveSalePanel.vue'
import type { Sale } from '../../interfaces/sale.types'

const triggerClick = vi.fn()

function makeDraft(): Sale {
  return { id: 'sale-1', userId: 'u', status: 'DRAFT', items: [], customer: null, shippingAddress: null, createdAt: 'x', updatedAt: 'x' }
}

let wrapper: VueWrapper | null = null

function mountPanel(activeDraft: Sale | null) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const stub = { template: '<div><slot /></div>' }
  wrapper = mount(ActiveSalePanel, {
    attachTo: document.body,
    props: {
      drafts: activeDraft ? [activeDraft] : [],
      activeDraft,
      activeTabId: activeDraft?.id ?? null,
      isLoadingList: false,
      isMutating: false,
      onSubmitPriceOverride: vi.fn(async () => undefined),
      onApplyDiscount: vi.fn(async () => undefined),
      onRemoveDiscount: vi.fn(async () => undefined),
      onRemoveItem: vi.fn(async () => undefined),
      onApplyGlobalDiscount: vi.fn(async () => undefined),
      onRemoveGlobalDiscount: vi.fn(async () => undefined),
    },
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        SaleItemRow: true,
        SaleTotalsFooter: true,
        GlobalDiscountModal: true,
        ConfirmModal: true,
        PromocionesDisponiblesAccordion: true,
        PriceListSelector: {
          name: 'PriceListSelector',
          setup: () => ({ triggerClick }),
          template:
            '<div data-testid="price-list-selector"><input data-testid="price-list-menu" /><button type="button" aria-haspopup="listbox" @click="triggerClick">v</button></div>',
        },
        UTooltip: stub,
        UDropdownMenu: stub,
        UButton: { template: '<button><slot /></button>' },
        USkeleton: true,
        UIcon: true,
      },
    },
  })
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  triggerClick.mockClear()
})

describe('ActiveSalePanel — openPriceList()', () => {
  it('focuses the price-list field and opens its menu', () => {
    const w = mountPanel(makeDraft())
    const opened = (w.vm as unknown as { openPriceList: () => boolean }).openPriceList()
    expect(opened).toBe(true)
    expect(triggerClick).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(w.get('[data-testid="price-list-menu"]').element)
  })

  it('returns false when there is no sale (no selector)', () => {
    const w = mountPanel(null)
    expect((w.vm as unknown as { openPriceList: () => boolean }).openPriceList()).toBe(false)
    expect(triggerClick).not.toHaveBeenCalled()
  })
})
