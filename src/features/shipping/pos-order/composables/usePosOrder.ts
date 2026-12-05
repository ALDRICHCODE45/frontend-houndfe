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
// Slice 3 (handoff 36): draft reads carry the `order` block. A server selection
// is restored as it is (rate, insurance, manager adjustment) and NOT quoted
// again while the quote inputs stay the same: a new quote would reset the
// manager's adjustment, and the `shq_…` token of the old quote is not returned,
// so it cannot be re-selected either. Any input change, «Volver a cotizar», an
// insurance change or an expired quote leaves the restored selection and quotes.
// The charge itself is SalesView's (shared payment sheet, POST /sales/drafts/:id/charge);
// this controller says when the order can be charged (`canCharge`) and recovers
// from the order charge errors (`recoverFromCharge`).

import { computed, reactive, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { customerApi } from '@/features/POS/customers/api/customer.api'
import type { UpdateCustomerAddressPayload } from '@/features/POS/customers/interfaces/customer.types'
import type { Sale } from '@/features/POS/sales/interfaces/sale.types'
import { posOrderApi } from '../api/posOrder.api'
import {
  OWN_ROUTE_OPTION_ID,
  type ChargeAdjustment,
  type ChargePresetTarget,
  type ChargeResponse,
  type DeliveryMethod,
  type FulfillmentResponse,
  type InsuranceChoice,
  type OrderContact,
  type OwnRouteQuote,
  type PackageDimensions,
  type PickupLocation,
  type QuoteOption,
  type QuoteRequest,
  type SelectionPayload,
  type SelectionResponse,
  type SetFulfillmentPayload,
  type ShippingQuote,
} from '../interfaces/pos-order.types'
import {
  ORDER_CHARGE_REQUOTE_CODES,
  orderErrorMessage,
  packagingFieldsText,
  packagingMissingItems,
  type OrderApiError,
  readOrderError,
  REQUOTE_CODES,
} from '../utils/posOrderErrors'
import { optionPurchaseBlockReason, todayIso } from '../utils/posOrderFormat'
import { checkInsuranceRfc, INSURANCE_RFC_MESSAGES, type InsuranceRfcStatus } from '../utils/insuranceRfc'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { readShippingSupport } from '../utils/shippingSupport'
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

/** The selection the server already holds (draft `order.shipping`), shown without a quote. */
interface RestoredSelection {
  selection: SelectionResponse
  option: QuoteOption | null
  ownRoute: OwnRouteQuote | null
  /** Quote inputs when it was restored: any change leaves it and quotes again. */
  signature: string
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
  restored: RestoredSelection | null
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
    restored: null,
  }
}

const isDelivery = (method: DeliveryMethod | null | undefined): method is 'CARRIER' | 'OWN_ROUTE' =>
  method === 'CARRIER' || method === 'OWN_ROUTE'

/** The method the server holds for the draft (slice 3 `order` block, else the slice-2 field). */
const serverMethodOf = (sale: Sale | null | undefined): DeliveryMethod | null =>
  sale?.order?.deliveryMethod ?? sale?.deliveryMethod ?? null

/** Handoff 36 §5: `totalCents` includes the shipping charge; the products line is `merchandiseTotalCents`. */
const merchandiseOf = (sale: Sale | null | undefined): number | null =>
  sale?.merchandiseTotalCents ?? null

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
    pickupBy: sale.order?.pickupBy ?? null,
    shippingAddressId: method === 'STORE_PICKUP' ? null : sale.order?.shippingAddressId ?? address?.id ?? null,
    destination: address
      ? { zipCode: address.zipCode, state: address.state, municipality: address.municipality, neighborhood: address.neighborhood }
      : null,
    zoneStatus: null,
    allowedMethods: [],
    shipping: null,
  }
}

/**
 * The server selection of an order draft as the controller shows it, or `null`
 * when there is none, it is for another method, or its quote already expired.
 */
