// usePosOrder — the «Pasar a pedido» controller of the active sale draft
// (ODD pos-orders-shipping T3, direction B; backend handoff 35 §1–§5).
//
// Order mode is per draft and local until a method is chosen: entering only
// swaps the workspace; the first server call is `PUT /sales/:id/fulfillment`
// (no address on the first call, so the backend picks the draft's address,
// else the customer's oldest). Paquetería / reparto propio quote through
// `useShippingQuote` (L8 rules) and the recommended (cheapest) option is
// preselected with `PUT /sales/:id/shipping-selection`. Choosing another
// option, toggling insurance or adjusting the charge never re-quotes; a
// stale / expired quote does, at most MAX_AUTO_REQUOTES times in a row for
// the same inputs before asking the cashier. «Volver a venta» sends DELETE only
// when the server holds a method. A draft the server already holds as an order
// opens from its own state: no PUT fulfillment until the cashier changes the
// method or the address (a PUT clears the selection and the manager's adjustment).
//
// Charging the order waits for backend slice 3 (422 ORDER_CHARGE_NOT_AVAILABLE):
// this controller never charges.

import { computed, reactive, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { customerApi } from '@/features/POS/customers/api/customer.api'
import type { UpdateCustomerAddressPayload } from '@/features/POS/customers/interfaces/customer.types'
import type { Sale } from '@/features/POS/sales/interfaces/sale.types'
import { posOrderApi } from '../api/posOrder.api'
import type {
  DeliveryMethod,
  FulfillmentResponse,
  InsuranceChoice,
  PackageDimensions,
  QuoteOption,
  QuoteRequest,
  SelectionPayload,
  SelectionResponse,
  SetFulfillmentPayload,
  ShippingQuote,
} from '../interfaces/pos-order.types'
import { orderErrorMessage, readOrderError, REQUOTE_CODES } from '../utils/posOrderErrors'
import { useShippingQuote } from './useShippingQuote'

/** Envíos Perros insurance range (handoff 35 §3): 20–300000 MXN. */
export const DECLARED_VALUE_MIN_CENTS = 2000
export const DECLARED_VALUE_MAX_CENTS = 30000000
/** Automatic re-quotes after a stale / expired / missing quote before the cashier is asked. */
export const MAX_AUTO_REQUOTES = 2
export const REQUOTE_LIMIT_MESSAGE = 'La cotización cambió varias veces. Vuelve a cotizar.'
/** Skydropx insurance is bought after the label (price unknown): not offered in v1 (ODD L14). */
export const INSURANCE_UNAVAILABLE_PROVIDERS: ReadonlySet<string> = new Set(['SKYDROPX'])
export const isInsuranceAvailable = (option: Pick<QuoteOption, 'provider'> | null | undefined): boolean =>
  !option || !INSURANCE_UNAVAILABLE_PROVIDERS.has(option.provider)

const DECLARED_VALUE_RANGE_ERROR = `El valor declarado va de ${formatCentsMXN(DECLARED_VALUE_MIN_CENTS)} a ${formatCentsMXN(DECLARED_VALUE_MAX_CENTS)}.`

const ZONE_REASONS: Record<string, string> = {
  CARRIER_ONLY: 'Zona solo paquetería',
  DENIED: 'Zona sin entrega propia',
  PENDING: 'Sin zona de reparto',
}

interface PackageOverride {
  dimensions: PackageDimensions
  reason: string
}

interface OrderSession {
  method: DeliveryMethod | null
  fulfillment: FulfillmentResponse | null
  pickupBy: string | null
  declaredValueCents: number | null
  insurance: InsuranceChoice & { touched: boolean }
  packageOverride: PackageOverride | null
  /** Methods the backend refused for the current address, with the reason shown on the card. */
  blocked: Partial<Record<DeliveryMethod, string>>
}

function newSession(method: DeliveryMethod | null): OrderSession {
  return {
    method,
    fulfillment: null,
    pickupBy: null,
    declaredValueCents: null,
    insurance: { enabled: false, chargeToCustomer: true, touched: false },
    packageOverride: null,
    blocked: {},
  }
}

const isDelivery = (method: DeliveryMethod | null | undefined): method is 'CARRIER' | 'OWN_ROUTE' =>
  method === 'CARRIER' || method === 'OWN_ROUTE'

/**
 * The fulfillment of a draft the server already holds as an order, read from
 * the draft itself (no PUT). Zone and allowed methods are unknown until the
 * cashier sets a method again; the quote answers for the zone.
 */
function fulfillmentFromDraft(sale: Sale, method: DeliveryMethod): FulfillmentResponse {
  const address = method === 'STORE_PICKUP' ? null : sale.shippingAddress ?? null
  return {
    saleId: sale.id,
    deliveryMethod: method,
    fulfillmentMode: method === 'STORE_PICKUP' ? 'PICKUP' : 'DELIVERY',
    pickupBy: null,
    shippingAddressId: address?.id ?? null,
    destination: address
      ? { zipCode: address.zipCode, state: address.state, municipality: address.municipality, neighborhood: address.neighborhood }
      : null,
    zoneStatus: null,
    allowedMethods: [],
    shipping: null,
  }
}

export interface UsePosOrderOptions {
  draft: MaybeRefOrGetter<Sale | null>
  /** The draft changed on the server (address copied, method cleared): reread the drafts. */
  onDraftChanged?: () => void
  debounceMs?: number
}

export function usePosOrder(options: UsePosOrderOptions) {
  const draft = computed(() => toValue(options.draft))
  const draftId = computed(() => draft.value?.id ?? null)
  const notifyDraftChanged = () => options.onDraftChanged?.()

  const sessions = reactive(new Map<string, OrderSession>())
  /** Drafts the server holds as orders but the cashier sent back to a counter sale in this screen. */
  const dismissed = reactive(new Set<string>())
  const session = computed(() => (draftId.value ? sessions.get(draftId.value) ?? null : null))
  const active = computed(() => session.value !== null)

  // Per-draft transient state (reset when the active draft changes).
  const selection = shallowRef<SelectionResponse | null>(null)
  const pendingOptionId = ref<string | null>(null)
  const pendingMethod = ref<DeliveryMethod | null>(null)
  const methodPending = ref(false)
  const methodError = ref<string | null>(null)
  const selectionPending = ref(false)
  const selectionError = ref<string | null>(null)
  const insuranceError = ref<string | null>(null)
  /** Option the insurance error belongs to (INSURANCE_NOT_AVAILABLE is per option). */
  let insuranceErrorOptionId: string | null = null
  const addressPending = ref(false)
  const addressError = ref<string | null>(null)
  const exitPending = ref(false)
  const exitError = ref<string | null>(null)
  const chargePending = ref(false)
  const chargeError = ref<string | null>(null)
  /** Carrier/service the cashier wants: kept across re-quotes when it is still offered. */
  let lastChosen: Pick<QuoteOption, 'provider' | 'carrier' | 'service'> | null = null
  let selectToken = 0

  function resetTransient() {
    selection.value = null
    pendingOptionId.value = null
    pendingMethod.value = null
    methodError.value = null
    selectionError.value = null
    insuranceError.value = null
    insuranceErrorOptionId = null
    addressError.value = null
    exitError.value = null
    chargeError.value = null
    lastChosen = null
    cashierActed()
  }

  // ── Quote (L8) ─────────────────────────────────────────────────────────────

  const signature = computed(() => {
    const sale = draft.value
    const current = session.value
    if (!sale || !current) return ''
    // Only what the backend signs (409 SHIPPING_QUOTE_STALE): net lines, address,
    // declared value and package. Never the draft total or a charge: they move
    // when shipping is added and would re-quote for nothing.
    const lines = sale.items
      .map((item) =>
        [item.productId, item.variantId, item.quantity, item.unitPriceCents, item.subtotalCents ?? null, item.discountAmountCents ?? null].join('|'),
      )
      .sort()
    return JSON.stringify({
      lines,
      // A draft-level discount changes the net line prices.
      discountCents: sale.discountCents ?? null,
      addressId: current.fulfillment?.shippingAddressId ?? null,
      destination: current.fulfillment?.destination ?? null,
      declared: current.declaredValueCents,
      pkg: current.packageOverride,
    })
  })

  const quoteEnabled = computed(() => {
    const current = session.value
    return (
      !!current
      && isDelivery(current.method)
      && isDelivery(current.fulfillment?.deliveryMethod)
      && !methodPending.value
    )
  })

  function quoteRequest(): QuoteRequest {
    const current = session.value
    const body: QuoteRequest = {}
    if (current?.declaredValueCents != null) body.declaredValueCents = current.declaredValueCents
    if (current?.packageOverride) {
      body.packageOverride = { ...current.packageOverride.dimensions }
      body.packageOverrideReason = current.packageOverride.reason
    }
    return body
  }

  const quoteApi = useShippingQuote({
    saleId: draftId,
    enabled: quoteEnabled,
    signature,
    request: quoteRequest,
    debounceMs: options.debounceMs,
  })

  // ── Automatic re-quote cap ──────────────────────────────────────────────────
  // A stale / expired / missing quote re-quotes on its own, but a backend that
  // keeps answering STALE must not loop: after MAX_AUTO_REQUOTES in a row for the
  // same inputs the cashier re-quotes by hand. The count starts over when the
  // inputs change or the cashier acts.
  let autoRequotes = 0
  let autoRequoteSignature: string | null = null
  const requoteLimitSignature = ref<string | null>(null)
  const requoteLimitReached = computed(
    () => requoteLimitSignature.value !== null && requoteLimitSignature.value === signature.value,
  )

  function cashierActed() {
    autoRequotes = 0
    autoRequoteSignature = null
    requoteLimitSignature.value = null
  }

  /** Re-quotes after a stale quote; `false` when the cap is reached and the cashier must act. */
  function autoRequote(): boolean {
    const current = signature.value
    if (autoRequoteSignature !== current) {
      autoRequoteSignature = current
      autoRequotes = 0
    }
    if (autoRequotes >= MAX_AUTO_REQUOTES) {
      requoteLimitSignature.value = current
      return false
    }
    autoRequotes += 1
    quoteApi.requote()
    return true
  }

  /** «Volver a cotizar» / «Reintentar»: the cashier asks, so the automatic count starts over. */
  function requote() {
    cashierActed()
    quoteApi.requote()
  }

  // ── Session lifecycle ───────────────────────────────────────────────────────

  watch(
    () => [draftId.value, draft.value?.deliveryMethod ?? null] as const,
    ([id, serverMethod], previous) => {
      if (previous && previous[0] !== id) resetTransient()
      // A draft the server already holds as an order opens in order mode from its
      // own state; a PUT here would clear the selection and the manager's adjustment.
      if (id && serverMethod && !sessions.has(id) && !dismissed.has(id)) {
        const opened = newSession(serverMethod)
        opened.fulfillment = fulfillmentFromDraft(draft.value!, serverMethod)
        sessions.set(id, opened)
      }
    },
    { immediate: true },
  )

  function enter() {
    const id = draftId.value
    if (!id) return
    dismissed.delete(id)
    if (!sessions.has(id)) sessions.set(id, newSession(draft.value?.deliveryMethod ?? null))
    exitError.value = null
  }

  async function exit() {
    const id = draftId.value
    const current = session.value
    if (!id || !current) return
    exitError.value = null
    if (current.fulfillment || current.method || draft.value?.deliveryMethod) {
      exitPending.value = true
      try {
        await posOrderApi.clearFulfillment(id)
      } catch (err) {
        exitError.value = orderErrorMessage(readOrderError(err), 'fulfillment')
        return
      } finally {
        exitPending.value = false
      }
      notifyDraftChanged()
    }
    sessions.delete(id)
    dismissed.add(id)
    quoteApi.reset()
    resetTransient()
  }

  // ── Method and address ──────────────────────────────────────────────────────

  async function putFulfillment(payload: SetFulfillmentPayload): Promise<boolean> {
    const id = draftId.value
    const current = session.value
    if (!id || !current) return false
    try {
      const response = await posOrderApi.setFulfillment(id, payload)
      current.fulfillment = response
      current.method = response.deliveryMethod
      current.pickupBy = response.pickupBy ?? current.pickupBy
      delete current.blocked[response.deliveryMethod]
      // Every call clears the previous selection and charge on the server.
      selection.value = null
      notifyDraftChanged()
      return true
    } catch (err) {
      const parsed = readOrderError(err)
      if (parsed.code === 'DELIVERY_METHOD_NOT_ALLOWED') {
        const zone = typeof parsed.details?.zoneStatus === 'string' ? parsed.details.zoneStatus : ''
        current.blocked[payload.method] = ZONE_REASONS[zone] ?? 'No disponible para esta dirección'
      }
      throw parsed
    }
  }

  async function setMethod(method: DeliveryMethod) {
    const current = session.value
    if (!current || methodPending.value) return
    cashierActed()
    methodPending.value = true
    pendingMethod.value = method
    methodError.value = null
    const payload: SetFulfillmentPayload = { method }
    if (method === 'STORE_PICKUP' && current.pickupBy) payload.pickupBy = current.pickupBy
    try {
      await putFulfillment(payload)
    } catch (err) {
      methodError.value = orderErrorMessage(err as ReturnType<typeof readOrderError>, 'fulfillment')
    } finally {
      methodPending.value = false
      pendingMethod.value = null
    }
  }

  async function setPickupBy(date: string | null) {
    const current = session.value
    if (!current) return
    current.pickupBy = date || null
    if (current.method !== 'STORE_PICKUP') return
    methodPending.value = true
    methodError.value = null
    const payload: SetFulfillmentPayload = { method: 'STORE_PICKUP' }
    if (current.pickupBy) payload.pickupBy = current.pickupBy
    try {
      await putFulfillment(payload)
    } catch (err) {
      methodError.value = orderErrorMessage(err as ReturnType<typeof readOrderError>, 'fulfillment')
    } finally {
      methodPending.value = false
    }
  }

  async function setAddress(shippingAddressId: string) {
    const current = session.value
    if (!current) return
    cashierActed()
    addressPending.value = true
    addressError.value = null
    const method: DeliveryMethod = isDelivery(current.method) ? current.method : 'CARRIER'
    try {
      await putFulfillment({ method, shippingAddressId })
    } catch (err) {
      addressError.value = orderErrorMessage(err as ReturnType<typeof readOrderError>, 'fulfillment')
    } finally {
      addressPending.value = false
    }
  }

  /**
   * Fixes the customer's address (for example the Sepomex colonia an Envíos
   * Perros quote did not recognize) and sets it on the order again: the draft
   * keeps a copy of the address, so only setting it again refreshes the copy.
   */
  async function correctAddress(patch: UpdateCustomerAddressPayload) {
    const customerId = draft.value?.customer?.id
    const addressId = session.value?.fulfillment?.shippingAddressId ?? draft.value?.shippingAddress?.id ?? null
    if (!customerId || !addressId) {
      addressError.value = 'Esta dirección ya no está en el cliente: elige otra.'
      return
    }
    addressPending.value = true
    addressError.value = null
    try {
      await customerApi.updateAddress(customerId, addressId, patch)
    } catch {
      addressError.value = 'No pudimos guardar la dirección del cliente. Intenta de nuevo.'
      addressPending.value = false
      return
    }
    addressPending.value = false
    await setAddress(addressId)
  }

  function correctNeighborhood(neighborhood: string) {
    return correctAddress({ neighborhood })
  }

  function isMethodAllowed(method: DeliveryMethod): boolean {
    const current = session.value
    if (!current) return true
    if (current.blocked[method]) return false
    const fulfillment = current.fulfillment
    if (fulfillment && fulfillment.fulfillmentMode === 'DELIVERY' && fulfillment.allowedMethods?.length) {
      return fulfillment.allowedMethods.includes(method)
    }
    return true
  }

  function methodBlockedReason(method: DeliveryMethod): string | null {
    const current = session.value
    if (!current || isMethodAllowed(method)) return null
    if (current.blocked[method]) return current.blocked[method]!
    const zone = typeof current.fulfillment?.zoneStatus === 'string' ? current.fulfillment.zoneStatus : ''
    return ZONE_REASONS[zone] ?? 'No disponible para esta dirección'
  }

  // ── Selection ───────────────────────────────────────────────────────────────

  function insurancePayload(option: QuoteOption, manual: boolean): InsuranceChoice | null {
    const current = session.value
    if (!current || !current.insurance.touched) return null
    // Skydropx never insures in v1 (L14); the cashier's choice stays for the other rates.
    // An automatic preselection only asks insurance where the option prices it;
    // a cashier's own choice is sent as is and the backend answers.
    const enabled =
      current.insurance.enabled && isInsuranceAvailable(option) && (manual || option.insuranceCostCents != null)
    return { enabled, chargeToCustomer: current.insurance.chargeToCustomer }
  }

  async function writeSelection(payload: SelectionPayload): Promise<boolean> {
    const id = draftId.value
    if (!id) return false
    const token = ++selectToken
    selectionPending.value = true
    selectionError.value = null
    try {
      const response = await posOrderApi.select(id, payload)
      if (token !== selectToken) return false
      selection.value = response
      insuranceError.value = null
      insuranceErrorOptionId = null
      return true
    } catch (err) {
      if (token !== selectToken) return false
      const parsed = readOrderError(err)
      if (parsed.code && REQUOTE_CODES.has(parsed.code)) {
        autoRequote()
      } else if (parsed.code === 'INSURANCE_NOT_AVAILABLE') {
        // Only this rate cannot be insured: keep the cashier's choice for the others.
        insuranceErrorOptionId = 'optionId' in payload ? payload.optionId : null
        insuranceError.value = orderErrorMessage(parsed, 'selection')
      } else if (parsed.code === 'DECLARED_VALUE_REQUIRED') {
        if (session.value) session.value.insurance.enabled = false
        insuranceErrorOptionId = null
        insuranceError.value = orderErrorMessage(parsed, 'selection')
      } else {
        selectionError.value = orderErrorMessage(parsed, 'selection')
      }
      return false
    } finally {
      if (token === selectToken) {
        selectionPending.value = false
        pendingOptionId.value = null
      }
    }
  }

  function preferredOption(quote: ShippingQuote): QuoteOption | null {
    const wanted = lastChosen
    const same = wanted
      ? quote.options.find((o) => o.provider === wanted.provider && o.carrier === wanted.carrier && o.service === wanted.service)
      : undefined
    return same ?? quote.options.find((o) => o.recommended) ?? quote.options[0] ?? null
  }

  async function autoSelect() {
    const quote = quoteApi.quote.value
    const method = session.value?.method ?? null
    if (!quote || !isDelivery(method)) return
    if (selection.value?.quoteId === quote.quoteId && selection.value.deliveryMethod === method) return
    if (method === 'OWN_ROUTE') {
      if (quote.ownRoute) await writeSelection({ quoteId: quote.quoteId, ownRoute: true })
      return
    }
    const option = preferredOption(quote)
    if (!option) return
    await writeSelection({ quoteId: quote.quoteId, optionId: option.optionId, insurance: insurancePayload(option, false) })
  }

  watch(
    () => [quoteApi.quote.value, session.value?.method ?? null, session.value?.fulfillment ?? null] as const,
    () => void autoSelect(),
  )

  async function selectOption(optionId: string) {
    const quote = quoteApi.quote.value
    const option = quote?.options.find((o) => o.optionId === optionId)
    if (!quote || !option) return
    cashierActed()
    if (insuranceErrorOptionId && insuranceErrorOptionId !== optionId) {
      insuranceError.value = null
      insuranceErrorOptionId = null
    }
    lastChosen = { provider: option.provider, carrier: option.carrier, service: option.service }
    pendingOptionId.value = optionId
    await writeSelection({ quoteId: quote.quoteId, optionId, insurance: insurancePayload(option, true) })
  }

  const quoteIsCurrent = computed(() => quoteApi.status.value === 'ready' && quoteApi.quote.value !== null)

  async function reselectCurrent() {
    const quote = quoteApi.quote.value
    const optionId = selection.value?.quoteId === quote?.quoteId ? selection.value?.selectedOptionId : null
    const option = quote?.options.find((o) => o.optionId === optionId)
    if (!quote || !option || !quoteIsCurrent.value) return
    await writeSelection({ quoteId: quote.quoteId, optionId: option.optionId, insurance: insurancePayload(option, true) })
  }

  // ── Insurance (owner Q5) ────────────────────────────────────────────────────

  function setDeclaredValue(cents: number | null): string | null {
    const current = session.value
    if (!current) return null
    if (cents == null) {
      if (current.insurance.enabled) return 'Escribe el valor declarado para poder asegurar el envío.'
      current.declaredValueCents = null
      return null
    }
    if (cents < DECLARED_VALUE_MIN_CENTS || cents > DECLARED_VALUE_MAX_CENTS) return DECLARED_VALUE_RANGE_ERROR
    current.declaredValueCents = cents
    return null
  }

  async function setInsuranceEnabled(enabled: boolean) {
    const current = session.value
    if (!current) return
    cashierActed()
    current.insurance.enabled = enabled
    current.insurance.touched = true
    insuranceError.value = null
    insuranceErrorOptionId = null
    if (enabled && current.declaredValueCents == null) {
      const merchandise = draft.value?.totalCents ?? 0
      if (merchandise >= DECLARED_VALUE_MIN_CENTS && merchandise <= DECLARED_VALUE_MAX_CENTS) {
        // A new declared value changes the quote inputs: the re-quote preselects with insurance.
        current.declaredValueCents = merchandise
      } else {
        insuranceError.value = DECLARED_VALUE_RANGE_ERROR
      }
      return
    }
    await reselectCurrent()
  }

  async function setInsuranceChargeToCustomer(chargeToCustomer: boolean) {
    const current = session.value
    if (!current) return
    cashierActed()
    current.insurance.chargeToCustomer = chargeToCustomer
    current.insurance.touched = true
    if (current.insurance.enabled) await reselectCurrent()
  }

  // ── Package override and charge adjustment (update:ShippingCharge) ──────────

  function setPackageOverride(dimensions: PackageDimensions, reason: string) {
    const current = session.value
    if (!current) return
    current.packageOverride = { dimensions: { ...dimensions }, reason: reason.trim() }
  }

  function clearPackageOverride() {
    if (session.value) session.value.packageOverride = null
  }

  async function adjustCharge(chargeCents: number, reason: string): Promise<boolean> {
    const id = draftId.value
    if (!id) return false
    cashierActed()
    chargePending.value = true
    chargeError.value = null
    try {
      selection.value = await posOrderApi.adjustCharge(id, { chargeCents, reason: reason.trim() })
      return true
    } catch (err) {
      const parsed = readOrderError(err)
      const requoted = parsed.code && REQUOTE_CODES.has(parsed.code) ? autoRequote() : true
      chargeError.value = requoted ? orderErrorMessage(parsed, 'charge') : REQUOTE_LIMIT_MESSAGE
      return false
    } finally {
      chargePending.value = false
    }
  }

  // ── Derived ─────────────────────────────────────────────────────────────────

  const method = computed<DeliveryMethod | null>(() => pendingMethod.value ?? session.value?.method ?? null)

  const selectedOptionId = computed(() => {
    if (pendingOptionId.value) return pendingOptionId.value
    const current = selection.value
    if (!current || current.quoteId !== quoteApi.quote.value?.quoteId) return null
    return current.selectedOptionId
  })

  const selectedOption = computed(
    () => quoteApi.quote.value?.options.find((o) => o.optionId === selectedOptionId.value) ?? null,
  )

  const hasCurrentSelection = computed(() => {
    const quote = quoteApi.quote.value
    return !!quote && selection.value?.quoteId === quote.quoteId && selection.value.deliveryMethod === session.value?.method
  })

  const merchandiseCents = computed(
    () => selection.value?.merchandiseTotalCents ?? draft.value?.totalCents ?? 0,
  )
  const shippingChargeCents = computed(() =>
    isDelivery(session.value?.method) && hasCurrentSelection.value ? selection.value!.shippingChargeCents : 0,
  )
  const totalCents = computed(() =>
    isDelivery(session.value?.method) && hasCurrentSelection.value ? selection.value!.totalCents : merchandiseCents.value,
  )
  const isChargeAdjusted = computed(
    () => !!selection.value && selection.value.shippingChargeCents !== selection.value.shippingChargeComputedCents,
  )

  const quoteErrorMessage = computed(() =>
    quoteApi.error.value ? orderErrorMessage(quoteApi.error.value, 'quote') : null,
  )

  const pending = computed<string[]>(() => {
    const current = session.value
    if (!current) return []
    if (!current.method) return ['Elige cómo se entrega el pedido.']
    if (current.method === 'STORE_PICKUP') return []
    if (quoteApi.status.value === 'error') return ['Resuelve el problema de la cotización.']
    if (!hasCurrentSelection.value) {
      return [current.method === 'CARRIER' ? 'Elige una tarifa de envío.' : 'Espera el cargo del reparto propio.']
    }
    return []
  })

  return reactive({
    active,
    saleId: draftId,
    method,
    fulfillment: computed(() => session.value?.fulfillment ?? null),
    methodPending,
    methodError,
    pickupBy: computed(() => session.value?.pickupBy ?? null),
    quote: quoteApi.quote,
    quoteStatus: quoteApi.status,
    isQuoteUpdating: quoteApi.isUpdating,
    quoteError: quoteApi.error,
    quoteErrorMessage,
    quotedAt: quoteApi.quotedAt,
    selection,
    selectedOptionId,
    selectedOption,
    selectionPending,
    selectionError,
    requoteLimitMessage: computed(() => (requoteLimitReached.value ? REQUOTE_LIMIT_MESSAGE : null)),
    insurance: computed<InsuranceChoice>(() => ({
      enabled: session.value?.insurance.enabled ?? false,
      chargeToCustomer: session.value?.insurance.chargeToCustomer ?? true,
    })),
    declaredValueCents: computed(() => session.value?.declaredValueCents ?? null),
    insuranceError,
    packageOverride: computed(() => session.value?.packageOverride ?? null),
    isChargeAdjusted,
    merchandiseCents,
    shippingChargeCents,
    totalCents,
    pending,
    addressPending,
    addressError,
    exitPending,
    exitError,
    chargePending,
    chargeError,
    isMethodAllowed,
    methodBlockedReason,
    enter,
    exit,
    setMethod,
    setPickupBy,
    setAddress,
    correctNeighborhood,
    correctAddress,
    requote,
    selectOption,
    setInsuranceEnabled,
    setInsuranceChargeToCustomer,
    setDeclaredValue,
    setPackageOverride,
    clearPackageOverride,
    adjustCharge,
  })
}

export type PosOrderController = ReturnType<typeof usePosOrder>
