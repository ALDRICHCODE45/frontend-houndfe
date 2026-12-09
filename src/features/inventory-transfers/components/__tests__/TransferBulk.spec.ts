import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import TransferDraftLine from '../TransferDraftLine.vue'
import TransferReceived from '../TransferReceived.vue'
import TransferResult from '../TransferResult.vue'
import TransferShortageResolver from '../TransferShortageResolver.vue'
import TransferReceiveRow from '../TransferReceiveRow.vue'
import { draftFromTransfer } from '../../utils/transfer-draft'
import { createReceiveRows } from '../../utils/transfer-receive'
import { transfer, transferLine } from '../../__tests__/fixtures'

// bulk-selling T3 (S4, handoff 73 §10.2): bulk transfer lines show kg everywhere; grams never read as pieces.
vi.mock('@/features/procurement/purchase-orders/composables/usePurchaseOrderProducts', async () => {
  const { shallowRef } = await import('vue')
  return { usePurchaseOrderVariants: () => ({ items: shallowRef([]), isFetching: shallowRef(false), refresh: vi.fn() }) }
})
const stubs = { Button: { template: '<button type="button"><slot/></button>' }, Icon: true, TransferProductPick: true, TransferProductSearch: true, HfRadioCards: true }
const now = new Date('2026-12-09T20:00:00.000Z')
const context = { userId: 'u', tenantId: 't', ready: true, canReadProduct: true }
const bulk = transferLine({
  id: 'granel', productName: 'Croqueta granel', unit: 'KILOGRAMO', quantity: 500, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.500',
  availableAtSource: { quantity: 400, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.400' },
})

describe('draft line of a bulk product', () => {
  const row = draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [bulk] })).lines[0]!
  it('uses a kg field with the «kg» suffix, no ± stepper, and the availability in kg', () => {
    const wrapper = mount(TransferDraftLine, { props: { row, context, mobile: false, messages: [], available: null, availableText: null, sourceName: 'Centro', showAvailable: true }, global: { stubs } })
    expect(wrapper.find('[data-testid="line-step-up"]').exists()).toBe(false)
    expect((wrapper.get('[data-testid="line-quantity"]').element as HTMLInputElement).value).toBe('0.500')
    expect(wrapper.get('[data-testid="line-quantity-unit"]').text()).toBe('kg')
    expect(wrapper.get('[data-testid="line-available"]').text()).toBe('0.400 kg')
    expect(wrapper.text()).toContain('Envías 0.500 kg y hay 0.400 kg disponibles: no alcanzará al enviar.')
  })
  it('keeps the 44px stepper for a unit line', () => {
    const unit = draftFromTransfer(transfer({ status: 'DRAFT', direction: 'OUTGOING', lines: [transferLine({ id: 'u', quantity: 2 })] })).lines[0]!
    const wrapper = mount(TransferDraftLine, { props: { row: unit, context, mobile: false, messages: [], available: null, availableText: null, sourceName: 'Centro', showAvailable: false }, global: { stubs } })
    expect(wrapper.find('[data-testid="line-step-up"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="line-quantity-unit"]').exists()).toBe(false)
  })
})

