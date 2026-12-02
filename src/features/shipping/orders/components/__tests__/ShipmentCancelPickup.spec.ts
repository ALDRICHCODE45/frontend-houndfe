// T7 (S4, S9, S11; risk 1): «Cancelar guía» with refund, «Pedir recolección», their states in the
// label panel, and the T6 polish of the panel. Composables are mocked at their boundary; their key
// rules have their own specs (useShipmentCancel / usePickupRequest).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { CalendarDate } from '@internationalized/date'
import { nextTick } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import ShipmentCancelDialog from '../ShipmentCancelDialog.vue'
import PickupRequestDialog from '../PickupRequestDialog.vue'
import OrderShipmentPanel from '../OrderShipmentPanel.vue'
import SaleOrderBlock from '../SaleOrderBlock.vue'

vi.useFakeTimers({ toFake: ['Date'] })

const cancelState = vi.hoisted(() => ({ pending: { value: false }, uncertain: { value: false }, heldReason: { value: null as string | null } }))
const cancelApi = vi.hoisted(() => ({ cancel: vi.fn(), retry: vi.fn() }))
vi.mock('../../composables/useShipmentCancel', async () => {
  const { ref, computed } = await import('vue')
  const pending = ref(false)
  const uncertain = ref(false)
  const heldReason = ref<string | null>(null)
  cancelState.pending = pending
  cancelState.uncertain = uncertain
  cancelState.heldReason = heldReason
  return {
    useShipmentCancel: () => ({
      ...cancelApi,
      isPending: computed(() => pending.value),
      uncertain: computed(() => uncertain.value),
      heldReason: computed(() => heldReason.value),
    }),
  }
})
const pickupState = vi.hoisted(() => ({ pending: { value: false }, uncertain: { value: false } }))
const pickupApi = vi.hoisted(() => ({ request: vi.fn(), retry: vi.fn() }))
vi.mock('../../composables/usePickupRequest', async () => {
  const { ref, computed } = await import('vue')
  const pending = ref(false)
  const uncertain = ref(false)
  pickupState.pending = pending
  pickupState.uncertain = uncertain
  return {
    usePickupRequest: () => ({ ...pickupApi, isPending: computed(() => pending.value), uncertain: computed(() => uncertain.value), held: computed(() => null) }),
  }
})
const tracking = vi.hoisted(() => ({ refresh: vi.fn(), seconds: { value: 0 } }))
vi.mock('../../composables/useTrackingRefresh', async () => {
  const { ref } = await import('vue')
  const seconds = ref(0)
  tracking.seconds = seconds
  return {
    useTrackingRefresh: () => ({
      refresh: tracking.refresh,
      secondsLeft: () => seconds.value,
      cooldownText: () => (seconds.value > 0 ? `Podrás actualizar en ${seconds.value} s` : null),
      isRefreshing: () => false,
      refreshedAt: () => null,
    }),
  }
})
vi.mock('../../composables/useShipmentDocuments', async () => {
  const { ref } = await import('vue')
  return { useShipmentDocuments: () => ({ downloadLabel: vi.fn(), downloadPolicy: vi.fn(), downloading: ref(null) }) }
})
vi.mock('@/features/shipping/pos-order/composables/usePosOrderPermissions', async () => {
  const { computed } = await import('vue')
  return {
    usePosOrderPermissions: () => ({
      canUseOrders: computed(() => false),
      canAdjustCharge: computed(() => false),
      canReadShipment: computed(() => true),
      canEditCustomerAddress: computed(() => false),
      canCreateShipment: computed(() => false),
      canManageShipment: computed(() => false),
    }),
  }
})
// T9: the LABEL_PENDING sale refresh is covered in useShipmentActions.spec / SaleOrderBlock.spec.
vi.mock('../../composables/useLabelPendingRefresh', () => ({ useLabelPendingRefresh: () => {} }))
vi.mock('@nuxt/ui/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nuxt/ui/composables/useToast')>()),
  useToast: () => ({ add: vi.fn() }),
}))