function selectionFromDraft(sale: Sale, method: DeliveryMethod | null): Omit<RestoredSelection, 'signature'> | null {
  const shipping = sale.order?.shipping
  if (!shipping || !isDelivery(method) || sale.order?.deliveryMethod !== method) return null
  const expiresAt = Date.parse(shipping.quoteExpiresAt)
  if (!Number.isNaN(expiresAt) && expiresAt <= Date.now()) return null
  const isOwnRoute = shipping.selectedOptionId === OWN_ROUTE_OPTION_ID
  if (isOwnRoute !== (method === 'OWN_ROUTE')) return null
  const insured = shipping.insuranceChargedToCustomer !== null
  const insuranceCharged = shipping.insuranceChargedToCustomer === true ? shipping.insuranceCostCents ?? 0 : 0
  // `computedChargeCents` includes insurance charged to the customer; the option charge excludes it.
  const customerChargeCents = Math.max(0, shipping.computedChargeCents - insuranceCharged)
  const merchandise = merchandiseOf(sale) ?? Math.max(0, (sale.totalCents ?? 0) - (sale.shippingChargeCents ?? 0))
  // Handoff 41 §3: the selected option's support snapshot, only when the read carries the key.
  const support = 'support' in shipping ? { support: readShippingSupport(shipping.support) } : {}
  return {
    selection: {
      saleId: sale.id,
      quoteId: shipping.quoteId,
      deliveryMethod: method,
      selectedOptionId: isOwnRoute ? null : shipping.selectedOptionId,
      insurance: insured
        ? { enabled: true, chargeToCustomer: shipping.insuranceChargedToCustomer === true, costCents: shipping.insuranceCostCents }
        : null,
      merchandiseTotalCents: merchandise,
      shippingChargeComputedCents: shipping.computedChargeCents,
      shippingChargeCents: shipping.chargeCents,
      totalCents: merchandise + shipping.chargeCents,
      ...presetAdjustmentOf(shipping),
    },
    option: isOwnRoute
      ? null
      : {
          optionId: shipping.selectedOptionId,
          provider: shipping.provider ?? '',
          carrier: shipping.carrier ?? '',
          service: shipping.service ?? '',
          etaDays: shipping.etaDays,
          costCents: shipping.costCents,
          insuranceCostCents: shipping.insuranceCostCents,
          creditCents: shipping.creditCents,
          customerChargeCents,
          pickup: { available: false, requiredAtPurchase: false },
          recommended: false,
          ...support,
        },
    ownRoute: isOwnRoute
      ? { costCents: shipping.costCents, creditCents: shipping.creditCents, customerChargeCents, ...support }
      : null,
  }
}

/**
 * The selection after a charge adjustment. The adjustment never changes the quote nor the option,
 * but the backend answers it without `quoteId` (its charge view gets `null`) and with insurance
 * `costCents: null`: without the quote id the option no longer matches the current quote and the
 * rate looks unselected (ODD shipping-support-policy L18). The selection identity and the known
 * insurance cost are kept; the charge, totals and adjustment are the backend's.
 *
 * A no-op (`unchanged: true`, handoff 41 §4) comes without `adjustment` and wrote nothing: the
 * adjustment already in force stays, so its «Cobro ajustado por gerente · …» label does not vanish.
 * Except for «Volver al predeterminado» (`DEFAULT`, `clearsAdjustment`): its purpose is to clear the
 * adjustment and its label, so an answer without `adjustment` clears it whether `unchanged` is
 * true or false.
 */
function mergeChargeAnswer(
  previous: SelectionResponse | null,
  response: ChargeResponse,
  clearsAdjustment = false,
): SelectionResponse {
  const { unchanged, ...answer } = response
  if (!previous) return { ...answer, quoteId: answer.quoteId ?? '' }
  const insurance =
    answer.insurance && answer.insurance.costCents == null && previous.insurance?.costCents != null
      ? { ...answer.insurance, costCents: previous.insurance.costCents }
      : answer.insurance
  const kept =
    unchanged === true && !clearsAdjustment && !answer.adjustment && previous.adjustment ? { adjustment: previous.adjustment } : {}
  return {
    ...answer,
    ...kept,
    quoteId: answer.quoteId ?? previous.quoteId,
    deliveryMethod: previous.deliveryMethod,
    selectedOptionId: previous.selectedOptionId,
    insurance,
  }
}

/** The preset of the manager adjustment still in force on a reopened order, so its label shows. */
function presetAdjustmentOf(shipping: NonNullable<NonNullable<Sale['order']>['shipping']>): { adjustment?: ChargeAdjustment } {
  if (shipping.chargeCents === shipping.computedChargeCents) return {}
  const last = [...(shipping.adjustments ?? [])].reverse().find((row) => row.kind === 'CHARGE')
  if (!last?.preset) return {}
  return {
    adjustment: {
      previousCents: last.previousCents ?? shipping.computedChargeCents,
      newCents: last.newCents ?? shipping.chargeCents,
      computedCents: shipping.computedChargeCents,
      reason: last.reason,
      userId: last.userId,
      preset: last.preset,
      value: last.value ?? null,
    },
  }
}

