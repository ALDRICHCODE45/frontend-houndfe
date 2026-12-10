// bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 3, 6, 7): a store-credit payout refund (no sale,
// origin STORE_CREDIT_PAYOUT) reads «Pase de saldo a favor», allows no deductions and no change to
// STORE_CREDIT; a PATCH to STORE_CREDIT credits at once and says how much and to whom.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { apiError, newRefund, REFUND_ID, refundDetail } from '../../__tests__/fixtures'
import type { RefundView } from '../../utils/refundView'

vi.mock('@/features/POS/sales/api/sale.api', () => ({
  saleApi: {
    getRefund: vi.fn(),
    updateRefundDeductions: vi.fn(),
    updateRefundDestination: vi.fn(),
    revealRefundBankDetails: vi.fn(),
  },
}))

const auth = vi.hoisted(() => ({ grants: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'tenant-1',
    userCan: (action: string, subject: string) => auth.grants.has(`${action}:${subject}`),
  }),
}))

const toastAdd = vi.hoisted(() => vi.fn())
vi.mock('@nuxt/ui/runtime/composables/useToast', () => ({ useToast: () => ({ add: toastAdd }) }))

import { saleApi } from '@/features/POS/sales/api/sale.api'
import RefundDetailSlideover from '../RefundDetailSlideover.vue'

const getRefund = vi.mocked(saleApi.getRefund)
const patchDeductions = vi.mocked(saleApi.updateRefundDeductions)
const patchDestination = vi.mocked(saleApi.updateRefundDestination)

const USlideover = {
  name: 'USlideover',
  props: ['open'],
  emits: ['update:open', 'close:prevent'],
  template: '<div v-if="open" data-testid="slideover"><slot name="content" /></div>',
}


function mountPanel(fallback: RefundView | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(RefundDetailSlideover, {
    attachTo: document.body,
    props: {
      open: true,
      refundId: REFUND_ID,
      fallback,
      'onUpdate:open': (value: boolean) => void wrapper.setProps({ open: value }),
    },
    global: {
      plugins: [[VueQueryPlugin, { queryClient: client }]],
      stubs: { USlideover, Slideover: USlideover },
    },
  })
  return wrapper
}

const byTestId = (wrapper: ReturnType<typeof mountPanel>, id: string) => wrapper.find(`[data-testid="${id}"]`)
const storeCreditRadio = (wrapper: ReturnType<typeof mountPanel>) =>
  wrapper.findAll('[role="radio"]').find((radio) => radio.text().includes('Saldo a favor'))!


/** «Diferencias (T4)» 3: the payout refund exactly as the backend answers it (§5.1 + history). */
function payoutRefund(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return refundDetail({
    version: 1,
    origin: 'STORE_CREDIT_PAYOUT',
    status: 'PENDING',
    grossCents: 50000,
    deductions: [],
    netCents: 50000,
    settledCents: 0,
    remainingCents: 50000,
    canceledVia: null,
    cancelReason: null,
    sale: null,
    saleId: null,
    customer: { id: 'c1d2e3f4-0000-4000-8000-000000000001', name: 'Juan Pérez', phone: '55 **** 9901' },
    destination: { type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: 'BBVA MEXICO', clabeLast4: '7899' },
    originalMethods: [],
    settledAt: null,
    settlements: [],
    method: 'transfer',
    amountCents: 50000,
    outstandingCents: 50000,
    reason: 'OTHER',
    history: [
      {
        at: '2026-12-10T18:02:11.000Z',
        byUser: { id: 'u1', name: 'Laura' },
        action: 'CREATED',
        reason: 'El cliente pidió su dinero',
        before: null,
        after: { grossCents: 50000, netCents: 50000, destination: { type: 'BANK_TRANSFER', clabeLast4: '7899' } },
      },
    ],
    ...patch,
  })
}

describe('RefundDetailSlideover — store credit payout refund', () => {
  beforeEach(() => {
    getRefund.mockReset()
    patchDeductions.mockReset()
    patchDestination.mockReset()
    toastAdd.mockReset()
    getRefund.mockResolvedValue(payoutRefund() as never)
    auth.grants = new Set(['read:SaleRefund', 'update:SaleRefund', 'update:RefundDeduction'])
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reads «Pase de saldo a favor» with no folio and says it is the origin', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).toContain('Pase de saldo a favor · Juan Pérez')
    expect(byTestId(wrapper, 'refund-origin').text()).toBe('Origen: Pase de saldo a favor')
    expect(wrapper.text()).not.toContain('Venta sin folio')
  })

  it('offers no «Editar deducciones» (REFUND_DEDUCTIONS_NOT_APPLICABLE)', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(byTestId(wrapper, 'edit-deductions').exists()).toBe(false)
  })

  it('«Cambiar destino» offers another account only, never «Saldo a favor» (REFUND_DESTINATION_NOT_ALLOWED)', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await byTestId(wrapper, 'change-destination').trigger('click')
    expect(storeCreditRadio(wrapper)).toBeUndefined()
    expect(byTestId(wrapper, 'destination-clabe').exists()).toBe(true)
  })

  it('still registers payments like any refund', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(byTestId(wrapper, 'register-settlement').exists()).toBe(true)
  })

  it('maps REFUND_DESTINATION_NOT_ALLOWED and REFUND_DEDUCTIONS_NOT_APPLICABLE if the server answers them', async () => {
    const { mapRefundError } = await import('../../utils/refundErrors')
    expect(mapRefundError(apiError(422, { statusCode: 422, error: 'REFUND_DESTINATION_NOT_ALLOWED' })).message).toBe(
      'Un pase de saldo a favor no puede volver al saldo desde aquí. Para devolverlo, ajusta el saldo del cliente.',
    )
    expect(mapRefundError(apiError(422, { statusCode: 422, error: 'REFUND_DEDUCTIONS_NOT_APPLICABLE' })).message).toBe(
      'Un pase de saldo a favor no lleva deducciones.',
    )
  })
})