const q = <T extends HTMLElement = HTMLElement>(testId: string) => document.body.querySelector<T>(`[data-testid="${testId}"]`)
const text = () => document.body.textContent ?? ''
async function click(testId: string) {
  q<HTMLButtonElement>(testId)!.click()
  await flushPromises()
}
async function type(testId: string, value: string) {
  const input = q<HTMLInputElement>(testId)!
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

const purchased = {
  id: 'shp-1', saleId: 'sale-1', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Express', trackingNumber: '0010000000112720015435',
  trackingUrl: null, status: 'PURCHASED', labelFormat: 'thermal_4x6', labelAvailable: true, quotedCostCents: 17680, costCents: 15000,
  insurance: null, failure: null, reconciliation: null, lastEvent: { status: 'PURCHASED', description: 'Guía generada', occurredAt: '2026-12-01T18:30:00Z' },
  labelUrl: '/shipments/shp-1/label', insurancePolicyUrl: null, events: [], purchasedAt: '2026-12-01T18:30:00Z', createdAt: '2026-12-01T18:29:00Z',
  pickup: null, refund: null, cancellation: null, lastTrackedAt: null,
}

beforeEach(() => {
  // Wednesday 2 dic 2026, 12:00 in Mexico City.
  vi.setSystemTime(new Date('2026-12-02T18:00:00Z'))
  document.body.innerHTML = ''
  cancelState.pending.value = false
  cancelState.uncertain.value = false
  cancelState.heldReason.value = null
  pickupState.pending.value = false
  pickupState.uncertain.value = false
  tracking.seconds.value = 0
})
afterEach(() => vi.clearAllMocks())

// ─── «Cancelar guía» ────────────────────────────────────────────────────────────

describe('ShipmentCancelDialog', () => {
  function mountDialog(shipment: Record<string, unknown> = purchased) {
    return mountWithUApp(ShipmentCancelDialog, { props: { open: true, saleId: 'sale-1', shipment }, attachTo: document.body })
  }

  it('explains the refund goes to the provider balance (not the customer) and needs a reason', async () => {
    mountDialog()
    await flushPromises()
    expect(text()).toContain('¿Cancelar la guía?')
    expect(text()).toContain('Se devuelven $150.00 al saldo de Envíos Perros (no al cliente)')
    expect(text()).toContain('regresa a «Sin guía»')
    expect(text()).toContain('3 días')
    expect(q<HTMLButtonElement>('cancel-label-confirm')!.disabled).toBe(true)
    await type('cancel-label-reason', 'El cliente cambió la dirección')
    expect(q<HTMLButtonElement>('cancel-label-confirm')!.disabled).toBe(false)
  })

  it('confirming sends the reason; CANCELLED shows the refund status (Envíos Perros stays pending)', async () => {
    cancelApi.cancel.mockResolvedValue({ kind: 'cancelled', shipment: { ...purchased, status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null } } })
    mountDialog()
    await flushPromises()
    await type('cancel-label-reason', 'El cliente cambió la dirección')
    await click('cancel-label-confirm')
    expect(cancelApi.cancel).toHaveBeenCalledWith(expect.objectContaining({ id: 'shp-1' }), 'El cliente cambió la dirección')
    const done = q('cancel-label-done')!.textContent ?? ''
    expect(done).toContain('Guía cancelada')
    expect(done).toContain('Reembolso al saldo de Envíos Perros pendiente')
    expect(done).toContain('periodo de gracia')
    expect(q('cancel-label-confirm')).toBeNull()
  })

  it('202 CANCEL_REQUESTED: «Cancelación en proceso con la paquetería» and no way to send again', async () => {
    cancelApi.cancel.mockResolvedValue({ kind: 'requested', shipment: { ...purchased, provider: 'SKYDROPX', status: 'CANCEL_REQUESTED', refund: { status: 'PENDING', refundedCents: null } } })
    mountDialog({ ...purchased, provider: 'SKYDROPX' })
    await flushPromises()
    await type('cancel-label-reason', 'Motivo válido')
    await click('cancel-label-confirm')
    expect(q('cancel-label-requested')!.textContent).toContain('Cancelación en proceso con la paquetería')
    expect(q('cancel-label-confirm')).toBeNull()
    expect(q('cancel-label-retry')).toBeNull()
  })

  it('an uncertain answer locks the reason and offers only «Reintentar» (same attempt)', async () => {
    cancelApi.cancel.mockImplementation(async () => {
      cancelState.uncertain.value = true
      cancelState.heldReason.value = 'Motivo válido'
      return { kind: 'error', code: 'NETWORK', message: 'No supimos si la cancelación llegó a la paquetería.', uncertain: true, stop: false }
    })
    cancelApi.retry.mockResolvedValue({ kind: 'cancelled', shipment: { ...purchased, status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null } } })
    mountDialog()
    await flushPromises()
    await type('cancel-label-reason', 'Motivo válido')
    await click('cancel-label-confirm')
    expect(q('cancel-label-error')!.textContent).toContain('No supimos')
    expect(q<HTMLTextAreaElement>('cancel-label-reason')!.disabled).toBe(true)
    expect(q('cancel-label-confirm')).toBeNull()
    await click('cancel-label-retry')
    expect(cancelApi.retry).toHaveBeenCalledTimes(1)
  })

  it('disabled while the cancel is in flight', async () => {
    cancelState.pending.value = true
    mountDialog()
    await flushPromises()
    await type('cancel-label-reason', 'Motivo válido')
    expect(q<HTMLButtonElement>('cancel-label-confirm')!.disabled).toBe(true)
  })

  // T8 (EP audit): provider text verbatim under the Spanish summary.
  it('PROVIDER_ERROR with provider text shows it under the summary', async () => {
    cancelApi.cancel.mockResolvedValue({
      kind: 'error', code: 'PROVIDER_ERROR', message: 'Envíos Perros respondió con un error. No se canceló la guía.', providerText: 'Servicio no disponible momentáneamente', uncertain: false, stop: false,
    })
    mountDialog()
    await flushPromises()
    await type('cancel-label-reason', 'Motivo válido')
    await click('cancel-label-confirm')
    expect(q('cancel-label-error')!.textContent).toContain('No se canceló la guía')
    expect(q('cancel-label-provider-text')!.textContent).toContain('Servicio no disponible momentáneamente')
  })

  it('CANCELLED with refund.daysRemaining: «El reembolso llega en ~N días»', async () => {
    cancelApi.cancel.mockResolvedValue({ kind: 'cancelled', shipment: { ...purchased, status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null, daysRemaining: 7 } } })
    mountDialog()
    await flushPromises()
    await type('cancel-label-reason', 'Motivo válido')
    await click('cancel-label-confirm')
    expect(q('cancel-label-done')!.textContent).toContain('El reembolso llega en ~7 días.')
  })

  it('a refusal (SHIPMENT_NOT_CANCELLABLE) shows the message and hides the confirm', async () => {
    cancelApi.cancel.mockResolvedValue({ kind: 'error', code: 'SHIPMENT_NOT_CANCELLABLE', message: 'Envíos Perros rechazó la cancelación: Ya recolectado', uncertain: false, stop: true })
    mountDialog()
    await flushPromises()
    await type('cancel-label-reason', 'Motivo válido')
    await click('cancel-label-confirm')
    expect(q('cancel-label-error')!.textContent).toContain('Ya recolectado')
    expect(q('cancel-label-confirm')).toBeNull()
  })
})

