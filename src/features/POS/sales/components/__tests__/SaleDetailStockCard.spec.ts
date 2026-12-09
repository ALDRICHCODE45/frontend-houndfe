// reserved-stock T1/T2 (handoff 70 §3, §8.3, §8.5): «Descuenta al entregar», «Falta stock» and
// «Volver a apartar» on the sale detail.
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SaleDetailStockCard from '../SaleDetailStockCard.vue'

const base = { stockMode: 'AT_DELIVERY' as const, hasStockShortage: false, deliveryStatus: 'PENDING', status: 'CONFIRMED' }
const button = { props: ['loading', 'disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' }
const mountCard = (sale: Record<string, unknown>, props: Record<string, unknown> = {}) =>
  mount(SaleDetailStockCard, {
    props: { sale: { ...base, ...sale } as never, canReReserve: true, pending: false, errorMessage: null, ...props },
    global: { stubs: { UButton: button, Button: button, UAlert: { props: ['description'], template: '<p role="alert">{{ description }}</p>' } } },
  })

describe('SaleDetailStockCard', () => {
  it('says the stock is deducted on delivery for an AT_DELIVERY sale', () => {
    const wrapper = mountCard({})
    expect(wrapper.text()).toContain('Descuenta al entregar')
    expect(wrapper.find('[data-testid="sale-stock-shortage"]').exists()).toBe(false)
  })

  it('shows «Falta stock» and «Volver a apartar», emitting re-reserve', async () => {
    const wrapper = mountCard({ hasStockShortage: true })
    expect(wrapper.get('[data-testid="sale-stock-shortage"]').text()).toContain('Falta stock')
    await wrapper.get('[data-testid="sale-stock-re-reserve"]').trigger('click')
    expect(wrapper.emitted('re-reserve')).toHaveLength(1)
  })

  it('hides the action without update:Sale or on a cancelled sale, and shows the error', () => {
    expect(mountCard({ hasStockShortage: true }, { canReReserve: false }).find('[data-testid="sale-stock-re-reserve"]').exists()).toBe(false)
    expect(mountCard({ hasStockShortage: true, status: 'CANCELED' }).find('[data-testid="sale-stock-re-reserve"]').exists()).toBe(false)
    const wrapper = mountCard({ hasStockShortage: true }, { errorMessage: 'No se pudo volver a apartar: faltan 2.' })
    expect(wrapper.get('[data-testid="sale-stock-re-reserve-error"]').text()).toBe('No se pudo volver a apartar: faltan 2.')
  })

  it('renders nothing for an AT_SALE sale without shortage', () => {
    expect(mountCard({ stockMode: 'AT_SALE' }).find('[data-testid="sale-stock-card"]').exists()).toBe(false)
  })

  // Live audit M4, M6, M7: while the shortage lasts «Volver a apartar» is the primary 44px action, and
  // its error is a live region.
  it('makes «Volver a apartar» the 44px primary and wraps its error in a live region', () => {
    const wrapper = mountCard({ hasStockShortage: true }, { errorMessage: 'No hay stock disponible para volver a apartar.' })
    const action = wrapper.get('[data-testid="sale-stock-re-reserve"]')
    expect(action.classes()).toContain('hf-primary-control')
    expect(action.classes()).toContain('min-h-11')
    expect(action.attributes('variant')).toBeUndefined()
    const live = wrapper.get('[data-testid="sale-stock-re-reserve-error"]')
    expect(live.attributes('role')).toBe('alert')
    expect(live.text()).toBe('No hay stock disponible para volver a apartar.')
  })
})
