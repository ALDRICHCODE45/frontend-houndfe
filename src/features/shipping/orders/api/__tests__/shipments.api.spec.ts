// T5 (S4, S9, S10): wire calls of the carrier labels (handoff 37 §2–§4).
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/core/shared/api/http', () => ({ http }))

import { shipmentsApi } from '../shipments.api'

beforeEach(() => {
  vi.clearAllMocks()
})

const shipment = { id: 'shp-1', status: 'PURCHASED' }

describe('shipmentsApi.purchase', () => {
  it('POSTs the body with the caller Idempotency-Key and reports 201 as bought', async () => {
    http.post.mockResolvedValue({ status: 201, data: shipment })
    const body = { labelFormat: 'thermal_4x6' as const, cartaPorte: { satProductCode: '10121800' } }

    const result = await shipmentsApi.purchase('sale/1', body, 'key-1')

    expect(http.post).toHaveBeenCalledWith('/sales/sale%2F1/shipments', body, { headers: { 'Idempotency-Key': 'key-1' }, timeout: 120_000 })
    expect(result).toEqual({ httpStatus: 201, shipment })
  })

  it('reports 202 as an uncertain purchase (same body)', async () => {
    http.post.mockResolvedValue({ status: 202, data: { ...shipment, status: 'PURCHASE_UNKNOWN' } })
    const result = await shipmentsApi.purchase('sale-1', { labelFormat: 'letter' }, 'key-1')
    expect(result.httpStatus).toBe(202)
    expect(result.shipment.status).toBe('PURCHASE_UNKNOWN')
  })
})

// T7 (handoff 39 §1–§2).
describe('shipmentsApi.cancel / requestPickup', () => {
  it('cancel POSTs the reason with the caller key; 200 cancelled, 202 requested', async () => {
    http.post.mockResolvedValueOnce({ status: 200, data: { ...shipment, status: 'CANCELLED' } })
    const done = await shipmentsApi.cancel('shp/1', { reason: 'Cliente canceló' }, 'key-1')
    expect(http.post).toHaveBeenCalledWith('/shipments/shp%2F1/cancel', { reason: 'Cliente canceló' }, { headers: { 'Idempotency-Key': 'key-1' }, timeout: 90_000 })
    expect(done.httpStatus).toBe(200)
    http.post.mockResolvedValueOnce({ status: 202, data: { ...shipment, status: 'CANCEL_REQUESTED' } })
    expect((await shipmentsApi.cancel('shp-1', { reason: 'Cliente canceló' }, 'key-1')).httpStatus).toBe(202)
  })

  it('requestPickup POSTs date + window with the caller key; 202 is the uncertain answer', async () => {
    http.post.mockResolvedValueOnce({ status: 202, data: shipment })
    const body = { date: '2026-12-03', windowFrom: '11:00', windowTo: '16:00' }
    const result = await shipmentsApi.requestPickup('shp-1', body, 'key-2')
    expect(http.post).toHaveBeenCalledWith('/shipments/shp-1/pickup', body, { headers: { 'Idempotency-Key': 'key-2' }, timeout: 90_000 })
    expect(result.httpStatus).toBe(202)
  })
})

describe('shipmentsApi.reconcile', () => {
  it('POSTs the resolution to /shipments/:id/reconcile', async () => {
    http.post.mockResolvedValue({ status: 200, data: shipment })
    const body = { resolution: 'not_purchased' as const, reason: 'No aparece en el panel' }
    await expect(shipmentsApi.reconcile('shp-1', body)).resolves.toBe(shipment)
    expect(http.post).toHaveBeenCalledWith('/shipments/shp-1/reconcile', body)
  })
})

describe('shipmentsApi PDFs', () => {
  it('fetches the label as a blob through the shared client (JWT) with the chosen format and names it from Content-Disposition', async () => {
    const blob = new Blob(['%PDF'], { type: 'application/pdf' })
    http.get.mockResolvedValue({ data: blob, headers: { 'content-disposition': 'inline; filename="guia-0010-thermal_4x6.pdf"' } })

    const file = await shipmentsApi.getLabel('shp-1', 'thermal_4x6')

    expect(http.get).toHaveBeenCalledWith('/shipments/shp-1/label', { params: { format: 'thermal_4x6' }, responseType: 'blob', timeout: 30_000 })
    expect(file.blob).toBe(blob)
    expect(file.fileName).toBe('guia-0010-thermal_4x6.pdf')
  })

  it('without a format asks for the bought one and falls back to a safe file name', async () => {
    http.get.mockResolvedValue({ data: new Blob(['%PDF']), headers: {} })
    const file = await shipmentsApi.getLabel('shp-1')
    expect(http.get).toHaveBeenCalledWith('/shipments/shp-1/label', { params: {}, responseType: 'blob', timeout: 30_000 })
    expect(file.fileName).toBe('guia-shp-1.pdf')
  })

  it('turns a JSON error inside a blob back into the error envelope (LABEL_FORMAT_NOT_SUPPORTED)', async () => {
    const envelope = { statusCode: 422, code: 'LABEL_FORMAT_NOT_SUPPORTED', details: { provider: 'SKYDROPX', supported: ['letter'] } }
    const error = new AxiosError('fail', 'ERR_BAD_REQUEST')
    error.response = {
      status: 422,
      data: new Blob([JSON.stringify(envelope)], { type: 'application/json' }),
      statusText: '',
      headers: {},
      config: { headers: new AxiosHeaders() },
    }
    http.get.mockRejectedValue(error)

    const caught = await shipmentsApi.getLabel('shp-1', 'thermal_4x6').catch((e: unknown) => e)

    expect((caught as { response: { status: number; data: unknown } }).response.status).toBe(422)
    expect((caught as { response: { data: unknown } }).response.data).toEqual(envelope)
  })

  it('fetches the insurance policy as a blob', async () => {
    http.get.mockResolvedValue({ data: new Blob(['%PDF']), headers: {} })
    const file = await shipmentsApi.getInsurancePolicy('shp-1')
    expect(http.get).toHaveBeenCalledWith('/shipments/shp-1/insurance-policy', { responseType: 'blob', timeout: 30_000 })
    expect(file.fileName).toBe('poliza-shp-1.pdf')
  })
})

// T6 (S4): manual tracking refresh (handoff 38 §2).
describe('shipmentsApi.refreshTracking', () => {
  it('POSTs without body to /shipments/:id/tracking/refresh and returns the shipment', async () => {
    const tracked = { ...shipment, status: 'IN_TRANSIT', events: [] }
    http.post.mockResolvedValue({ status: 200, data: tracked })
    await expect(shipmentsApi.refreshTracking('shp/1')).resolves.toBe(tracked)
    expect(http.post).toHaveBeenCalledWith('/shipments/shp%2F1/tracking/refresh')
  })
})