describe('receive row of a bulk line', () => {
  it('starts at the kg sent and writes «de 0.500 kg enviados»', () => {
    const sent = transfer({ lines: [bulk] })
    const [row] = createReceiveRows(sent, { copyPolicy: 'ASK', lines: [{ lineId: 'granel', quantity: 500, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.500', proposal: { mode: 'MATCH', matchedBy: 'SKU', productId: 'd', variantId: null, productName: 'Croqueta granel', variantName: null }, lots: [], untrackedQuantity: 500, warnings: [] }] })
    const wrapper = mount(TransferReceiveRow, { props: { row: row!, index: 0, context, mobile: true, expanded: false, sourceName: 'Centro', destinationName: 'Norte', copyPrices: null }, global: { stubs } })
    expect((wrapper.get('[data-testid="line-quantity"]').element as HTMLInputElement).value).toBe('0.500')
    expect(wrapper.get('[data-testid="line-quantity-unit"]').text()).toBe('kg')
    expect(wrapper.text()).toContain('Enviado 0.500 kg')
    expect(wrapper.text()).toContain('de 0.500 kg enviados')
  })
})

describe('result of a received bulk line', () => {
  const received = transfer({ status: 'RECEIVED_WITH_DIFFERENCES', direction: 'OUTGOING', receivedAt: '2026-12-09T19:22:00.000Z', lines: [
    { ...bulk, receivedQuantity: 400, receivedQuantityDisplay: '0.400', shortageQuantity: 100, shortageQuantityDisplay: '0.100', surplusQuantity: 0, surplusQuantityDisplay: '0.000',
      sentLots: [{ lotId: 'l', lotNumber: 'L-1', expirationDate: null, quantity: 500, quantityDisplay: '0.500' }] },
    transferLine({ id: 'u', productName: 'Arena', quantity: 2, receivedQuantity: 2, shortageQuantity: 0, surplusQuantity: 0 }),
  ] })
  it('writes sent, arrived, shortage and lots in kg', () => {
    const wrapper = mount(TransferResult, { props: { transfer: received, mobile: false, canResolve: false }, global: { stubs } })
    const row = wrapper.findAll('.tr-row.is-result')[1]!
    expect(row.findAll('.rc-num').map(cell => cell.text())).toEqual(['0.500 kg', '0.400 kg'])
    expect(row.text()).toContain('Falta 0.100 kg · por resolver')
    expect(row.text()).toContain('L-1 × 0.500 kg')
  })
  it('asks what to do with the missing kg', () => {
    const wrapper = mount(TransferShortageResolver, { props: { line: received.lines[0]!, sourceName: 'Centro', primary: true }, global: { stubs: { ...stubs, HfRadioCards: { props: ['items'], template: '<div><p v-for="item in items" :key="item.value">{{ item.description }}</p></div>' } } } })
    expect(wrapper.text()).toContain('Faltan 0.100 kg de Croqueta granel. ¿Qué pasa con ellos?')
    expect(wrapper.text()).toContain('Los 0.100 kg regresan a tu stock, al mismo lote de donde salieron.')
    expect(wrapper.text()).not.toContain('100 piezas')
  })
  it('summarizes what entered without adding grams to pieces', () => {
    const wrapper = mount(TransferReceived, { props: { transfer: received, now }, global: { stubs } })
    expect(wrapper.text()).toContain('2 piezas y 0.400 kg de Croqueta granel entraron a tu stock')
    expect(wrapper.text()).toContain('Faltaron 0.100 kg de Croqueta granel')
    expect(wrapper.text()).not.toMatch(/40[0-9] piezas|10[0-9] piezas/)
  })
})

// Verify finding 2: a proposal with another scale never reads «Crear copia» (the server would refuse it) under AUTO.
describe('receive row with DESTINATION_SCALE_MISMATCH under AUTO', () => {
  it('offers only «Elegir otro producto» and says why', () => {
    const sent = transfer({ lines: [bulk] })
    const [row] = createReceiveRows(sent, { copyPolicy: 'AUTO', lines: [{ lineId: 'granel', quantity: 500, quantityScale: 1000, displayUnit: 'kg', quantityDisplay: '0.500', proposal: { mode: 'MATCH', matchedBy: 'BARCODE', productId: 'd', variantId: null, productName: 'Croqueta en piezas', variantName: null }, lots: [], untrackedQuantity: 500, warnings: ['DESTINATION_SCALE_MISMATCH'] }] })
    const radio = { props: ['items'], template: '<div><p v-for="item in items" :key="item.value" class="choice">{{ item.label }}</p></div>' }
    const wrapper = mount(TransferReceiveRow, { props: { row: row!, index: 0, context, mobile: true, expanded: true, sourceName: 'Centro', destinationName: 'Norte', copyPrices: null }, global: { stubs: { ...stubs, HfRadioCards: radio } } })
    expect(wrapper.findAll('.choice').map(node => node.text())).toEqual(['Elegir otro producto'])
    expect(wrapper.get('[data-testid="row-destination"]').text()).toContain('Otra unidad: elige otro producto')
    expect(wrapper.text()).not.toContain('Crear copia')
  })
})
