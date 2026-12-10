// bot-cancellations-refunds T5 (S4, S5; handoff 74 §3, §3.2, §5.5, §11, Log L2/L3): the POS cancel
// dialog of a sale with payments previews the refund (paid, expected deductions, net), lets
// `update:RefundDeduction` edit the deductions with a reason per changed, added or removed item, picks
// where the money goes (segmented: counter, transfer, store credit) and shows the refund after success.
// A sale without payments, or a backend without the preview, keeps today's dialog.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import SaleCancelDialog from '../SaleCancelDialog.vue'
import type { SaleCancelPreview, SaleCancellationResponse } from '../../interfaces/sale.types'

vi.mock('../../api/sale.api', () => ({ saleApi: { getCancelPreview: vi.fn() } }))
import { saleApi } from '../../api/sale.api'

const getPreview = vi.mocked(saleApi.getCancelPreview)

const buttonStub = {
  props: ['disabled', 'loading', 'label'],
  emits: ['click'],
  template: '<button v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const modalStub = {
  props: ['open', 'title'],
  template: '<div v-if="open"><h2>{{ title }}</h2><slot name="description" /><slot name="body" /><slot name="footer" /></div>',
}
const stubs = {
  UModal: modalStub,
  Modal: modalStub,
  UButton: buttonStub,
  Button: buttonStub,
  UIcon: { template: '<span />' },
  RouterLink: { props: ['to'], template: '<a :href="to" v-bind="$attrs"><slot /></a>' },
}

const PREVIEW: SaleCancelPreview = {
  cancellable: true,
  cancelBlockReason: null,
  paidCents: 89800,
  expectedDeductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null }],
  expectedNetCents: 79900,
  policy: { type: 'SHIPPING', percent: null },
}

const VALID_CLABE = '002180700123456788'

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(SaleCancelDialog, {
    props: { open: true, paidCents: 89800, saleId: 'sale-1', hasCustomer: true, canEditDeductions: false, ...props },
    global: { stubs },
  })
}

async function mountReady(props: Record<string, unknown> = {}, preview: SaleCancelPreview = PREVIEW) {
  getPreview.mockResolvedValue(preview)
  const wrapper = mountDialog(props)
  await flushPromises()
  return wrapper
}