describe('RefundDetailSlideover — STORE_CREDIT destination (T4)', () => {
  beforeEach(() => {
    getRefund.mockReset()
    patchDestination.mockReset()
    toastAdd.mockReset()
    getRefund.mockResolvedValue(refundDetail() as never)
    auth.grants = new Set(['read:SaleRefund', 'update:SaleRefund'])
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('credits what was pending at once: «Se abonaron $399.00 al saldo a favor de Juan Pérez»; the refund is SETTLED', async () => {
    patchDestination.mockResolvedValue(
      newRefund({ version: 4, status: 'SETTLED', destination: { type: 'STORE_CREDIT' }, settledCents: 79900, remainingCents: 0, outstandingCents: 0, settledAt: '2026-12-12T09:00:00.000Z' }) as never,
    )
    const wrapper = mountPanel()
    await flushPromises()
    await byTestId(wrapper, 'change-destination').trigger('click')
    await storeCreditRadio(wrapper).trigger('click')
    await byTestId(wrapper, 'destination-reason').setValue('Prefiere saldo a favor')
    await byTestId(wrapper, 'save-destination').trigger('click')
    await flushPromises()
    expect(patchDestination.mock.calls[0]![1]).toEqual({ expectedVersion: 3, reason: 'Prefiere saldo a favor', destination: { type: 'STORE_CREDIT' } })
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Se abonaron $399.00 al saldo a favor de Juan Pérez', color: 'success' }),
    )
  })

  // Verify note 2: the PATCH answer is SETTLED and the panel shows it at once, before the refetch lands.
  it('renders the SETTLED answer: «Pagado», nothing pending, no «Registrar pago» nor «Cambiar destino»', async () => {
    // The refetch after the save never lands here: what shows is the PATCH answer itself.
    getRefund.mockReset()
    getRefund.mockResolvedValueOnce(refundDetail() as never).mockReturnValue(new Promise(() => {}) as never)
    patchDestination.mockResolvedValue(
      newRefund({ version: 4, status: 'SETTLED', destination: { type: 'STORE_CREDIT' }, settledCents: 79900, remainingCents: 0, outstandingCents: 0, settledAt: '2026-12-12T09:00:00.000Z' }) as never,
    )
    const wrapper = mountPanel()
    await flushPromises()
    expect(byTestId(wrapper, 'register-settlement').exists()).toBe(true)
    await byTestId(wrapper, 'change-destination').trigger('click')
    await storeCreditRadio(wrapper).trigger('click')
    await byTestId(wrapper, 'destination-reason').setValue('Prefiere saldo a favor')
    await byTestId(wrapper, 'save-destination').trigger('click')
    await flushPromises()
    expect(wrapper.get('.refund-settle__facts').text()).toContain('Pagado')
    expect(wrapper.get('.refund-settle__facts').text()).not.toContain('Parcial')
    expect(byTestId(wrapper, 'refund-summary').text()).toMatch(/Pendiente\s*\$0\.00/)
    expect(byTestId(wrapper, 'refund-destination').text()).toContain('Saldo a favor')
    expect(byTestId(wrapper, 'register-settlement').exists()).toBe(false)
    expect(byTestId(wrapper, 'change-destination').exists()).toBe(false)
  })

  it('history shows STORE_CREDITED with its amount (T4 after shape)', async () => {
    getRefund.mockResolvedValue(
      refundDetail({
        history: [
          {
            at: '2026-12-12T09:00:00.000Z',
            byUser: { id: 'u1', name: 'Laura' },
            action: 'STORE_CREDITED',
            reason: null,
            before: null,
            after: { amountCents: 39900, movement: 'REFUND_CREDIT', movementId: 'm-1', balanceAfterCents: 52400 },
          },
        ],
      }) as never,
    )
    const wrapper = mountPanel()
    await flushPromises()
    expect(byTestId(wrapper, 'refund-history').text()).toContain('Abonado a saldo a favor $399.00')
  })

  it('STORE_CREDIT_CUSTOMER_REQUIRED from the server stays in place', async () => {
    patchDestination.mockRejectedValueOnce(apiError(422, { statusCode: 422, error: 'STORE_CREDIT_CUSTOMER_REQUIRED' }))
    const wrapper = mountPanel()
    await flushPromises()
    await byTestId(wrapper, 'change-destination').trigger('click')
    await storeCreditRadio(wrapper).trigger('click')
    await byTestId(wrapper, 'destination-reason').setValue('Prefiere saldo a favor')
    await byTestId(wrapper, 'save-destination').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Para abonar a saldo a favor, la venta necesita un cliente.')
  })
})
