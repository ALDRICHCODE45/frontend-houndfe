import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { apiError, legacyRow, newRefund, REFUND_ID, refundDetail, t3History } from '../../__tests__/fixtures'
import { toRefundView, type RefundView } from '../../utils/refundView'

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
const reveal = vi.mocked(saleApi.revealRefundBankDetails)

const USlideover = {
  name: 'USlideover',
  props: ['open'],
  emits: ['update:open', 'close:prevent'],
  template: '<div v-if="open" data-testid="slideover"><slot name="content" /></div>',
}

const FULL_CLABE = '012180001234567891'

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

describe('RefundDetailSlideover', () => {
  beforeEach(() => {
    getRefund.mockReset()
    patchDeductions.mockReset()
    patchDestination.mockReset()
    reveal.mockReset()
    toastAdd.mockReset()
    getRefund.mockResolvedValue(refundDetail() as never)
    auth.grants = new Set(['read:SaleRefund'])
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shows gross, deductions with reason, who and when, net, settlements and history', async () => {
    const wrapper = mountPanel()
    await flushPromises()

    const summary = byTestId(wrapper, 'refund-summary').text()
    expect(summary).toContain('$898.00')
    expect(summary).toContain('$799.00')
    expect(summary).toContain('$400.00')
    expect(summary).toContain('$399.00')
    // T2 #4: the policy deduction reads as automatic, per the branch settings.
    expect(byTestId(wrapper, 'deductions-editor').text()).toContain('Automática · Según la configuración de la sucursal')
    expect(byTestId(wrapper, 'refund-settlements').text()).toContain('SPEI 0012345601')
    expect(byTestId(wrapper, 'refund-settlements').text()).toContain('Laura')
    const history = byTestId(wrapper, 'refund-history').text()
    expect(history).toContain('Deducciones cambiadas')
    expect(history).toContain('Se acordó no cobrar el envío')
    expect(wrapper.text()).toContain('WhatsApp')
  })

  it('shows the masked destination and no actions with read only', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(byTestId(wrapper, 'refund-destination').text()).toContain('•••• 7891 · BBVA MEXICO · Juan Pérez López')
    expect(wrapper.text()).not.toContain(FULL_CLABE)
    for (const id of ['reveal-clabe', 'edit-deductions', 'change-destination', 'register-settlement']) {
      expect(byTestId(wrapper, id).exists()).toBe(false)
    }
  })

  describe('«Ver CLABE» (read:RefundBankDetails)', () => {
    it('reveals the full CLABE and hides it again when the panel closes', async () => {
      auth.grants.add('read:RefundBankDetails')
      reveal.mockResolvedValue({ clabe: FULL_CLABE, holderName: 'Juan Pérez López', bankName: 'BBVA MEXICO' })
      const wrapper = mountPanel()
      await flushPromises()

      await byTestId(wrapper, 'reveal-clabe').trigger('click')
      await flushPromises()
      expect(reveal).toHaveBeenCalledWith(REFUND_ID)
      // Read in groups (bank, place, account, check digit); «Copiar» copies the 18 digits.
      expect(byTestId(wrapper, 'revealed-clabe').text()).toContain('012 180 00123456789 1')
      expect(byTestId(wrapper, 'copy-clabe').exists()).toBe(true)

      await wrapper.setProps({ open: false })
      await wrapper.setProps({ open: true })
      await flushPromises()
      expect(wrapper.text()).not.toContain('00123456789')
      expect(byTestId(wrapper, 'revealed-clabe').exists()).toBe(false)
      expect(byTestId(wrapper, 'reveal-clabe').exists()).toBe(true)
    })

    it('is not offered without a BANK_TRANSFER destination', async () => {
      auth.grants.add('read:RefundBankDetails')
      getRefund.mockResolvedValue(refundDetail({ destination: null }) as never)
      const wrapper = mountPanel()
      await flushPromises()
      expect(byTestId(wrapper, 'reveal-clabe').exists()).toBe(false)
      expect(byTestId(wrapper, 'refund-destination').text()).toContain('Sin destino')
    })
  })

  describe('«Editar deducciones»', () => {
    // F3 (§5.4, §10 after L6): the PATCH is gated on update:RefundDeduction alone.
    it('with update:SaleRefund only, there is no «Editar deducciones» and the deductions are view only', async () => {
      auth.grants.add('update:SaleRefund')
      const wrapper = mountPanel()
      await flushPromises()
      expect(byTestId(wrapper, 'edit-deductions').exists()).toBe(false)
      expect(byTestId(wrapper, 'deductions-editor').find('input').exists()).toBe(false)
      // update:SaleRefund still changes the destination and registers payments.
      expect(byTestId(wrapper, 'change-destination').exists()).toBe(true)
    })

    it('with update:RefundDeduction only, edits and PATCHes the deductions (no destination change)', async () => {
      auth.grants.add('update:RefundDeduction')
      patchDeductions.mockResolvedValue(newRefund({ version: 4 }) as never)
      const wrapper = mountPanel()
      await flushPromises()
      expect(byTestId(wrapper, 'change-destination').exists()).toBe(false)
      await byTestId(wrapper, 'edit-deductions').trigger('click')
      await byTestId(wrapper, 'deduction-remove-0').trigger('click')
      await byTestId(wrapper, 'deduction-removed-reason-0').setValue('Recogió en tienda')
      await byTestId(wrapper, 'deductions-reason').setValue('Sin envío')
      await byTestId(wrapper, 'save-deductions').trigger('click')
      await flushPromises()
      expect(patchDeductions).toHaveBeenCalledWith(REFUND_ID, {
        expectedVersion: 3,
        reason: 'Sin envío',
        deductions: [],
        removedDeductions: [{ kind: 'SHIPPING', reason: 'Recogió en tienda' }],
      })
    })

    // F5: another user's edit arrives with the refetch after a VERSION_CONFLICT: keep ours, say so.
    it('a VERSION_CONFLICT that brings other deductions keeps the local edits and offers the server ones', async () => {
      auth.grants.add('update:RefundDeduction')
      patchDeductions.mockRejectedValue(apiError(409, { error: 'VERSION_CONFLICT', details: { currentVersion: 4 } }))
      const wrapper = mountPanel()
      await flushPromises()
      await byTestId(wrapper, 'edit-deductions').trigger('click')
      await byTestId(wrapper, 'deduction-remove-0').trigger('click')
      await byTestId(wrapper, 'deduction-removed-reason-0').setValue('Sin envío')
      await byTestId(wrapper, 'deductions-reason').setValue('Sin envío')
      getRefund.mockResolvedValue(
        refundDetail({
          version: 4,
          deductions: [{ kind: 'MANUAL', amountCents: 1000, percent: null, reason: 'Otro', byUser: { id: 'u9', name: 'Ana' }, at: '2026-12-11T10:00:00.000Z' }],
          netCents: 88800,
          amountCents: 88800,
          remainingCents: 48800,
          outstandingCents: 48800,
        }) as never,
      )
      await byTestId(wrapper, 'save-deductions').trigger('click')
      await flushPromises()

      expect(byTestId(wrapper, 'deductions-server-changed').text()).toContain('Otra persona cambió las deducciones; revisa antes de guardar')
      expect(byTestId(wrapper, 'deduction-removed-reason-0').exists()).toBe(true)
      await byTestId(wrapper, 'deductions-load-server').trigger('click')
      expect(byTestId(wrapper, 'deductions-server-changed').exists()).toBe(false)
      expect(byTestId(wrapper, 'deductions-editor').text()).toContain('Ajuste manual')
    })

    it('with update:SaleRefund and update:RefundDeduction, removes one with a reason and PATCHes with expectedVersion', async () => {
      auth.grants.add('update:SaleRefund').add('update:RefundDeduction')
      patchDeductions.mockResolvedValue(newRefund({ version: 4, deductions: [], netCents: 89800, remainingCents: 49800, outstandingCents: 49800, amountCents: 89800 }) as never)
      const wrapper = mountPanel()
      await flushPromises()
      await byTestId(wrapper, 'edit-deductions').trigger('click')

      await byTestId(wrapper, 'deduction-remove-0').trigger('click')
      await byTestId(wrapper, 'save-deductions').trigger('click')
      expect(patchDeductions).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('Escribe el motivo del cambio.')
      // L3: a removed applied deduction asks its own reason (`removedDeductions[]`).
      expect(wrapper.text()).toContain('Escribe por qué la quitas.')

      await byTestId(wrapper, 'deductions-reason').setValue('Se acordó no cobrar el envío')
      await byTestId(wrapper, 'deduction-removed-reason-0').setValue('El cliente recogió en tienda')
      await byTestId(wrapper, 'save-deductions').trigger('click')
      await flushPromises()
      expect(patchDeductions).toHaveBeenCalledWith(REFUND_ID, {
        expectedVersion: 3,
        reason: 'Se acordó no cobrar el envío',
        deductions: [],
        removedDeductions: [{ kind: 'SHIPPING', reason: 'El cliente recogió en tienda' }],
      })
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Deducciones actualizadas.' }))
    })

    it('a VERSION_CONFLICT refetches and keeps the form open with the edits', async () => {
      auth.grants.add('update:SaleRefund').add('update:RefundDeduction')
      patchDeductions.mockRejectedValue(apiError(409, { error: 'VERSION_CONFLICT', currentVersion: 4 }))
      const wrapper = mountPanel()
      await flushPromises()
      await byTestId(wrapper, 'edit-deductions').trigger('click')
      await byTestId(wrapper, 'deduction-remove-0').trigger('click')
      await byTestId(wrapper, 'deduction-removed-reason-0').setValue('Sin envío')
      await byTestId(wrapper, 'deductions-reason').setValue('Sin envío')
      getRefund.mockResolvedValue(refundDetail({ version: 4 }) as never)
      await byTestId(wrapper, 'save-deductions').trigger('click')
      await flushPromises()

      expect(wrapper.get('[role="alert"]').text()).toContain('Otra persona cambió este reembolso.')
      expect(getRefund).toHaveBeenCalledTimes(2)
      expect(byTestId(wrapper, 'save-deductions').exists()).toBe(true)
      expect((byTestId(wrapper, 'deductions-reason').element as HTMLTextAreaElement).value).toBe('Sin envío')

      patchDeductions.mockResolvedValue(newRefund({ version: 5 }) as never)
      await byTestId(wrapper, 'save-deductions').trigger('click')
      await flushPromises()
      expect(patchDeductions.mock.lastCall![1]).toMatchObject({ expectedVersion: 4 })
    })
  })

  describe('«Cambiar destino»', () => {
    beforeEach(() => {
      auth.grants.add('update:SaleRefund')
    })

    it('validates the CLABE locally before the PATCH, then sends it with expectedVersion', async () => {
      patchDestination.mockResolvedValue(newRefund({ version: 4 }) as never)
      const wrapper = mountPanel()
      await flushPromises()
      await byTestId(wrapper, 'change-destination').trigger('click')

      await byTestId(wrapper, 'destination-clabe').setValue('002180700123456780')
      await byTestId(wrapper, 'destination-holder').setValue('Juan Pérez López')
      await byTestId(wrapper, 'destination-reason').setValue('El cliente mandó otra cuenta')
      await byTestId(wrapper, 'save-destination').trigger('click')
      expect(patchDestination).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('La CLABE no es válida; revisa los 18 dígitos.')

      await byTestId(wrapper, 'destination-clabe').setValue('002180700123456788')
      await byTestId(wrapper, 'save-destination').trigger('click')
      await flushPromises()
      expect(patchDestination).toHaveBeenCalledWith(REFUND_ID, {
        expectedVersion: 3,
        reason: 'El cliente mandó otra cuenta',
        destination: { type: 'BANK_TRANSFER', clabe: '002180700123456788', holderName: 'Juan Pérez López' },
      })
    })

    // T10 / doc 74 «Diferencias (T3)» #10: holder 2–120 checked here; a partially paid refund can
    // still change its destination; the validation 400 and REFUND_ALREADY_SETTLED read in Spanish.
    it('checks the holder 2–120 locally, on a partially paid refund, and reads the server 400 and REFUND_ALREADY_SETTLED', async () => {
      const wrapper = mountPanel()
      await flushPromises()
      expect(byTestId(wrapper, 'change-destination').exists()).toBe(true) // PARTIALLY_SETTLED fixture
      await byTestId(wrapper, 'change-destination').trigger('click')
      await byTestId(wrapper, 'destination-clabe').setValue('002180700123456788')
      await byTestId(wrapper, 'destination-reason').setValue('Otra cuenta')
      await byTestId(wrapper, 'destination-holder').setValue('J')
      await byTestId(wrapper, 'save-destination').trigger('click')
      expect(patchDestination).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('Escribe el nombre del titular (2 a 120 caracteres).')
      await byTestId(wrapper, 'destination-holder').setValue('x'.repeat(121))
      await byTestId(wrapper, 'save-destination').trigger('click')
      expect(patchDestination).not.toHaveBeenCalled()

      await byTestId(wrapper, 'destination-holder').setValue('Juan Pérez López')
      patchDestination.mockRejectedValueOnce(
        apiError(400, { statusCode: 400, error: 'Bad Request', message: [{ property: 'reason', constraints: { maxLength: 'reason must be shorter' } }] }),
      )
      await byTestId(wrapper, 'save-destination').trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('Escribe el motivo del cambio (1 a 500 caracteres).')

      patchDestination.mockRejectedValueOnce(apiError(409, { statusCode: 409, error: 'REFUND_ALREADY_SETTLED', message: 'x', details: {} }))
      await byTestId(wrapper, 'save-destination').trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('Este reembolso ya se pagó completo; ya no se puede cambiar.')
    })

    it('shows the server CLABE_INVALID and STORE_CREDIT_NOT_AVAILABLE in place', async () => {
      patchDestination.mockRejectedValueOnce(apiError(422, { error: 'STORE_CREDIT_NOT_AVAILABLE' }))
      const wrapper = mountPanel()
      await flushPromises()
      await byTestId(wrapper, 'change-destination').trigger('click')
      await storeCreditRadio(wrapper).trigger('click')
      await byTestId(wrapper, 'destination-reason').setValue('Prefiere saldo a favor')
      await byTestId(wrapper, 'save-destination').trigger('click')
      await flushPromises()
      expect(patchDestination.mock.calls[0]![1]).toEqual({
        expectedVersion: 3,
        reason: 'Prefiere saldo a favor',
        destination: { type: 'STORE_CREDIT' },
      })
      expect(wrapper.get('[role="alert"]').text()).toContain('El saldo a favor todavía no está disponible.')
      expect(byTestId(wrapper, 'save-destination').exists()).toBe(true)
    })

    it('STORE_CREDIT needs a customer', async () => {
      getRefund.mockResolvedValue(refundDetail({ customer: null }) as never)
      const wrapper = mountPanel()
      await flushPromises()
      await byTestId(wrapper, 'change-destination').trigger('click')
      expect(storeCreditRadio(wrapper).attributes('aria-disabled')).toBe('true')
      expect(wrapper.text()).toContain('Para abonar a saldo a favor, la venta necesita un cliente.')
    })
  })

  describe('«Registrar pago»', () => {
    it('emits settle with the refund when something is pending', async () => {
      auth.grants.add('update:SaleRefund')
      const wrapper = mountPanel()
      await flushPromises()
      await byTestId(wrapper, 'register-settlement').trigger('click')
      expect(wrapper.emitted('settle')![0]![0]).toMatchObject({ id: REFUND_ID, remainingCents: 39900 })
    })

    it('is not offered on a settled refund, and nothing is editable', async () => {
      auth.grants.add('update:SaleRefund').add('update:RefundDeduction')
      getRefund.mockResolvedValue(
        refundDetail({ status: 'SETTLED', settledCents: 79900, remainingCents: 0, outstandingCents: 0, settledAt: '2026-12-11T10:00:00.000Z' }) as never,
      )
      const wrapper = mountPanel()
      await flushPromises()
      for (const id of ['register-settlement', 'edit-deductions', 'change-destination']) {
        expect(byTestId(wrapper, id).exists()).toBe(false)
      }
    })
  })

  // T9 / doc 74 «Diferencias (T1)» #1 and (T2) #10: before T3 there is no detail endpoint and the
  // /pending row keeps the doc 06 shape, whose `amountCents` is now the NET. Never call it «Pagado».
  it('before T3 (detail 404) shows the /pending row: its amount as «A devolver (neto)», never as paid', async () => {
    getRefund.mockRejectedValue(apiError(404, { statusCode: 404, message: 'Cannot GET /sales/refunds/x' }))
    const row = legacyRow({ id: REFUND_ID, amountCents: 79900, settledCents: 0, outstandingCents: 79900 })
    const wrapper = mountPanel(toRefundView(row as never))
    await flushPromises()
    const summary = byTestId(wrapper, 'refund-summary').text()
    expect(summary).toContain('A devolver (neto)')
    expect(summary).toContain('$799.00')
    expect(summary).not.toContain('Pagado')
    expect(byTestId(wrapper, 'deductions-gross').exists()).toBe(false)
  })

  // T10 / doc 74 «Diferencias (T3)» #8: every history entry type as one Spanish line, with who and when.
  it('shows each T3 history entry in Spanish with who and when', async () => {
    getRefund.mockResolvedValue(refundDetail({ history: t3History() }) as never)
    const wrapper = mountPanel()
    await flushPromises()
    const items = byTestId(wrapper, 'refund-history').findAll('li').map((li) => li.text())
    expect(items).toHaveLength(6)
    expect(items[0]).toContain('Abonado a saldo a favor')
    expect(items[0]).toContain('Sistema')
    expect(items[1]).toContain('Vio la CLABE')
    expect(items[1]).toContain('Laura')
    expect(items[2]).toContain('Pago registrado $400.00 · Transferencia · SPEI 0012345601')
    expect(items[3]).toContain('Destino cambiado: •••• 7891 → •••• 1234')
    expect(items[3]).toContain('El cliente mandó otra cuenta')
    expect(items[4]).toContain('Deducciones cambiadas')
    // Live check T3 #2: the per-item reason of each removed deduction (`after.removed[]`).
    expect(byTestId(wrapper, 'refund-history').get('[data-testid="refund-history-removed"]').text()).toBe('Quitó Envío pagado: Cortesía de envío')
    expect(items[5]).toContain('Creado')
    expect(items.every((text) => /\d{1,2} dic/.test(text))).toBe(true)
    expect(wrapper.text()).not.toMatch(/\d{18}/)
  })

  // Live check T3 #3: at 390 «Ver CLABE» stretched full width while «Cambiar destino» did not. Both
  // share one inline-action class (auto width, 44px target).
  it('«Ver CLABE» and «Cambiar destino» use the same inline action layout', async () => {
    auth.grants = new Set(['read:SaleRefund', 'update:SaleRefund', 'read:RefundBankDetails'])
    const wrapper = mountPanel()
    await flushPromises()
    expect(byTestId(wrapper, 'reveal-clabe').classes()).toContain('refund-detail__inline-action')
    expect(byTestId(wrapper, 'change-destination').classes()).toContain('refund-detail__inline-action')
  })

  it('a missing refund says so', async () => {
    getRefund.mockRejectedValue(apiError(404, { error: 'REFUND_NOT_FOUND' }))
    const wrapper = mountPanel()
    await flushPromises()
    expect(byTestId(wrapper, 'refund-not-found').text()).toContain('No encontramos este reembolso')
  })
})