export interface UsePosOrderOptions {
  draft: MaybeRefOrGetter<Sale | null>
  /** The draft changed on the server (address copied, method cleared): reread the drafts. */
  onDraftChanged?: () => void
  debounceMs?: number
  /**
   * Audit ENVIOS-03: who has the RFC the insurance policy needs. Defaults to reading the shipping
   * origin and the sale's customer (`checkInsuranceRfc`); injectable for tests.
   */
  checkInsuranceRfc?: (customerId: string | null) => Promise<InsuranceRfcStatus>
}

const PICKUP_PAST_ERROR = 'Esa fecha ya pasó. Elige hoy o un día futuro.'
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Why a typed pickup date cannot be saved: `incomplete` (still typing / absurd year) or `past`. */
function pickupDateProblem(date: string): 'incomplete' | 'past' | null {
  const match = ISO_DATE.exec(date)
  if (!match) return 'incomplete'
  const year = Number(match[1])
  const today = todayIso()
  if (year < Number(today.slice(0, 4)) - 1 || year > Number(today.slice(0, 4)) + 5) return 'incomplete'
  return date < today ? 'past' : null
}

/** The active sucursal, or '' when there is no Pinia/session (isolated mounts skip the RFC check). */
function safeTenantId(): string {
  try {
    return useAuthStore().currentTenantId ?? ''
  } catch {
    return ''
  }
}

