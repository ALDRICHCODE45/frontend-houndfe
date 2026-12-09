import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TransferShortageResolver from '../TransferShortageResolver.vue'
import TransferReceived from '../TransferReceived.vue'
import { lines, transfer, transferLine } from '../../__tests__/fixtures'

const stubs = { Button: { template: '<button type="button"><slot/></button>' }, Icon: true }
const now = new Date('2026-12-09T20:00:00.000Z')

// Polish 1: the copy seen live («Faltan 1 pieza de …», «Las 1 pieza regresan…», «Faltaron 1 pieza»).
describe('transfer copy agrees with one piece', () => {
  it('the shortage block with one missing piece', () => {
    const wrapper = mount(TransferShortageResolver, { props: { line: transferLine({ ...lines.amox, shortageQuantity: 1 }), sourceName: 'CEDIS', primary: true }, global: { stubs } })
    expect(wrapper.text()).toContain('Falta 1 pieza de Antibiótico Veterinario Amoxicilina 250 mg. ¿Qué pasa con ella?')
    expect(wrapper.text()).toContain('La pieza regresa a tu stock, al mismo lote de donde salió.')
    expect(wrapper.text()).toContain('Se da por perdida.')
    expect(wrapper.text()).not.toMatch(/1 piezas|Las 1/)
  })
  it('the shortage block with several missing pieces', () => {
    const wrapper = mount(TransferShortageResolver, { props: { line: transferLine({ ...lines.amox, shortageQuantity: 2 }), sourceName: 'CEDIS', primary: true }, global: { stubs } })
    expect(wrapper.text()).toContain('Faltan 2 piezas de Antibiótico Veterinario Amoxicilina 250 mg. ¿Qué pasa con ellas?')
    expect(wrapper.text()).toContain('Las 2 piezas regresan a tu stock, a los mismos lotes de donde salieron.')
    expect(wrapper.text()).toContain('Se dan por perdidas.')
  })
  it('the received screen with one piece in, one missing and one extra', () => {
    const received = transfer({ status: 'RECEIVED_WITH_DIFFERENCES', receivedAt: '2026-12-09T19:22:00.000Z', lines: [
      { ...lines.arena, quantity: 2, receivedQuantity: 1, shortageQuantity: 1, surplusQuantity: 0 },
      { ...lines.croqueta, quantity: 0, receivedQuantity: 0, shortageQuantity: 0, surplusQuantity: 1 },
    ] })
    const wrapper = mount(TransferReceived, { props: { transfer: received, now }, global: { stubs } })
    expect(wrapper.text()).toContain('1 pieza entró a tu stock')
    expect(wrapper.text()).toContain('Faltó 1 pieza')
    expect(wrapper.text()).toContain('Sobró 1 pieza')
    expect(wrapper.text()).not.toMatch(/1 piezas/)
  })
})
