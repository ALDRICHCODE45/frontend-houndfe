// posOrder.api.ts — «Pasar a pedido» routes on a sale draft (backend handoff 35
// §2–§5). Fulfillment, quote and selection need `update:Sale` (and the draft
// owner, unless the caller holds `update:ShippingCharge`); the charge
// adjustment needs `update:ShippingCharge`. Responses are returned as sent.

import { http } from '@/core/shared/api/http'
import type {
  AdjustChargePayload,
  ChargeResponse,
  FulfillmentResponse,
  QuoteRequest,
  SelectionPayload,
  SelectionResponse,
  SetFulfillmentPayload,
  ShippingQuote,
} from '../interfaces/pos-order.types'
import { readShippingSupport } from '../utils/shippingSupport'

/** Handoff 41 §1–§2: reads `support` leniently where it is sent; an older payload stays as it is. */
function withSupport<T>(block: T): T {
  if (block === null || typeof block !== 'object' || !('support' in block)) return block
  return { ...block, support: readShippingSupport((block as { support: unknown }).support) }
}

function readQuote(data: ShippingQuote): ShippingQuote {
  if (data === null || typeof data !== 'object') return data
  const quote = { ...data }
  if (quote.ownRoute) quote.ownRoute = withSupport(quote.ownRoute)
  if (Array.isArray(quote.options)) quote.options = quote.options.map(withSupport)
  return quote
}

/** Sets the delivery method (and address / pickup date). Clears any previous selection and charge. */
async function setFulfillment(saleId: string, payload: SetFulfillmentPayload): Promise<FulfillmentResponse> {
  const { data } = await http.put<FulfillmentResponse>(`/sales/${saleId}/fulfillment`, payload)
  return data
}

/** Back to a counter sale (204): method, selection and charge cleared; the address stays. */
async function clearFulfillment(saleId: string): Promise<void> {
  await http.delete(`/sales/${saleId}/fulfillment`)
}

/**
 * Quotes the draft as it is now. Pass the `AbortSignal` of the latest request:
 * aborting makes the backend stop every provider call (nothing is stored).
 */
async function quote(saleId: string, body: QuoteRequest, signal?: AbortSignal): Promise<ShippingQuote> {
  const { data } = await http.post<ShippingQuote>(`/sales/${saleId}/shipping-quotes`, body, { signal })
  return readQuote(data)
}

/** Writes the chosen option (or the own route) and the customer charge. No re-quote. */
async function select(saleId: string, payload: SelectionPayload): Promise<SelectionResponse> {
  const { data } = await http.put<SelectionResponse>(`/sales/${saleId}/shipping-selection`, payload)
  return data
}

/**
 * Manager adjustment of the shipping charge, audited with the reason: a manual `chargeCents` or a
 * server-side preset `{ preset, value? }` (handoff 41 §4), never both.
 */
async function adjustCharge(saleId: string, payload: AdjustChargePayload): Promise<ChargeResponse> {
  const { data } = await http.put<ChargeResponse>(`/sales/${saleId}/shipping-charge`, payload)
  return data
}

export const posOrderApi = { setFulfillment, clearFulfillment, quote, select, adjustCharge }