export function usePosOrder(options: UsePosOrderOptions) {
  const draft = computed(() => toValue(options.draft))
  const draftId = computed(() => draft.value?.id ?? null)
  const notifyDraftChanged = () => options.onDraftChanged?.()
  const rfcCheck = options.checkInsuranceRfc ?? ((customerId: string | null) => checkInsuranceRfc(safeTenantId(), customerId))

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
  /** The last adjustment was a no-op (`unchanged: true`): nothing was written. */
  const chargeUnchangedNotice = ref<string | null>(null)
  /** Why the last order charge sent the cashier back to the rate (expired / stale quote…). */
  const chargeNotice = ref<string | null>(null)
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
    chargeUnchangedNotice.value = null
    chargeNotice.value = null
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
      // Handoff 48 §6: «Reparto propio» quotes with `ownRouteOnly`, so switching the method re-quotes.
      ownRouteOnly: current.method === 'OWN_ROUTE',
    })
  })

  // ── Restored server selection (slice 3) ────────────────────────────────────
  const restoredActive = computed(() => {
    const current = session.value
    const restored = current?.restored
    return (
      !!current
      && !!restored
      && restored.signature === signature.value
      && restored.selection.deliveryMethod === current.method
    )
  })
  const restored = computed(() => (restoredActive.value ? session.value!.restored : null))

  function releaseRestored() {
    if (session.value?.restored) session.value.restored = null
  }

  /** Shows the server selection of the draft (rate, insurance, manager adjustment) without quoting. */
  function applyRestore(current: OrderSession, sale: Sale) {
    const found = selectionFromDraft(sale, current.method)
    if (!found) {
      current.restored = null
      return
    }
    const shipping = sale.order!.shipping!
    if (found.option) lastChosen = { provider: found.option.provider, carrier: found.option.carrier, service: found.option.service }
    if (shipping.insuranceChargedToCustomer !== null) {
      current.insurance = { enabled: true, chargeToCustomer: shipping.insuranceChargedToCustomer, touched: true }
      const merchandise = found.selection.merchandiseTotalCents
      if (current.declaredValueCents == null && merchandise >= DECLARED_VALUE_MIN_CENTS && merchandise <= DECLARED_VALUE_MAX_CENTS) {
        current.declaredValueCents = merchandise
      }
    }
    current.restored = { ...found, signature: '' }
    // After the insurance state above: the declared value is a quote input.
    current.restored.signature = signature.value
  }

  const quoteEnabled = computed(() => {
    const current = session.value
    return (
      !!current
      && isDelivery(current.method)
      && isDelivery(current.fulfillment?.deliveryMethod)
      && !methodPending.value
      && !restoredActive.value
    )
  })

  function quoteRequest(): QuoteRequest {
    const current = session.value
    const body: QuoteRequest = {}
    // Handoff 48 §6 (ENVIOS-18): the own route is priced from the zone alone — no package data,
    // no origin, no providers.
    if (current?.method === 'OWN_ROUTE') body.ownRouteOnly = true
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
    releaseRestored()
    quoteApi.requote()
    return true
  }

  /** «Volver a cotizar» / «Reintentar»: the cashier asks, so the automatic count starts over. */
  function requote() {
    cashierActed()
    chargeNotice.value = null
    releaseRestored()
    quoteApi.requote()
  }

  // Leaving the restored selection (an input changed) drops it for good: coming
  // back to the same inputs must not show it again over a newer selection.
  watch(
    () => [draftId.value, restoredActive.value] as const,
    ([id, now], previous) => {
      if (previous && previous[0] === id && previous[1] && !now) releaseRestored()
    },
  )

  // ── Session lifecycle ───────────────────────────────────────────────────────

  watch(
    () => [draftId.value, serverMethodOf(draft.value)] as const,
    ([id, serverMethod], previous) => {
      const switched = !!previous && previous[0] !== id
      if (switched) resetTransient()
      const sale = draft.value
      if (!id || !sale) return
      // A draft the server already holds as an order opens in order mode from its
      // own state; a PUT here would clear the selection and the manager's adjustment.
      if (serverMethod && !sessions.has(id) && !dismissed.has(id)) {
        const opened = newSession(serverMethod)
        opened.fulfillment = fulfillmentFromDraft(sale, serverMethod)
        opened.pickupBy = sale.order?.pickupBy ?? null
        sessions.set(id, opened)
        applyRestore(sessions.get(id)!, sale)
      } else if (switched && sessions.has(id)) {
        // Back on this tab: the local selection was dropped, the server one is shown again.
        applyRestore(sessions.get(id)!, sale)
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
    if (current.fulfillment || current.method || serverMethodOf(draft.value)) {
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
      // A real change clears the previous selection and charge on the server.
      current.restored = null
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
    // Audit ENVIOS-10: only a complete, plausible date from today on is saved (the field sent
    // «0002-12-01» while typing and the backend accepted past dates).
    if (date) {
      const problem = pickupDateProblem(date)
      if (problem) {
        if (problem === 'past') methodError.value = PICKUP_PAST_ERROR
        return
      }
    }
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
    // The rates of the old address no longer apply: choose again from the
    // recommended one of the new quote (handoff 36 §6, a corrected address is a change).
    lastChosen = null
    selection.value = null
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
      // The draft total and its `order` block changed: keep the drafts in step.
      notifyDraftChanged()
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

  /**
   * The option to preselect: the cashier's last carrier/service, else the recommended, else the
   * cheapest — among the options the POS can buy a label for. Envíos Perros «Económica con
   * Recolección» (pickup required at purchase, L17/L18) is never preselected.
   */
  function preferredOption(quote: ShippingQuote): QuoteOption | null {
    const purchasable = quote.options.filter((o) => !optionPurchaseBlockReason(o))
    const wanted = lastChosen
    const same = wanted
      ? purchasable.find((o) => o.provider === wanted.provider && o.carrier === wanted.carrier && o.service === wanted.service)
      : undefined
    const cheapest = purchasable.reduce<QuoteOption | null>((best, o) => (best === null || o.costCents < best.costCents ? o : best), null)
    return same ?? purchasable.find((o) => o.recommended) ?? cheapest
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
    if (!quote || !option || optionPurchaseBlockReason(option)) return
    cashierActed()
    chargeNotice.value = null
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
    // ENVIOS-03: never charge an insurance whose label could not be bought (no RFC anywhere).
    let rfcWarning: string | null = null
    if (enabled) {
      const customerId = draft.value?.customer?.id ?? null
      const status = await rfcCheck(customerId)
      if (session.value !== current) return
      if (status === 'none') {
        current.insurance.enabled = false
        insuranceError.value = INSURANCE_RFC_MESSAGES.none
        insuranceErrorOptionId = null
        return
      }
      if (status === 'customer-unknown') rfcWarning = INSURANCE_RFC_MESSAGES.customerUnknown
    }
    current.insurance.enabled = enabled
    current.insurance.touched = true
    insuranceError.value = rfcWarning
    insuranceErrorOptionId = null
    if (enabled && current.declaredValueCents == null) {
      const merchandise = merchandiseCents.value
      if (merchandise >= DECLARED_VALUE_MIN_CENTS && merchandise <= DECLARED_VALUE_MAX_CENTS) {
        // A new declared value changes the quote inputs: the re-quote preselects with insurance.
        current.declaredValueCents = merchandise
      } else {
        insuranceError.value = DECLARED_VALUE_RANGE_ERROR
      }
      return
    }
    // A restored selection has no quote token to select on again: quote, then preselect with insurance.
    if (restoredActive.value) {
      releaseRestored()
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
    if (!current.insurance.enabled) return
    if (restoredActive.value) {
      releaseRestored()
      return
    }
    await reselectCurrent()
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

  /**
   * Manager adjustment: a manual charge (`chargeCents`) or a server-side preset (handoff 41 §4).
   * The screen previews a preset; what shows afterwards is always the backend's answer.
   */
  async function adjustCharge(target: number | ChargePresetTarget, reason: string): Promise<boolean> {
    const id = draftId.value
    if (!id) return false
    cashierActed()
    chargePending.value = true
    chargeError.value = null
    chargeUnchangedNotice.value = null
    const trimmed = reason.trim()
    try {
      const response = await posOrderApi.adjustCharge(
        id,
        typeof target === 'number' ? { chargeCents: target, reason: trimmed } : { ...target, reason: trimmed },
      )
      const clearsAdjustment = typeof target !== 'number' && target.preset === 'DEFAULT'
      // A restored selection stays restored (same quote); otherwise it is the current one.
      if (restoredActive.value && session.value?.restored) {
        session.value.restored.selection = mergeChargeAnswer(session.value.restored.selection, response, clearsAdjustment)
      } else {
        selection.value = mergeChargeAnswer(selection.value, response, clearsAdjustment)
      }
      if (response.unchanged === true) {
        // Nothing was written: no draft reread, never a retry (money path).
        chargeUnchangedNotice.value = `El cobro ya era ${formatCentsMXN(response.shippingChargeCents)}; sin cambios.`
        return true
      }
      notifyDraftChanged()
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

  /** The selection shown: the restored server one, else the last one written in this screen. */
  const currentSelection = computed<SelectionResponse | null>(() => restored.value?.selection ?? selection.value)

  const selectedOptionId = computed(() => {
    if (restored.value) return restored.value.option?.optionId ?? null
    if (pendingOptionId.value) return pendingOptionId.value
    const current = selection.value
    if (!current || current.quoteId !== quoteApi.quote.value?.quoteId) return null
    return current.selectedOptionId
  })

  const selectedOption = computed(() => {
    if (restored.value) return restored.value.option
    return quoteApi.quote.value?.options.find((o) => o.optionId === selectedOptionId.value) ?? null
  })

  const ownRoute = computed<OwnRouteQuote | null>(() =>
    restored.value ? restored.value.ownRoute : quoteApi.quote.value?.ownRoute ?? null,
  )

  const hasCurrentSelection = computed(() => {
    if (restoredActive.value) return true
    const quote = quoteApi.quote.value
    return !!quote && selection.value?.quoteId === quote.quoteId && selection.value.deliveryMethod === session.value?.method
  })

  const merchandiseCents = computed(
    () => merchandiseOf(draft.value) ?? selection.value?.merchandiseTotalCents ?? draft.value?.totalCents ?? 0,
  )
  const shippingChargeCents = computed(() =>
    isDelivery(session.value?.method) && hasCurrentSelection.value ? currentSelection.value!.shippingChargeCents : 0,
  )
  /** Handoff 36 §1: what the charge collects = merchandise + shipping charge. */
  const totalCents = computed(() => merchandiseCents.value + shippingChargeCents.value)
  /**
   * A manager fixed the charge: it differs from the policy charge, or a saved adjustment is in force
   * even when it lands on the policy value (the label stays: a person set it). «Volver al
   * predeterminado» (DEFAULT) is the manager undoing it.
   */
  const isChargeAdjusted = computed(() => {
    const current = currentSelection.value
    if (!current) return false
    if (current.shippingChargeCents !== current.shippingChargeComputedCents) return true
    return !!current.adjustment && current.adjustment.preset !== 'DEFAULT'
  })

  const quoteErrorMessage = computed(() =>
    quoteApi.error.value ? orderErrorMessage(quoteApi.error.value, 'quote') : null,
  )

  /**
   * Audit ENVIOS-02: a quote blocked by products without weight/dimensions names them and the ways
   * out (capture them in Productos, or a manager's «Cambiar paquete»), instead of a generic line.
   */
  function quoteBlocker(error: OrderApiError | null): string {
    const missing = packagingMissingItems(error)
    // Handoff 48 §6: the own route never waits for package data (ownRouteOnly), so only paquetería
    // can still be blocked by it.
    if (session.value?.method === 'CARRIER' && error?.code === 'PACKAGING_DATA_MISSING' && missing.length) {
      const names = missing.map((item) => `«${item.name}» (${packagingFieldsText(item.missing)})`).join('; ')
      return `Faltan peso o medidas en ${names}: captúralos en Productos o pide a un gerente «Cambiar paquete».`
    }
    return 'Resuelve el problema de la cotización.'
  }

  /**
   * Handoff 48 §6 (ENVIOS-02): a quote that priced the own route but skipped the carriers says why
   * (products without weight/dimensions, or no box fits) — only while paquetería is chosen.
   */
  const carrierBlockedMessage = computed<string | null>(() => {
    if (session.value?.method !== 'CARRIER') return null
    const blocked = quoteApi.quote.value?.carrierBlocked
    if (!blocked) return null
    const items = Array.isArray(blocked.details?.items) ? blocked.details!.items! : []
    if (blocked.code === 'PACKAGING_DATA_MISSING' && items.length) {
      const names = items.map((item) => `«${item.name}» (${packagingFieldsText(item.missing)})`).join('; ')
      return `Paquetería no disponible: faltan peso o medidas en ${names}. Usa «Reparto propio», captúralos en Productos o pide a un gerente «Cambiar paquete».`
    }
    if (blocked.code === 'NO_SHIPPING_BOX_FITS') {
      return 'Paquetería no disponible: ninguna caja configurada alcanza para estos productos. Usa «Reparto propio» o pide a un gerente «Cambiar paquete».'
    }
    return 'Paquetería no disponible para este pedido. Usa «Reparto propio».'
  })

  const pending = computed<string[]>(() => {
    const current = session.value
    if (!current) return []
    const sale = draft.value
    const items: string[] = []
    if (!sale?.customer) items.push('Asigna un cliente al pedido.')
    if (!sale?.items.length) items.push('Agrega productos al pedido.')
    if (!current.method) return [...items, 'Elige cómo se entrega el pedido.']
    if (current.method === 'STORE_PICKUP') return items
    if (quoteApi.status.value === 'error') return [...items, quoteBlocker(quoteApi.error.value)]
    if (!hasCurrentSelection.value) {
      if (carrierBlockedMessage.value) return [...items, carrierBlockedMessage.value]
      return [...items, current.method === 'CARRIER' ? 'Elige una tarifa de envío.' : 'Espera el cargo del reparto propio.']
    }
    // The selection on screen belongs to the quote being replaced.
    if (quoteApi.status.value === 'loading') return [...items, 'Espera la cotización actualizada.']
    return items
  })

  /** «Cobrar pedido»: nothing pending and nothing being written. */
  const canCharge = computed(
    () =>
      active.value
      && pending.value.length === 0
      && !methodPending.value
      && !selectionPending.value
      && !chargePending.value
      && !addressPending.value
      && !exitPending.value,
  )

  // ── Order charge (slice 3) ──────────────────────────────────────────────────

  /**
   * After an order charge error: shows why, and for a missing / expired / stale
   * selection quotes again and selects again before the next charge. An expired
   * quote keeps the chosen carrier; a stale one (lines, address, package changed)
   * or a missing one starts from the recommended rate.
   */
  function recoverFromCharge(code: string, message: string | null) {
    chargeNotice.value = message
    const current = session.value
    if (!ORDER_CHARGE_REQUOTE_CODES.has(code) || !current || !isDelivery(current.method)) return
    if (code !== 'SHIPPING_QUOTE_EXPIRED') lastChosen = null
    cashierActed()
    releaseRestored()
    selection.value = null
    quoteApi.requote()
  }

  /** The draft was charged (it is a confirmed sale now): leave order mode like a confirmed counter sale. */
  function forget(saleId: string) {
    sessions.delete(saleId)
    dismissed.add(saleId)
    if (saleId === draftId.value) {
      quoteApi.reset()
      resetTransient()
    }
  }

  const contact = computed<OrderContact | null>(() => (session.value ? draft.value?.order?.contact ?? null : null))
  const pickupLocation = computed<PickupLocation | null>(() =>
    session.value?.method === 'STORE_PICKUP' ? draft.value?.order?.pickupLocation ?? null : null,
  )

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
    carrierBlockedMessage,
    quotedAt: quoteApi.quotedAt,
    selection: currentSelection,
    /** A server selection is shown without a quote (reopened order). */
    restored: restoredActive,
    ownRoute,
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
    chargeUnchangedNotice,
    canCharge,
    chargeNotice,
    contact,
    pickupLocation,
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
    recoverFromCharge,
    forget,
  })
}

export type PosOrderController = ReturnType<typeof usePosOrder>
