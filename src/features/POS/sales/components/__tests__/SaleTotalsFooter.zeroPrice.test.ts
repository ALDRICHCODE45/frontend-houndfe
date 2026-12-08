// zero-price-lines T2 (S6): the cart note counts only the lines that still need an action — a line
// whose approval is held for the charge is no longer announced.
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import SaleTotalsFooter from '../SaleTotalsFooter.vue'
import type { Sale } from '../../interfaces/sale.types'
import { SALE_LINE_ZERO_PRICE_KEY, type SaleLineZeroPriceContext } from '../zeroPrice/saleLineZeroPrice'
import { zeroPriceLineState } from '../../utils/zeroPrice.utils'

const stubs = {
  UButton: { props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' },
  UTooltip: { template: '<span><slot /></span>' },
  Tooltip: { template: '<span><slot /></span>' },
  UIcon: true,
  UKbd: true,
}

const sale: Sale = {
  id: 'sale-1',
  userId: 'user-1',
  status: 'DRAFT',
  items: [
    {
      id: 'item-z',
      productId: 'prod-z',
      variantId: 'var-z',
      productName: 'Arnés Acolchado para Paseo',
      variantName: 'Mediano',
      quantity: 1,
      unitPriceCents: 0,
      unitPriceCurrency: 'MXN',
    },
  ],
  subtotalCents: 0,
  discountCents: 0,
  totalCents: 0,
  createdAt: 'x',
  updatedAt: 'x',
}

describe('SaleTotalsFooter — zero-price note with the POS context', () => {
  it('disappears once an approval is held for the line', async () => {
    const held = reactive<Record<string, string>>({})
    const ctx: SaleLineZeroPriceContext = {
      lineState: (_saleId, item) => zeroPriceLineState(item, { heldApproverName: held[item.id] ?? null }),
      requestApproval: () => {},
      withdrawApproval: () => {},
    }
    const wrapper = mount(SaleTotalsFooter, {
      props: { sale },
      global: { stubs, provide: { [SALE_LINE_ZERO_PRICE_KEY as symbol]: ctx } },
    })
    expect(wrapper.get('[data-testid="zero-price-block"]').text()).toContain('Arnés Acolchado para Paseo · Mediano no tiene precio.')

    held['item-z'] = 'Gerente Uno'
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="zero-price-block"]').exists()).toBe(false)
  })
})
