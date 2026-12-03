// shipments.api.ts — carrier labels (backend handoff 37) and their tracking refresh (handoff 38). Buying needs `create:Shipment` and an
// `Idempotency-Key` owned by the caller (one per purchase attempt, reused only to retry that same
// attempt after an uncertain result; useLabelPurchase owns that rule). PDFs need the JWT, so they
// are always fetched through the shared client as blobs, from paths built here from the shipment id
// (never from a URL in a response, so the token never travels to another path or host).

import { http } from '@/core/shared/api/http'
import { parseContentDispositionFileName } from '@/core/shared/utils/downloadFile'
import type {
  CancelShipmentPayload,
  CancelShipmentResponse,
  LabelFormat,
  PickupRequestPayload,
  PickupRequestResponse,
  PurchaseLabelPayload,
  PurchaseLabelResponse,
  ReconcilePayload,
  Shipment,
} from '../interfaces/shipments.types'

/** A label download may make the backend fetch the PDF from the provider first (15 s there). */
const PDF_TIMEOUT_MS = 30_000
/** Backend waits up to 60 s for the provider on buy/cancel/pickup (L31); the POS waits at least 90 s. */
const PROVIDER_WRITE_TIMEOUT_MS = 90_000
/** Purchase = re-quote (≤30 s) + buy (≤60 s) on the backend (L33): wait 120 s. */
const PURCHASE_TIMEOUT_MS = 120_000
const MAX_ERROR_BYTES = 64 * 1024

export interface ShipmentFile {
  blob: Blob
  fileName: string
}

const id = (value: string) => encodeURIComponent(value)

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '') || 'guia'
}

/**
 * With `responseType: 'blob'` an error envelope arrives inside a Blob. Read it (bounded) back into
 * `response.data` so the error readers can switch on `code`; anything else is returned untouched.
 */
async function normalizeBlobError(error: unknown): Promise<unknown> {
  const response = (error as { response?: Record<string, unknown> } | null)?.response
  const data = response?.data
  if (!(data instanceof Blob) || data.size > MAX_ERROR_BYTES) return error
  try {
    const parsed: unknown = JSON.parse(await data.text())
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return error
    return Object.assign(Object.create(Object.getPrototypeOf(error) as object) as object, error, {
      response: { ...response, data: parsed },
    })
  } catch {
    return error
  }
}

function headerOf(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null
  const getter = (headers as { get?: (key: string) => unknown }).get
  const viaGetter = typeof getter === 'function' ? getter.call(headers, name) : undefined
  const value = viaGetter ?? (headers as Record<string, unknown>)[name]
  return typeof value === 'string' ? value : null
}

async function getPdf(path: string, params: Record<string, string> | null, fallback: string): Promise<ShipmentFile> {
  try {
    const config = params === null
      ? { responseType: 'blob' as const, timeout: PDF_TIMEOUT_MS }
      : { params, responseType: 'blob' as const, timeout: PDF_TIMEOUT_MS }
    const response = await http.get<Blob>(path, config)
    const disposition = headerOf(response.headers, 'content-disposition')
    return { blob: response.data, fileName: parseContentDispositionFileName(disposition, fallback, '.pdf') }
  } catch (error) {
    throw await normalizeBlobError(error)
  }
}

/** `201` bought / `202` uncertain (PURCHASE_UNKNOWN). Errors are rethrown for the composable. */
async function purchase(saleId: string, payload: PurchaseLabelPayload, idempotencyKey: string): Promise<PurchaseLabelResponse> {
  const response = await http.post<Shipment>(`/sales/${id(saleId)}/shipments`, payload, {
    headers: { 'Idempotency-Key': idempotencyKey },
    timeout: PURCHASE_TIMEOUT_MS,
  })
  return { httpStatus: response.status === 202 ? 202 : 201, shipment: response.data }
}

/** `{}` asks the provider; a manual resolution needs a reason (and the tracking number when bought). Never buys. */
async function reconcile(shipmentId: string, payload: ReconcilePayload): Promise<Shipment> {
  const { data } = await http.post<Shipment>(`/shipments/${id(shipmentId)}/reconcile`, payload)
  return data
}

/**
 * Handoff 38 §2 (`read:Shipment`): ask the provider now; `200` is the shipment with every event. At most
 * one pull per shipment per minute (`429 TRACKING_REFRESH_TOO_SOON` + `Retry-After`). No body.
 */
async function refreshTracking(shipmentId: string): Promise<Shipment> {
  const { data } = await http.post<Shipment>(`/shipments/${id(shipmentId)}/tracking/refresh`)
  return data
}

/**
 * Handoff 39 §1 (`delete:Shipment`): cancel the label; the refund goes to the provider balance.
 * `200` CANCELLED / `202` CANCEL_REQUESTED (in review or uncertain: never retried automatically).
 * The key is owned by useShipmentCancel (one per attempt, reused only after an uncertain result).
 */
async function cancel(shipmentId: string, payload: CancelShipmentPayload, idempotencyKey: string): Promise<CancelShipmentResponse> {
  const response = await http.post<Shipment>(`/shipments/${id(shipmentId)}/cancel`, payload, {
    headers: { 'Idempotency-Key': idempotencyKey },
    timeout: PROVIDER_WRITE_TIMEOUT_MS,
  })
  return { httpStatus: response.status === 202 ? 202 : 200, shipment: response.data }
}

/**
 * Handoff 39 §2 (`create:Shipment`): ask the carrier to pick the package up (may be charged).
 * `200` REQUESTED / `202` pickup UNKNOWN (never retried). Key owned by usePickupRequest.
 */
async function requestPickup(shipmentId: string, payload: PickupRequestPayload, idempotencyKey: string): Promise<PickupRequestResponse> {
  const response = await http.post<Shipment>(`/shipments/${id(shipmentId)}/pickup`, payload, {
    headers: { 'Idempotency-Key': idempotencyKey },
    timeout: PROVIDER_WRITE_TIMEOUT_MS,
  })
  return { httpStatus: response.status === 202 ? 202 : 200, shipment: response.data }
}

/** The label PDF; without `format` the bought one. */
function getLabel(shipmentId: string, format?: LabelFormat): Promise<ShipmentFile> {
  return getPdf(`/shipments/${id(shipmentId)}/label`, format ? { format } : {}, `guia-${safeName(shipmentId)}.pdf`)
}

function getInsurancePolicy(shipmentId: string): Promise<ShipmentFile> {
  return getPdf(`/shipments/${id(shipmentId)}/insurance-policy`, null, `poliza-${safeName(shipmentId)}.pdf`)
}

export const shipmentsApi = { purchase, reconcile, refreshTracking, cancel, requestPickup, getLabel, getInsurancePolicy }