// ─── «Pedir recolección» ────────────────────────────────────────────────────────

describe('PickupRequestDialog', () => {
  function mountDialog(shipment: Record<string, unknown> = purchased, shipping: unknown = null) {
    return mountWithUApp(PickupRequestDialog, { props: { open: true, saleId: 'sale-1', shipment, shipping }, attachTo: document.body })
  }

  /** Picks a day in the system date field (UInputDate; S7 guard forbids a native date input). */
  async function pickDate(wrapper: ReturnType<typeof mountDialog>, iso: string) {
    const [year, month, day] = iso.split('-').map(Number) as [number, number, number]
    wrapper.findComponent({ name: 'InputDate' }).vm.$emit('update:modelValue', new CalendarDate(year, month, day))
    await flushPromises()
  }

  it('Envíos Perros: only the allowed weekdays (day after the label … min(label + 4, today + 3), Mon–Fri) and the rule windows', async () => {
    pickupApi.request.mockResolvedValue({ kind: 'requested', shipment: { ...purchased, status: 'PICKUP_REQUESTED', pickup: { status: 'REQUESTED', date: '2026-12-03', windowFrom: '11:00', windowTo: '16:00', ref: 'F-9' } } })
    mountDialog()
    await flushPromises()
    // Label 1 dic → 2, 3, 4 dic (5 dic is Saturday).
    expect(q('pickup-date-2026-12-02')).toBeTruthy()
    expect(q('pickup-date-2026-12-04')).toBeTruthy()
    expect(q('pickup-date-2026-12-05')).toBeNull()
    expect(q('pickup-date-2026-12-01')).toBeNull()
    expect(text()).toContain('lunes a viernes')
    expect(q<HTMLButtonElement>('pickup-confirm')!.disabled).toBe(true)

    await click('pickup-date-2026-12-03')
    await click('pickup-window-2')
    await click('pickup-confirm')
    expect(pickupApi.request).toHaveBeenCalledWith(expect.objectContaining({ id: 'shp-1' }), { date: '2026-12-03', windowFrom: '13:00', windowTo: '18:00' })
    expect(q('pickup-done')!.textContent).toContain('Recolección pedida: 3 dic, 11:00 a 16:00. Folio F-9.')
  })

  // T8 (EP audit): the requested window must fit one of the rule windows; no free / «Sin preferencia» choice.
  it('offers only the rule windows (11–16, 12–17, 13–18, 14–19), the first preselected', async () => {
    pickupApi.request.mockResolvedValue({ kind: 'requested', shipment: purchased })
    mountDialog()
    await flushPromises()
    expect(q('pickup-window-none')).toBeNull()
    const windows = Array.from(document.body.querySelectorAll('[data-testid^="pickup-window-"]')).map((el) => el.textContent?.trim())
    expect(windows).toEqual(['11:00 a 16:00', '12:00 a 17:00', '13:00 a 18:00', '14:00 a 19:00'])
    expect(q('pickup-window-0')!.getAttribute('aria-checked')).toBe('true')
    await click('pickup-date-2026-12-02')
    await click('pickup-confirm')
    expect(pickupApi.request).toHaveBeenCalledWith(expect.anything(), { date: '2026-12-02', windowFrom: '11:00', windowTo: '16:00' })
  })

  it('Skydropx without rule windows sends only the date (the coverage decides)', async () => {
    pickupApi.request.mockResolvedValue({ kind: 'requested', shipment: purchased })
    const wrapper = mountDialog({ ...purchased, provider: 'SKYDROPX' })
    await flushPromises()
    expect(document.body.querySelector('[data-testid^="pickup-window-"]')).toBeNull()
    await pickDate(wrapper, '2026-12-03')
    await click('pickup-confirm')
    expect(pickupApi.request).toHaveBeenCalledWith(expect.anything(), { date: '2026-12-03' })
  })

  it('label rules available=false after a service with pickup: «El plazo para pedir recolección ya venció», no request button', async () => {
    const expiredRules = { status: null, date: null, windowFrom: null, windowTo: null, ref: null, rules: { available: false, requiredAtPurchase: false, earliestDate: null, latestDate: null, weekdaysOnly: null, windows: null } }
    mountDialog({ ...purchased, carrier: 'Paquetexpress', pickup: expiredRules }, { pickup: { available: true, requiredAtPurchase: false, weekdaysOnly: true, windows: [{ from: '11:00', to: '16:00' }] } })
    await flushPromises()
    expect(q('pickup-expired')!.textContent).toContain('El plazo para pedir recolección ya venció')
    expect(q('pickup-not-available')).toBeNull()
    expect(q('pickup-confirm')).toBeNull()
    expect(q('pickup-close')).toBeTruthy()
  })

  it('the Envíos Perros window passed (earliest > latest): the same expired message', async () => {
    vi.setSystemTime(new Date('2026-12-08T18:00:00Z'))
    mountDialog()
    await flushPromises()
    expect(q('pickup-expired')!.textContent).toContain('El plazo para pedir recolección ya venció')
    expect(q('pickup-confirm')).toBeNull()
  })

  it('J&T / Estafeta (rules available=false, nothing else): no pickup service, no request button', async () => {
    const none = { status: null, date: null, windowFrom: null, windowTo: null, ref: null, rules: { available: false, requiredAtPurchase: false, earliestDate: null, latestDate: null, weekdaysOnly: null, windows: null } }
    mountDialog({ ...purchased, carrier: 'J&T', pickup: none })
    await flushPromises()
    expect(q('pickup-not-available')).toBeTruthy()
    expect(q('pickup-confirm')).toBeNull()
  })

  it('Skydropx: a free date from today on; a past date cannot be sent', async () => {
    const wrapper = mountDialog({ ...purchased, provider: 'SKYDROPX' })
    await flushPromises()
    const field = wrapper.findComponent({ name: 'InputDate' })
    expect(q('pickup-date-input')).toBeTruthy()
    expect(document.body.querySelector('input[type="date"]:not([aria-hidden="true"])')).toBeNull()
    expect(String(field.props('minValue'))).toBe('2026-12-02')
    await pickDate(wrapper, '2026-12-01')
    expect(q<HTMLButtonElement>('pickup-confirm')!.disabled).toBe(true)
    await pickDate(wrapper, '2026-12-03')
    expect(q<HTMLButtonElement>('pickup-confirm')!.disabled).toBe(false)
  })

  it('PICKUP_DATE_OUT_OF_RANGE narrows the choice to the offered dates', async () => {
    pickupApi.request.mockResolvedValue({
      kind: 'error', code: 'PICKUP_DATE_OUT_OF_RANGE', message: 'La paquetería no recoge en esa fecha u horario.', uncertain: false, stop: false,
      range: { earliestDate: '2026-12-04', latestDate: '2026-12-07', windows: [{ from: '09:00', to: '13:00' }] },
    })
    const wrapper = mountDialog({ ...purchased, provider: 'SKYDROPX' })
    await flushPromises()
    await pickDate(wrapper, '2026-12-03')
    await click('pickup-confirm')
    expect(q('pickup-error')!.textContent).toContain('no recoge en esa fecha')
    expect(q('pickup-date-2026-12-04')).toBeTruthy()
    expect(q('pickup-date-2026-12-07')).toBeTruthy()
    expect(text()).toContain('09:00 a 13:00')
  })

  it('202 UNKNOWN: «No pudimos confirmar la recolección; revísala en el panel de {proveedor}» and no new request', async () => {
    pickupApi.request.mockResolvedValue({ kind: 'unknown', shipment: { ...purchased, pickup: { status: 'UNKNOWN', date: '2026-12-03', windowFrom: null, windowTo: null, ref: null } } })
    mountDialog()
    await flushPromises()
    await click('pickup-date-2026-12-03')
    await click('pickup-confirm')
    expect(q('pickup-unknown')!.textContent).toContain('No pudimos confirmar la recolección; revísala en el panel de Envíos Perros.')
    expect(q('pickup-confirm')).toBeNull()
  })

  it('a service without pickup says so and offers nothing to send', async () => {
    mountDialog(purchased, { pickup: { available: false, requiredAtPurchase: false } })
    await flushPromises()
    expect(q('pickup-not-available')).toBeTruthy()
    expect(q('pickup-confirm')).toBeNull()
  })
})

