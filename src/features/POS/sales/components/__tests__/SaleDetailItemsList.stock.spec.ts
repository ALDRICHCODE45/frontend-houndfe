// reserved-stock T1/T2 (handoff 70 §3, §8.3): per-line «Apartado: N · Falta: M».
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import SaleDetailItemsList from '../SaleDetailItemsList.vue'

const mobile = ref(false)
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return { ...actual, useBreakpoints: () => ({ smaller: () => mobile }) }
})

const line = (patch: Record<string, unknown>) => ({
  productName: 'Croquetas 20 kg', variantName: null, imageUrl: null, unitPriceCents: 1000, quantity: 3, discountCents: 0, subtotalCents: 3000,
  ...patch,
})

describe('SaleDetailItemsList — stock of each line', () => {
  it.each([false, true])('shows «Apartado» and «Falta» per line (mobile %s)', (isMobile) => {
    mobile.value = isMobile
    const wrapper = mount(SaleDetailItemsList, {
      props: { items: [line({ reservedQuantity: 3, stockShortageQuantity: 0 }), line({ reservedQuantity: 1, stockShortageQuantity: 2 }), line({})] as never },
      global: { stubs: { SaleItemBadges: true } },
    })
    expect(wrapper.get('[data-testid="item-stock-0"]').text()).toBe('Apartado: 3')
    expect(wrapper.get('[data-testid="item-stock-1"]').text()).toBe('Apartado: 1 · Falta: 2')
    expect(wrapper.get('[data-testid="item-stock-1"]').attributes('data-tone')).toBe('warning')
    expect(wrapper.find('[data-testid="item-stock-2"]').exists()).toBe(false)
  })
})