const byId = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-testid="${id}"]`)
const segment = (wrapper: VueWrapper, label: string) =>
  wrapper.findAll('[data-testid="sale-cancel-destination"] [role="radio"]').find((radio) => radio.text() === label)!

async function confirmWith(wrapper: VueWrapper, reason = 'CUSTOMER_REQUEST') {
  await wrapper.get(`input[value="${reason}"]`).setValue(true)
  await byId(wrapper, 'sale-cancel-confirm').trigger('click')
}

describe('SaleCancelDialog — refund preview', () => {
  beforeEach(() => {
    getPreview.mockReset()
  })

  it('loads the preview when it opens and shows paid, expected deductions and net', async () => {
    const wrapper = await mountReady()
    expect(getPreview).toHaveBeenCalledExactlyOnceWith('sale-1')
    const refund = byId(wrapper, 'sale-cancel-refund')
    expect(refund.get('[data-testid="deductions-gross"]').text()).toBe('$898.00')
    expect(refund.text()).toContain('Envío pagado')
    expect(refund.text()).toContain('−$99.00')
    expect(refund.get('[data-testid="deductions-net"]').text()).toBe('$799.00')
    expect(wrapper.find('[data-testid="sale-cancel-refund-note"]').exists()).toBe(false)
  })

  it('says it is loading and keeps «Cancelar venta» disabled meanwhile', async () => {
    getPreview.mockReturnValue(new Promise(() => {}))
    const wrapper = mountDialog()
    await flushPromises()
    expect(byId(wrapper, 'sale-cancel-preview-loading').text()).toContain('Calculando el reembolso')
    await wrapper.get('input[value="OTHER"]').setValue(true)
    expect(byId(wrapper, 'sale-cancel-confirm').attributes('disabled')).toBeDefined()
  })

  it('a sale without payments keeps today\'s dialog and asks for no preview', async () => {
    const wrapper = mountDialog({ paidCents: 0 })
    await flushPromises()
    expect(getPreview).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="sale-cancel-refund"]').exists()).toBe(false)
    // T10 / doc 74 «Diferencias (T3)» #4: a destination is ignored without payments, so none is offered.
    expect(wrapper.find('[data-testid="sale-cancel-destination"]').exists()).toBe(false)
    await confirmWith(wrapper, 'ORDER_ERROR')
    expect(wrapper.emitted('confirm')).toEqual([['ORDER_ERROR', null]])
  })

  it('reloads the preview each time it opens', async () => {
    const wrapper = await mountReady()
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()
    expect(getPreview).toHaveBeenCalledTimes(2)
  })

  it('not cancellable: says why in Spanish and disables «Cancelar venta»', async () => {
    const wrapper = await mountReady({}, { ...PREVIEW, cancellable: false, cancelBlockReason: 'SHIPPED' })
    expect(byId(wrapper, 'sale-cancel-blocked').text()).toBe('El pedido ya se envió; no se puede cancelar.')
    await wrapper.get('input[value="OTHER"]').setValue(true)
    expect(byId(wrapper, 'sale-cancel-confirm').attributes('disabled')).toBeDefined()
    await byId(wrapper, 'sale-cancel-confirm').trigger('click')
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  // T9 / doc 74 «Diferencias (T2)» #5: on a cancelled sale the preview has paidCents 0 and no deductions.
  it('a preview of a cancelled sale (paid 0, no deductions) only says why: no refund block, no destination', async () => {
    const wrapper = await mountReady(
      {},
      { cancellable: false, cancelBlockReason: 'CANCELED', paidCents: 0, expectedDeductions: [], expectedNetCents: 0, policy: { type: 'SHIPPING', percent: null } },
    )
    expect(byId(wrapper, 'sale-cancel-blocked').text()).toBe('La venta ya está cancelada.')
    expect(wrapper.find('[data-testid="deductions-editor"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-cancel-policy"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-cancel-destination"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-cancel-refund-note"]').exists()).toBe(false)
  })

  it('a preview with nothing paid shows nothing extra and confirms like a sale without payments', async () => {
    const wrapper = await mountReady(
      {},
      { cancellable: true, cancelBlockReason: null, paidCents: 0, expectedDeductions: [], expectedNetCents: 0, policy: { type: 'NONE', percent: null } },
    )
    expect(wrapper.find('[data-testid="sale-cancel-refund"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-cancel-destination"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sale-cancel-refund-note"]').exists()).toBe(false)
    await confirmWith(wrapper, 'ORDER_ERROR')
    expect(wrapper.emitted('confirm')).toEqual([['ORDER_ERROR', null]])
  })

  it.each([
    ['endpoint missing (older backend)', { response: { status: 404, data: { statusCode: 404, message: 'Cannot GET' } } }],
    ['any other failure', new Error('boom')],
  ])('%s: falls back to today\'s dialog with a short note and never blocks cancelling', async (_label, error) => {
    getPreview.mockRejectedValue(error)
    const wrapper = mountDialog()
    await flushPromises()
    expect(byId(wrapper, 'sale-cancel-preview-unavailable').text()).toBe(
      'No pudimos calcular las deducciones; el reembolso queda por lo pagado como siempre.',
    )
    expect(byId(wrapper, 'sale-cancel-refund-note').text()).toContain('Lo pagado ($898.00) queda como reembolso pendiente')
    expect(wrapper.find('[data-testid="sale-cancel-destination"]').exists()).toBe(false)
    await confirmWith(wrapper, 'OTHER')
    expect(wrapper.emitted('confirm')).toEqual([['OTHER', null]])
  })
})

describe('SaleCancelDialog — deductions', () => {
  beforeEach(() => {
    getPreview.mockReset()
  })

  it('without update:RefundDeduction the expected deductions are read-only and nothing is sent for them', async () => {
    const wrapper = await mountReady({ canEditDeductions: false })
    expect(byId(wrapper, 'sale-cancel-refund').find('input').exists()).toBe(false)
    expect(wrapper.find('[data-testid="deduction-add"]').exists()).toBe(false)
    expect(byId(wrapper, 'sale-cancel-deductions-readonly').text()).toContain('«Cambiar las deducciones de un reembolso»')
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')).toEqual([['CUSTOMER_REQUEST', null, {}]])
  })

  it('with the permission and no edits, omits deductions (the expected apply as they are)', async () => {
    const wrapper = await mountReady({ canEditDeductions: true })
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')).toEqual([['CUSTOMER_REQUEST', null, {}]])
  })

  // T9 / doc 74 «Diferencias (T2)» #2: SHIPPING and PERCENT amounts are the server's; only MANUAL
  // carries its amount (≥ 1) and its optional note (≤ 200).
  it('an added manual deduction needs its reason, then sends the whole list (SHIPPING bare, MANUAL with note)', async () => {
    const wrapper = await mountReady({ canEditDeductions: true })
    expect(wrapper.find('[data-testid="deduction-amount-0"]').exists()).toBe(false)
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-1').setValue('20')
    await byId(wrapper, 'deduction-note-1').setValue(' Bolsa abierta ')
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(wrapper.text()).toContain('Escribe el motivo del ajuste.')

    await byId(wrapper, 'deduction-reason-1').setValue('Bolsa de regalo abierta')
    await byId(wrapper, 'sale-cancel-confirm').trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([
      [
        'CUSTOMER_REQUEST',
        null,
        {
          deductions: [
            { kind: 'SHIPPING' },
            { kind: 'MANUAL', amountCents: 2000, note: 'Bolsa abierta', reason: 'Bolsa de regalo abierta' },
          ],
        },
      ],
    ])
  })

  it('an unedited dialog never sends deductions (no permission gate), whatever the expected values', async () => {
    const wrapper = await mountReady(
      { canEditDeductions: true },
      {
        ...PREVIEW,
        expectedDeductions: [
          { kind: 'SHIPPING', amountCents: 0, percent: null },
          { kind: 'PERCENT', amountCents: 2604, percent: 2.9 },
        ],
        expectedNetCents: 87196,
        policy: { type: 'PERCENT', percent: 2.9 },
      },
    )
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')).toEqual([['CUSTOMER_REQUEST', null, {}]])
  })

  it('removing an expected deduction sends removedDeductions with its reason (L3)', async () => {
    const wrapper = await mountReady({ canEditDeductions: true })
    await byId(wrapper, 'deduction-remove-0').trigger('click')
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')).toBeUndefined()
    await byId(wrapper, 'deduction-removed-reason-0').setValue('Recogió en tienda')
    await byId(wrapper, 'sale-cancel-confirm').trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([
      ['CUSTOMER_REQUEST', null, { deductions: [], removedDeductions: [{ kind: 'SHIPPING', reason: 'Recogió en tienda' }] }],
    ])
  })

  it('a percent-only edit sends the percent with its reason, never an amount', async () => {
    const wrapper = await mountReady(
      { canEditDeductions: true },
      { ...PREVIEW, expectedDeductions: [{ kind: 'PERCENT', amountCents: 8980, percent: 10 }], expectedNetCents: 80820, policy: { type: 'PERCENT', percent: 10 } },
    )
    await byId(wrapper, 'deduction-percent-0').setValue('5.5')
    await byId(wrapper, 'deduction-reason-0').setValue('Cliente frecuente')
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')![0]![2]).toEqual({
      deductions: [{ kind: 'PERCENT', percent: 5.5, reason: 'Cliente frecuente' }],
    })
  })

  // T2 #3: after a rejection the corrected retry goes through (the dialog never locks).
  it('after a server rejection, a corrected retry emits again', async () => {
    const wrapper = await mountReady({ canEditDeductions: true })
    await byId(wrapper, 'deduction-add').trigger('click')
    await byId(wrapper, 'deduction-amount-1').setValue('20')
    await byId(wrapper, 'deduction-reason-1').setValue('Ajuste')
    await confirmWith(wrapper)
    await wrapper.setProps({
      refundError: { code: 'REFUND_DEDUCTION_INVALID', field: 'deductions', message: 'Revisa las deducciones.' },
    })
    expect(byId(wrapper, 'deductions-server-error').text()).toBe('Revisa las deducciones.')
    await byId(wrapper, 'deduction-amount-1').setValue('25')
    await byId(wrapper, 'sale-cancel-confirm').trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(2)
    expect(wrapper.emitted('confirm')![1]![2]).toEqual({
      deductions: [{ kind: 'SHIPPING' }, { kind: 'MANUAL', amountCents: 2500, reason: 'Ajuste' }],
    })
  })

  it('shows a server rejection of the deductions under the editor', async () => {
    const wrapper = await mountReady({
      canEditDeductions: true,
      refundError: { code: 'DEDUCTIONS_EXCEED_GROSS', field: 'deductions', message: 'Las deducciones no pueden pasar de lo pagado ($898.00).' },
    })
    expect(byId(wrapper, 'deductions-server-error').text()).toBe('Las deducciones no pueden pasar de lo pagado ($898.00).')
  })
})

describe('SaleCancelDialog — where the money goes', () => {
  beforeEach(() => {
    getPreview.mockReset()
  })

  // Live check (Norte) #3: at 390px «Pagar en mostrador» was cut to «Pagar en mo…». Short labels,
  // and the segments wrap instead of ellipsis (design/system.md «Labels wrap, never ellipsis»).
  it('offers three short segments, «Mostrador» chosen, and sends no destination by default', async () => {
    const wrapper = await mountReady()
    const labels = wrapper.findAll('[data-testid="sale-cancel-destination"] [role="radio"]').map((radio) => radio.text())
    expect(labels).toEqual(['Mostrador', 'Transferencia', 'Saldo a favor'])
    expect(segment(wrapper, 'Mostrador').attributes('aria-checked')).toBe('true')
    expect(wrapper.get('[data-testid="sale-cancel-destination"] .hf-segmented').classes()).toContain('sale-cancel-destination-choices')
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')![0]![2]).toEqual({})
  })

  it('«Transferencia» needs a valid CLABE and the holder, then sends them', async () => {
    const wrapper = await mountReady()
    await segment(wrapper, 'Transferencia').trigger('click')
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(wrapper.text()).toContain('Escribe la CLABE de 18 dígitos.')
    expect(wrapper.text()).toContain('Escribe el nombre del titular (2 a 120 caracteres).')

    await byId(wrapper, 'sale-cancel-clabe').setValue('002180700123456789')
    expect(wrapper.text()).toContain('La CLABE no es válida; revisa los 18 dígitos.')
    await byId(wrapper, 'sale-cancel-clabe').setValue(`0021 8070 0123 4567 88`)
    await byId(wrapper, 'sale-cancel-holder').setValue('  Juan Pérez López ')
    await byId(wrapper, 'sale-cancel-confirm').trigger('click')
    expect(wrapper.emitted('confirm')![0]![2]).toEqual({
      refundDestination: { type: 'BANK_TRANSFER', clabe: VALID_CLABE, holderName: 'Juan Pérez López' },
    })
  })

  it('«Saldo a favor» sends STORE_CREDIT when the sale has a customer', async () => {
    const wrapper = await mountReady({ hasCustomer: true })
    await segment(wrapper, 'Saldo a favor').trigger('click')
    await confirmWith(wrapper)
    expect(wrapper.emitted('confirm')![0]![2]).toEqual({ refundDestination: { type: 'STORE_CREDIT' } })
  })

  it('«Saldo a favor» is not available without a customer, and says why', async () => {
    const wrapper = await mountReady({ hasCustomer: false })
    expect(segment(wrapper, 'Saldo a favor').attributes('disabled')).toBeDefined()
    expect(byId(wrapper, 'sale-cancel-destination-help').text()).toContain('Saldo a favor necesita un cliente en la venta.')
  })

  it('shows a server CLABE_INVALID on the CLABE field and STORE_CREDIT_* under the choice', async () => {
    const clabe = await mountReady({ refundError: { code: 'CLABE_INVALID', field: 'clabe', message: 'La CLABE no es válida; revisa los 18 dígitos.' } })
    await segment(clabe, 'Transferencia').trigger('click')
    expect(clabe.text()).toContain('La CLABE no es válida; revisa los 18 dígitos.')

    const credit = await mountReady({
      refundError: { code: 'STORE_CREDIT_NOT_AVAILABLE', field: 'destination', message: 'El saldo a favor todavía no está disponible. Elige «Mostrador» o «Transferencia».' },
    })
    expect(byId(credit, 'sale-cancel-destination-error').text()).toContain('El saldo a favor todavía no está disponible.')
  })
})

describe('SaleCancelDialog — after success', () => {
  beforeEach(() => {
    getPreview.mockReset()
  })

  const RESULT: SaleCancellationResponse = {
    saleId: 'sale-1',
    status: 'CANCELED',
    refundedCents: 89800,
    restockedItems: [],
    canceledAt: '2026-12-10T18:00:00.000Z',
    canceledVia: 'POS',
    refund: {
      refundId: 'r-9',
      grossCents: 89800,
      deductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null, reason: 'Política de la sucursal', byUser: null, at: '2026-12-10T18:00:00.000Z' }],
      netCents: 79900,
      remainingCents: 79900,
      destination: { type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: 'BBVA MEXICO', clabeLast4: '6788' },
    },
  }

  it('shows the refund: net, destination and a link to it in «Reembolsos»', async () => {
    const wrapper = await mountReady({ result: RESULT })
    const summary = byId(wrapper, 'sale-cancel-summary')
    expect(summary.text()).toContain('$799.00')
    expect(summary.text()).toContain('Transferencia · •••• 6788 · BBVA MEXICO · Juan Pérez López')
    expect(byId(wrapper, 'sale-cancel-refund-link').attributes('href')).toBe('/pos/reembolsos?reembolso=r-9')
    expect(wrapper.find('[data-testid="sale-cancel-confirm"]').exists()).toBe(false)
    await byId(wrapper, 'sale-cancel-summary-close').trigger('click')
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  // T2 #4: the cancel response brings full deduction objects; a policy one reads as automatic.
  it('lists each deduction: the policy one as automatic, a changed one with who and why', async () => {
    const wrapper = await mountReady({
      result: {
        ...RESULT,
        refund: {
          ...RESULT.refund!,
          deductions: [
            { kind: 'SHIPPING', amountCents: 9900, percent: null, reason: null, byUser: null, at: '2026-12-10T18:00:00.000Z' },
            { kind: 'MANUAL', amountCents: 2000, percent: null, reason: 'Bolsa abierta', byUser: { id: 'u1', name: 'Laura' }, at: '2026-12-10T18:00:00.000Z' },
          ],
          netCents: 77900,
          remainingCents: 77900,
        },
      },
    })
    const rows = wrapper.findAll('[data-testid="sale-cancel-summary-deduction"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Envío pagado')
    expect(rows[0]!.text()).toContain('−$99.00')
    expect(rows[0]!.text()).toContain('Automática · Según la configuración de la sucursal')
    expect(rows[1]!.text()).toContain('Ajuste manual')
    expect(rows[1]!.text()).toContain('Bolsa abierta')
    expect(rows[1]!.text()).toContain('Laura')
  })

  // T1 #3: the T1 response carries `deductions: []` and `destination: null`.
  it('a T1 refund (no deductions, no destination) shows the net and the counter', async () => {
    const wrapper = await mountReady({
      result: { ...RESULT, refund: { refundId: 'r-9', grossCents: 89800, deductions: [], netCents: 89800, remainingCents: 89800, destination: null } },
    })
    expect(byId(wrapper, 'sale-cancel-summary-net').text()).toBe('$898.00')
    expect(wrapper.find('[data-testid="sale-cancel-summary-deduction"]').exists()).toBe(false)
    expect(byId(wrapper, 'sale-cancel-summary-destination').text()).toBe('Pagar en mostrador')
  })

  it('a refund paid at the counter says so', async () => {
    const wrapper = await mountReady({ result: { ...RESULT, refund: { ...RESULT.refund!, destination: null } } })
    expect(byId(wrapper, 'sale-cancel-summary').text()).toContain('Pagar en mostrador')
  })
})