// ─── Label panel states ─────────────────────────────────────────────────────────

describe('OrderShipmentPanel — cancel / pickup / polish', () => {
  function mountPanel(shipment: Record<string, unknown>, actions: string[] = []) {
    return mountWithUApp(OrderShipmentPanel, { props: { shipment, actions, saleId: 'sale-1' } })
  }

  it('«Pedir recolección» and «Cancelar guía» only with their backend actions', async () => {
    const none = mountPanel(purchased, ['reprint_label'])
    expect(none.find('[data-testid="shipment-request-pickup"]').exists()).toBe(false)
    expect(none.find('[data-testid="shipment-cancel-label"]').exists()).toBe(false)

    const both = mountPanel(purchased, ['reprint_label', 'request_pickup', 'cancel_label'])
    await both.get('[data-testid="shipment-request-pickup"]').trigger('click')
    await both.get('[data-testid="shipment-cancel-label"]').trigger('click')
    expect(both.emitted('request-pickup')).toHaveLength(1)
    expect(both.emitted('cancel-label')).toHaveLength(1)
  })

  it('CANCEL_REQUESTED: the progression, the pending refund and «Actualizar rastreo» to confirm it', () => {
    const wrapper = mountPanel(
      { ...purchased, provider: 'SKYDROPX', status: 'CANCEL_REQUESTED', refund: { status: 'PENDING', refundedCents: null }, cancellation: { reason: 'Cliente canceló', userId: 'u', requestedAt: '2026-12-02T17:00:00Z', cancelledAt: null } },
      ['refresh_tracking'],
    )
    const panel = wrapper.get('[data-testid="shipment-cancellation"]').text()
    expect(panel).toContain('Cancelación en proceso con la paquetería')
    expect(panel).toContain('Cliente canceló')
    expect(panel).toContain('Reembolso al saldo de Skydropx pendiente')
    expect(wrapper.find('[data-testid="shipment-refresh-tracking"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="shipment-cancel-label"]').exists()).toBe(false)
  })

  it('CANCELLED: «Guía cancelada» with the refund (REFUNDED amount) and no download', () => {
    const wrapper = mountPanel(
      { ...purchased, provider: 'SKYDROPX', status: 'CANCELLED', labelUrl: null, refund: { status: 'REFUNDED', refundedCents: 15000 }, cancellation: { reason: 'Cambió la dirección', userId: 'u', requestedAt: null, cancelledAt: '2026-12-02T17:00:00Z' } },
      [],
    )
    const panel = wrapper.get('[data-testid="shipment-cancellation"]').text()
    expect(panel).toContain('Guía cancelada')
    expect(panel).toContain('Reembolsado al saldo de Skydropx: $150.00')
    expect(panel).toContain('no al cliente')
    expect(wrapper.find('[data-testid="shipment-download-label"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Cancelada')
  })

  it('pickup REQUESTED and UNKNOWN', () => {
    const requested = mountPanel({ ...purchased, status: 'PICKUP_REQUESTED', pickup: { status: 'REQUESTED', date: '2026-12-03', windowFrom: '11:00', windowTo: '16:00', ref: 'F-1' } })
    expect(requested.get('[data-testid="shipment-pickup"]').text()).toContain('Recolección pedida: 3 dic, 11:00 a 16:00. Folio F-1.')
    const unknown = mountPanel({ ...purchased, pickup: { status: 'UNKNOWN', date: '2026-12-03', windowFrom: null, windowTo: null, ref: null } }, ['request_pickup'])
    expect(unknown.get('[data-testid="shipment-pickup"]').text()).toContain('No pudimos confirmar la recolección; revísala en el panel de Envíos Perros.')
    // A pickup already asked (even uncertain) is never asked again from here.
    expect(unknown.find('[data-testid="shipment-request-pickup"]').exists()).toBe(false)
  })

  it('refund.daysRemaining in the label panel', () => {
    const wrapper = mountPanel({ ...purchased, status: 'CANCELLED', labelUrl: null, refund: { status: 'PENDING', refundedCents: null, daysRemaining: 3 } })
    expect(wrapper.get('[data-testid="shipment-refund"]').text()).toContain('Reembolso al saldo de Envíos Perros pendiente')
    expect(wrapper.get('[data-testid="shipment-cancellation"]').text()).toContain('El reembolso llega en ~3 días.')
  })

  it('label pickup rules closed: no «Pedir recolección»; expired says so', () => {
    const rules = (r: Record<string, unknown>) => ({ ...purchased, pickup: { status: null, date: null, windowFrom: null, windowTo: null, ref: null, rules: r } })
    const expired = mountPanel(rules({ available: true, earliestDate: '2026-12-06', latestDate: '2026-12-05', weekdaysOnly: true, windows: [] }), ['request_pickup'])
    expect(expired.find('[data-testid="shipment-request-pickup"]').exists()).toBe(false)
    expect(expired.get('[data-testid="shipment-pickup-expired"]').text()).toContain('El plazo para pedir recolección ya venció')
    const noService = mountPanel(rules({ available: false, requiredAtPurchase: false, earliestDate: null, latestDate: null, weekdaysOnly: null, windows: null }), ['request_pickup'])
    expect(noService.find('[data-testid="shipment-request-pickup"]').exists()).toBe(false)
    expect(noService.find('[data-testid="shipment-pickup-expired"]').exists()).toBe(false)
    const open = mountPanel(rules({ available: true, earliestDate: '2026-12-03', latestDate: '2026-12-05', weekdaysOnly: true, windows: [] }), ['request_pickup'])
    expect(open.find('[data-testid="shipment-request-pickup"]').exists()).toBe(true)
  })

  it('lastTrackedAt reads «Actualizado hace …»', () => {
    const wrapper = mountPanel({ ...purchased, lastTrackedAt: '2026-12-02T17:30:00Z' }, ['refresh_tracking'])
    expect(wrapper.get('[data-testid="tracking-checked"]').text()).toBe('Actualizado hace 30 min')
  })

  it('«compra iniciada» is shown in Mexico City time', () => {
    const wrapper = mountPanel({ ...purchased, status: 'PURCHASE_UNKNOWN', createdAt: '2026-12-01T19:24:00Z' })
    expect(wrapper.get('[data-testid="order-shipment-unknown-started"]').text()).toContain('compra iniciada 1 dic, 13:24')
  })

  it('the 429 note goes away when the countdown ends', async () => {
    tracking.refresh.mockImplementation(async () => {
      tracking.seconds.value = 30
      return { kind: 'too_soon', retryAfterSeconds: 30, message: 'El rastreo se actualizó hace un momento.' }
    })
    const wrapper = mountPanel(purchased, ['refresh_tracking'])
    await wrapper.get('[data-testid="shipment-refresh-tracking"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="tracking-refresh-status"]').text()).toContain('hace un momento')
    tracking.seconds.value = 0
    await nextTick()
    await nextTick()
    expect(wrapper.find('[data-testid="tracking-refresh-status"]').exists()).toBe(false)
  })
})

