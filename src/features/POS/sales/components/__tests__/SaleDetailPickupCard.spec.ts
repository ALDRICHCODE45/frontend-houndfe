// reserved-stock T2 (handoff 70 §8.6): bot «recoger en tienda» orders are handed over with the same
// POST /sales/:id/handover as the POS ones («Entregar pedido»).
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleDetailPickupCard, { isBotPickupAwaitingHandover } from '../SaleDetailPickupCard.vue'

const botPickup = {
  id: 'sale-1', folio: 'W-000031', status: 'CONFIRMED', channel: 'ONLINE', fulfillmentMode: 'PICKUP', deliveryStatus: 'PENDING',
  debtCents: 45000, customer: { id: 'c1', name: 'Ana' }, items: [], order: null,
}

describe('isBotPickupAwaitingHandover', () => {
  it('is true only for a confirmed, pending bot pickup order without an order block', () => {
    expect(isBotPickupAwaitingHandover(botPickup as never)).toBe(true)
    expect(isBotPickupAwaitingHandover({ ...botPickup, fulfillmentMode: 'DELIVERY' } as never)).toBe(false)
    expect(isBotPickupAwaitingHandover({ ...botPickup, channel: 'POS' } as never)).toBe(false)
    expect(isBotPickupAwaitingHandover({ ...botPickup, deliveryStatus: 'DELIVERED' } as never)).toBe(false)
    expect(isBotPickupAwaitingHandover({ ...botPickup, status: 'CANCELED' } as never)).toBe(false)
    expect(isBotPickupAwaitingHandover({ ...botPickup, order: { deliveryMethod: 'STORE_PICKUP' } } as never)).toBe(false)
  })
})

describe('SaleDetailPickupCard', () => {
  const dialog = {
    name: 'OrderHandoverDialog',
    props: ['open', 'saleId', 'openDebtCents', 'title', 'items'],
    template: '<div v-if="open" data-testid="handover-dialog">{{ saleId }}|{{ openDebtCents }}|{{ title }}</div>',
  }
  const button = { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' }

  it('«Entregar pedido» opens the handover with the open balance', async () => {
    const wrapper = mount(SaleDetailPickupCard, {
      props: { sale: botPickup as never, canHandover: true },
      global: { stubs: { OrderHandoverDialog: dialog, UButton: button, Button: button } },
    })
    expect(wrapper.text()).toContain('Recoger en tienda')
    await wrapper.get('[data-testid="sale-pickup-handover"]').trigger('click')
    expect(wrapper.get('[data-testid="handover-dialog"]').text()).toBe('sale-1|45000|Venta W-000031 · Ana')
  })

  it('offers no action without update:Sale', () => {
    const wrapper = mount(SaleDetailPickupCard, {
      props: { sale: botPickup as never, canHandover: false },
      global: { stubs: { OrderHandoverDialog: dialog, UButton: button, Button: button } },
    })
    expect(wrapper.find('[data-testid="sale-pickup-handover"]').exists()).toBe(false)
  })

  // Live audit M4: a shortage blocks the handover, so «Entregar pedido» stops being the primary.
  it('demotes «Entregar pedido» to outline and says why while stock is short; 44px either way', () => {
    const outline = { props: ['variant', 'color'], emits: ['click'], template: '<button :data-variant="variant" :data-color="color" @click="$emit(\'click\')"><slot /></button>' }
    const short = mount(SaleDetailPickupCard, {
      props: { sale: { ...botPickup, hasStockShortage: true } as never, canHandover: true },
      global: { stubs: { OrderHandoverDialog: dialog, UButton: outline, Button: outline } },
    })
    const action = short.get('[data-testid="sale-pickup-handover"]')
    expect(action.attributes('data-variant')).toBe('outline')
    expect(action.classes()).toContain('min-h-11')
    expect(short.get('[data-testid="sale-pickup-shortage"]').text()).toBe('Falta stock: vuelve a apartarlo antes de entregar.')
    const ready = mount(SaleDetailPickupCard, {
      props: { sale: botPickup as never, canHandover: true },
      global: { stubs: { OrderHandoverDialog: dialog, UButton: outline, Button: outline } },
    })
    expect(ready.get('[data-testid="sale-pickup-handover"]').attributes('data-color')).toBe('primary')
    expect(ready.find('[data-testid="sale-pickup-shortage"]').exists()).toBe(false)
  })
})
