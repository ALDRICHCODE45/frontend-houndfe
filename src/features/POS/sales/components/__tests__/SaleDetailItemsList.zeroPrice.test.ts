/**
 * Handoff 67 / odd zero-price-lines T5 (S8): the confirmed sale detail says who approved a $0.00
 * line and the reason, from `items[].zeroPriceApproval` of `GET /sales/:id`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import SaleDetailItemsList from '../SaleDetailItemsList.vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import type { SaleDetailItem } from '../../interfaces/sale.types'

const isMobile = ref(false)
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return { ...actual, useBreakpoints: () => ({ smaller: () => isMobile }) }
})

afterEach(() => {
  isMobile.value = false
})

const normal: SaleDetailItem = {
  productName: 'Croquetas',
  variantName: null,
  imageUrl: null,
  unitPriceCents: 10000,
  quantity: 1,
  discountCents: 0,
  subtotalCents: 10000,
}

// A gift is a 100 % manual discount on the line (handoff 67, «Mecanismo»).
const gift = (reason: string | null): SaleDetailItem => ({
  ...normal,
  productName: 'Juguete',
  unitPriceCents: 24900,
  discountCents: 24900,
  subtotalCents: 0,
  priceSource: 'custom',
  discountType: 'percentage',
  discountValue: 100,
  discountAmountCents: 24900,
  prePriceCentsBeforeDiscount: 24900,
  zeroPriceApproval: { kind: 'gift', approverUserId: 'mgr-1', approverName: 'Manager Centro', reason },
})

const unpriced: SaleDetailItem = {
  ...normal,
  productName: 'Arnés',
  unitPriceCents: 0,
  subtotalCents: 0,
  zeroPriceApproval: {
    kind: 'unpriced_approved',
    approverUserId: 'mgr-2',
    approverName: 'Gerente Uno',
    reason: 'Producto sin catálogo',
  },
}

function mount(items: SaleDetailItem[]) {
  return mountWithUApp(SaleDetailItemsList, { props: { items } })
}

describe.each([
  ['desktop table', false, 'item-row'],
  ['mobile list', true, 'item-compact'],
] as const)('SaleDetailItemsList — zero-price approval (%s)', (_label, mobile, rowId) => {
  const row = (wrapper: ReturnType<typeof mount>, index: number) =>
    wrapper.get(`[data-testid="${rowId}-${index}"]`)

  it('a gift without reason shows «Regalo · Autorizó: …» and no «Motivo»', () => {
    isMobile.value = mobile
    const wrapper = mount([gift(null)])

    const note = row(wrapper, 0).get('[data-testid="sale-line-zero-price"]')
    expect(note.text()).toContain('Regalo · Autorizó: Manager Centro')
    expect(note.text()).not.toContain('Motivo')
  })

  // Recheck N14 (system «Attribution line»): a gift wears the gift icon, a line without price the shield.
  it('the note icon says the kind: gift for a gift, shield for a line without price', () => {
    isMobile.value = mobile
    const gifted = mount([gift(null)])
    expect(row(gifted, 0).get('[data-testid="sale-line-zero-price"]').attributes('data-kind')).toBe('gift')
    expect(row(gifted, 0).get('[data-testid="sale-line-zero-price-icon"]').attributes('data-icon')).toBe('i-lucide-gift')
    const approved = mount([unpriced])
    expect(row(approved, 0).get('[data-testid="sale-line-zero-price-icon"]').attributes('data-icon')).toBe('i-lucide-shield-check')
  })

  it('a gift with reason also shows «Motivo: …»', () => {
    isMobile.value = mobile
    const wrapper = mount([gift('Cliente frecuente')])

    const note = row(wrapper, 0).get('[data-testid="sale-line-zero-price"]')
    expect(note.text()).toContain('Regalo · Autorizó: Manager Centro')
    expect(note.text()).toContain('Motivo: Cliente frecuente')
  })

  // UX audit 4.1 and 4.2: the gift row adds up (price $249.00, «Regalo −$249.00», subtotal $0.00) and
  // says «Regalo» once, in the attribution line — no green badge, no «DESCUENTO -100%» chip.
  it('a gift adds up and says «Regalo» once, never as a success badge', () => {
    isMobile.value = mobile
    const wrapper = mount([{ ...gift(null), unitPriceCents: 0 }])

    expect(row(wrapper, 0).find('[data-testid="sale-item-badge-group"]').exists()).toBe(false)
    expect(row(wrapper, 0).text()).not.toContain('DESCUENTO')
    expect(row(wrapper, 0).text()).toContain('$249.00')
    expect(row(wrapper, 0).text()).toContain('Regalo −$249.00')
    expect(row(wrapper, 0).text()).not.toContain('$0.00 ·')
    expect(row(wrapper, 0).text()).not.toContain('-$')
  })

  it('an approved line without price shows «Sin precio · Autorizó: …» and its reason', () => {
    isMobile.value = mobile
    const wrapper = mount([unpriced])

    const note = row(wrapper, 0).get('[data-testid="sale-line-zero-price"]')
    expect(note.text()).toContain('Sin precio · Autorizó: Gerente Uno')
    expect(note.text()).toContain('Motivo: Producto sin catálogo')
  })

  it('a normal line (null or absent field) shows no approval and keeps its discount chip', () => {
    isMobile.value = mobile
    const withDiscount: SaleDetailItem = {
      ...normal,
      discountType: 'percentage',
      discountValue: 10,
      discountAmountCents: 1000,
      prePriceCentsBeforeDiscount: 10000,
      zeroPriceApproval: null,
    }
    const wrapper = mount([withDiscount, normal])

    expect(row(wrapper, 0).find('[data-testid="sale-line-zero-price"]').exists()).toBe(false)
    expect(row(wrapper, 0).text()).toContain('DESCUENTO -10%')
    expect(row(wrapper, 0).text()).not.toContain('Regalo')
    expect(row(wrapper, 1).find('[data-testid="sale-line-zero-price"]').exists()).toBe(false)
  })

  it('tolerates a malformed field from an older payload', () => {
    isMobile.value = mobile
    const broken = { ...normal, zeroPriceApproval: { kind: 'other' } } as unknown as SaleDetailItem
    const wrapper = mount([broken])

    expect(row(wrapper, 0).find('[data-testid="sale-line-zero-price"]').exists()).toBe(false)
    expect(row(wrapper, 0).text()).toContain('Croquetas')
  })
})