// ─── Order block wiring ─────────────────────────────────────────────────────────

describe('SaleOrderBlock — cancel / pickup wiring', () => {
  const carrierOrder = {
    deliveryMethod: 'CARRIER', pickupBy: null, shippingAddressId: 'a', contact: null, pickupLocation: null,
    shipping: { quoteId: 'q', quoteExpiresAt: null, selectedOptionId: 'o', provider: 'ENVIOS_PERROS', carrier: 'Estafeta', service: 'Express', etaDays: 2, costCents: 17680, creditCents: 0, insuranceCostCents: null, insuranceChargedToCustomer: null, declaredValueCents: null, computedChargeCents: 17680, chargeCents: 17680, adjustments: [] },
    shipments: [purchased],
    actions: ['reprint_label', 'refresh_tracking', 'request_pickup', 'cancel_label'],
  }
  const sale = { id: 'sale-1', status: 'CONFIRMED', deliveryStatus: 'PENDING', debtCents: 0, order: carrierOrder }
  const stubs = {
    ShipmentCancelDialog: { props: ['open', 'shipment'], template: '<div data-testid="cancel-dialog-stub" :data-open="String(open)" :data-shipment="shipment && shipment.id" />' },
    PickupRequestDialog: { props: ['open', 'shipment', 'shipping'], template: '<div data-testid="pickup-dialog-stub" :data-open="String(open)" :data-provider="shipping && shipping.provider" />' },
    LabelReprintDialog: { template: '<div />' },
    LabelPurchaseDialog: { template: '<div />' },
    ShipmentReconcileDialog: { template: '<div />' },
    OrderReselectDialog: { template: '<div />' },
  }

  it('the panel buttons open the cancel and pickup dialogs for the current label', async () => {
    const wrapper = mountWithUApp(SaleOrderBlock, { props: { sale }, global: { stubs } })
    await wrapper.get('[data-testid="shipment-cancel-label"]').trigger('click')
    expect(wrapper.get('[data-testid="cancel-dialog-stub"]').attributes('data-open')).toBe('true')
    expect(wrapper.get('[data-testid="cancel-dialog-stub"]').attributes('data-shipment')).toBe('shp-1')
    await wrapper.get('[data-testid="shipment-request-pickup"]').trigger('click')
    expect(wrapper.get('[data-testid="pickup-dialog-stub"]').attributes('data-open')).toBe('true')
    expect(wrapper.get('[data-testid="pickup-dialog-stub"]').attributes('data-provider')).toBe('ENVIOS_PERROS')
  })

  it('the sale read keeps refund.daysRemaining (decoder)', () => {
    const cancelledOrder = { ...carrierOrder, actions: [], shipments: [{ ...purchased, status: 'CANCELLED', labelUrl: null, refund: { status: 'PENDING', refundedCents: null, daysRemaining: 5 } }] }
    const wrapper = mountWithUApp(SaleOrderBlock, { props: { sale: { ...sale, order: cancelledOrder } }, global: { stubs } })
    expect(wrapper.get('[data-testid="shipment-cancellation"]').text()).toContain('El reembolso llega en ~5 días.')
  })

  it('revealCancelLabel() focuses «Cancelar guía» when the backend offers it', async () => {
    const wrapper = mountWithUApp(SaleOrderBlock, { props: { sale }, global: { stubs }, attachTo: document.body })
    const exposed = wrapper.vm as unknown as { revealCancelLabel: () => boolean }
    expect(exposed.revealCancelLabel()).toBe(true)
    await nextTick()
    expect(document.activeElement?.getAttribute('data-testid')).toBe('shipment-cancel-label')

    const without = mountWithUApp(SaleOrderBlock, { props: { sale: { ...sale, order: { ...carrierOrder, actions: [] } } }, global: { stubs } })
    expect((without.vm as unknown as { revealCancelLabel: () => boolean }).revealCancelLabel()).toBe(false)
  })
})
