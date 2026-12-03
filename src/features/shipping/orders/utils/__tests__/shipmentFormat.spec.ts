// T5 (S4, S9, S11): label display helpers — statuses, formats per provider, remembered format per branch.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  currentShipment,
  estimatedDeliveryText,
  hasActiveShipment,
  isLabelPending,
  isTrackableShipmentStatus,
  isTrackingAlertStatus,
  labelFormatLabel,
  lastEventSummary,
  relativeTimeText,
  shipmentStatusLabel,
  trackingDateTime,
  trackingStaleSince,
  trackingTimeline,
  purchaseFormats,
  rememberLabelFormat,
  rememberedLabelFormat,
  reprintFormats,
  rowShipmentStatusBadge,
  shipmentCarrierText,
  shipmentStatusBadge,
} from '../shipmentFormat'

const EP = { provider: 'ENVIOS_PERROS', labelFormats: { purchase: ['thermal_4x6', 'letter'], reprint: 'any' } }
const SKY = { provider: 'SKYDROPX', labelFormats: { purchase: ['thermal_4x6', 'letter'], reprint: 'purchased_only' } }

beforeEach(() => localStorage.clear())

describe('labels and statuses', () => {
  it('names the formats in Spanish', () => {
    expect(labelFormatLabel('thermal_4x6')).toBe('Térmica 4 × 6')
    expect(labelFormatLabel('letter')).toBe('Carta')
  })

  it.each([
    ['PURCHASING', 'Comprando', 'info'],
    ['PURCHASE_UNKNOWN', 'Resultado incierto', 'danger'],
    ['PURCHASED', 'Guía generada', 'info'],
    ['PICKUP_REQUESTED', 'Recolección solicitada', 'info'],
    ['IN_TRANSIT', 'En tránsito', 'info'],
    ['OUT_FOR_DELIVERY', 'En ruta de entrega', 'info'],
    ['DELIVERED', 'Entregada', 'success'],
    ['EXCEPTION', 'Incidencia', 'danger'],
    ['RETURNED', 'Devuelta', 'warning'],
    ['CANCEL_REQUESTED', 'Cancelación solicitada', 'warning'],
    ['CANCELLED', 'Cancelada', 'neutral'],
    ['FAILED', 'Sin guía', 'warning'],
    ['SOMETHING_NEW', 'Guía activa', 'info'],
  ])('%s → %s', (status, label, tone) => {
    expect(shipmentStatusBadge(status)).toEqual({ label, tone })
  })

  it('a row without shipment, or with only a failed/cancelled one, has no guide', () => {
    expect(rowShipmentStatusBadge(null)).toEqual({ label: 'Sin guía', tone: 'warning' })
    expect(rowShipmentStatusBadge({ id: 's', status: 'FAILED', provider: null, carrier: null, trackingNumber: null, lastEvent: null }).label).toBe('Sin guía')
  })

  it('newest shipment first; active means not failed / cancelled', () => {
    const shipments = [{ status: 'FAILED' }, { status: 'PURCHASED' }]
    expect(currentShipment(shipments as never)?.status).toBe('FAILED')
    expect(hasActiveShipment(shipments as never)).toBe(true)
    expect(hasActiveShipment([{ status: 'FAILED' }, { status: 'CANCELLED' }] as never)).toBe(false)
    expect(hasActiveShipment([])).toBe(false)
  })

  it('carrier text: carrier, provider and tracking number', () => {
    expect(shipmentCarrierText({ carrier: 'FedEx', provider: 'SKYDROPX', trackingNumber: '771433890122' })).toEqual({
      carrier: 'FedEx',
      detail: 'Skydropx · 771433890122',
    })
    expect(shipmentCarrierText({ carrier: null, provider: 'ENVIOS_PERROS', trackingNumber: null })).toEqual({
      carrier: 'Envíos Perros',
      detail: 'Sin número de guía',
    })
  })
})

describe('formats per provider (GET /shipping/providers labelFormats)', () => {
  it('purchase offers the provider formats, both when the provider does not say', () => {
    expect(purchaseFormats('SKYDROPX', [SKY])).toEqual(['thermal_4x6', 'letter'])
    expect(purchaseFormats('ENVIOS_PERROS', [{ provider: 'ENVIOS_PERROS', labelFormats: { purchase: ['letter'], reprint: 'any' } }])).toEqual(['letter'])
    expect(purchaseFormats('ENVIOS_PERROS', [])).toEqual(['thermal_4x6', 'letter'])
  })

  it('Envíos Perros reprints in any format', () => {
    expect(reprintFormats({ provider: 'ENVIOS_PERROS', labelFormat: 'letter' }, [EP])).toEqual([
      { format: 'thermal_4x6', enabled: true, reason: null },
      { format: 'letter', enabled: true, reason: null },
    ])
  })

  it('Skydropx reprints only in the bought format, with the reason on the other', () => {
    const formats = reprintFormats({ provider: 'SKYDROPX', labelFormat: 'thermal_4x6' }, [SKY])
    expect(formats[0]).toEqual({ format: 'thermal_4x6', enabled: true, reason: null })
    expect(formats[1]!.enabled).toBe(false)
    expect(formats[1]!.reason).toContain('Skydropx solo reimprime en el formato comprado (Térmica 4 × 6)')
  })

  it('a LABEL_FORMAT_NOT_SUPPORTED answer narrows the reprint to the supported formats', () => {
    const formats = reprintFormats({ provider: 'ENVIOS_PERROS', labelFormat: 'letter' }, [EP], ['letter'])
    expect(formats.map((f) => f.enabled)).toEqual([false, true])
  })
})

describe('remembered format per branch (Q9)', () => {
  it('stores the last choice per tenant (branch) and ignores garbage', () => {
    expect(rememberedLabelFormat('t-1')).toBeNull()
    rememberLabelFormat('t-1', 'letter')
    expect(rememberedLabelFormat('t-1')).toBe('letter')
    expect(rememberedLabelFormat('t-2')).toBeNull()
    localStorage.setItem('hf:pos-orders:label-format:t-2', 'pdf')
    expect(rememberedLabelFormat('t-2')).toBeNull()
  })
})

// ─── T6 (S4, S11): tracking (handoff 38 §3–§5) ─────────────────────────────────

describe('tracking statuses', () => {
  it.each([
    ['PURCHASED', 'Guía generada'],
    ['PICKUP_REQUESTED', 'Recolección solicitada'],
    ['IN_TRANSIT', 'En tránsito'],
    ['OUT_FOR_DELIVERY', 'En ruta de entrega'],
    ['DELIVERED', 'Entregado'],
    ['EXCEPTION', 'Incidencia'],
    ['RETURNED', 'Devuelto'],
    ['CANCELLED', 'Cancelada'],
    ['PURCHASE_UNKNOWN', 'Resultado incierto'],
    ['PURCHASING', 'Comprando'],
    ['FAILED', 'Compra fallida'],
  ])('event status %s reads «%s»', (status, label) => {
    expect(shipmentStatusLabel(status)).toBe(label)
  })

  it('an unknown status never shows the raw code', () => {
    expect(shipmentStatusLabel('weird_code')).toBe('Movimiento')
    expect(shipmentStatusLabel(null)).toBe('Movimiento')
  })

  it('only bought, not final shipments are trackable; EXCEPTION and RETURNED are alerts', () => {
    for (const status of ['PURCHASED', 'PICKUP_REQUESTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'EXCEPTION']) {
      expect(isTrackableShipmentStatus(status)).toBe(true)
    }
    for (const status of ['PURCHASING', 'PURCHASE_UNKNOWN', 'FAILED', 'DELIVERED', 'RETURNED', 'CANCELLED', 'CANCEL_REQUESTED', null]) {
      expect(isTrackableShipmentStatus(status)).toBe(false)
    }
    expect(isTrackingAlertStatus('EXCEPTION')).toBe(true)
    expect(isTrackingAlertStatus('RETURNED')).toBe(true)
    expect(isTrackingAlertStatus('IN_TRANSIT')).toBe(false)
  })
})

describe('tracking dates (America/Mexico_City)', () => {
  const now = new Date('2026-12-02T18:00:00Z')

  it('shows the event time in Mexico City, whatever the runtime zone', () => {
    // 03:30 UTC on 2 Dec is still 1 Dec 21:30 in Mexico City (UTC−6).
    expect(trackingDateTime('2026-12-02T03:30:00Z', now)).toBe('1 dic, 21:30')
    expect(trackingDateTime('2026-12-02T15:12:00Z', now)).toBe('2 dic, 09:12')
    expect(trackingDateTime(null, now)).toBeNull()
    expect(trackingDateTime('not a date', now)).toBeNull()
  })

  it('relative time: a moment, minutes, hours, days, then the date', () => {
    expect(relativeTimeText('2026-12-02T17:59:40Z', now)).toBe('hace un momento')
    expect(relativeTimeText('2026-12-02T17:35:00Z', now)).toBe('hace 25 min')
    expect(relativeTimeText('2026-12-02T15:00:00Z', now)).toBe('hace 3 h')
    expect(relativeTimeText('2026-12-01T12:00:00Z', now)).toBe('hace 1 día')
    expect(relativeTimeText('2026-11-28T12:00:00Z', now)).toBe('hace 4 días')
    expect(relativeTimeText('2026-11-10T12:00:00Z', now)).toBe('10 nov')
    expect(relativeTimeText(null, now)).toBeNull()
  })

  it('estimated delivery: a calendar date never shifts a day; a datetime reads in Mexico City', () => {
    expect(estimatedDeliveryText('2026-12-04')).toBe('4 dic')
    expect(estimatedDeliveryText('2026-12-05T03:00:00Z')).toBe('4 dic')
    expect(estimatedDeliveryText(null)).toBeNull()
    expect(estimatedDeliveryText('garbage')).toBeNull()
  })
})

describe('trackingTimeline', () => {
  const now = new Date('2026-12-02T18:00:00Z')
  const events = [
    { status: 'PURCHASED', description: 'Guía generada', location: null, occurredAt: '2026-11-30T23:12:00Z', source: 'SYSTEM' },
    { status: 'IN_TRANSIT', description: 'Llegó al centro de distribución', location: 'Querétaro, QRO', occurredAt: '2026-12-02T15:12:00Z', source: 'POLL' },
    { status: 'IN_TRANSIT', description: 'Recolectado', location: 'Coyoacán, CDMX', occurredAt: '2026-12-01T00:40:00Z', source: 'WEBHOOK' },
  ]

  it('orders events newest first and labels them, with location and Mexico City time', () => {
    const timeline = trackingTimeline(events, now)
    expect(timeline.map((entry) => entry.description)).toEqual(['Llegó al centro de distribución', 'Recolectado', null])
    expect(timeline[0]).toMatchObject({ label: 'En tránsito', location: 'Querétaro, QRO', when: '2 dic, 09:12', current: true, alert: false })
    expect(timeline[1]).toMatchObject({ when: '30 nov, 18:40', current: false })
    // A description equal to the label is not repeated.
    expect(timeline[2]).toMatchObject({ label: 'Guía generada', description: null, when: '30 nov, 17:12' })
  })

  it('marks an incident as an alert and keeps events without time at the end', () => {
    const timeline = trackingTimeline(
      [
        { status: 'IN_TRANSIT', description: 'Sin hora', location: null, occurredAt: null, source: 'WEBHOOK' },
        { status: 'EXCEPTION', description: 'Domicilio no encontrado', location: 'Puebla, PUE', occurredAt: '2026-12-02T16:00:00Z', source: 'POLL' },
      ],
      now,
    )
    expect(timeline[0]).toMatchObject({ label: 'Incidencia', description: 'Domicilio no encontrado', alert: true })
    expect(timeline[1]).toMatchObject({ description: 'Sin hora', when: null })
  })

  // L41/L42 (EP live cancel): two CANCEL_REQUESTED events with different SYSTEM texts plus the POLL
  // CANCELLED read as distinguishable rows; the status stays as a badge with its tone.
  it('a SYSTEM event whose text differs from the status label is titled by its text, keeping the status badge', () => {
    const cancel = [
      { status: 'CANCEL_REQUESTED', description: 'Cancelación solicitada', location: null, occurredAt: '2026-12-03T00:10:36Z', source: 'SYSTEM' },
      { status: 'CANCELLED', description: 'El envío ha sido cancelado', location: null, occurredAt: '2026-12-03T00:10:37Z', source: 'POLL' },
      { status: 'CANCEL_REQUESTED', description: 'Cancelación en revisión del proveedor', location: null, occurredAt: '2026-12-03T00:10:37Z', source: 'SYSTEM' },
    ]
    const timeline = trackingTimeline(cancel, now)
    // Strictly newest first; same time keeps the backend order.
    expect(timeline.map((entry) => entry.title)).toEqual(['Cancelada', 'Cancelación en revisión del proveedor', 'Cancelación solicitada'])
    expect(new Set(timeline.map((entry) => entry.title)).size).toBe(3)
    // A movement keeps its status title and the provider text below.
    expect(timeline[0]).toMatchObject({ status: 'CANCELLED', badge: null, detail: 'El envío ha sido cancelado', current: true })
    // The SYSTEM text is the title; the status is still told by the badge (with its tone), not repeated below.
    expect(timeline[1]).toMatchObject({ status: 'CANCEL_REQUESTED', badge: { label: 'Cancelación solicitada', tone: 'warning' }, detail: null })
    // A description that repeats the label is not duplicated.
    expect(timeline[2]).toMatchObject({ title: 'Cancelación solicitada', badge: null, detail: null, description: null })
  })

  it('adjacent events with the same status label are titled by their own texts', () => {
    const timeline = trackingTimeline(events, now)
    expect(timeline.map((entry) => entry.title)).toEqual(['Llegó al centro de distribución', 'Recolectado', 'Guía generada'])
    expect(timeline[0]).toMatchObject({ badge: { label: 'En tránsito', tone: 'info' }, detail: null, location: 'Querétaro, QRO' })
    expect(timeline[1]).toMatchObject({ badge: { label: 'En tránsito', tone: 'info' }, detail: null })
    expect(timeline[2]).toMatchObject({ badge: null, detail: null })
  })

  it('an adjacent same-label event without its own text keeps the status title', () => {
    const timeline = trackingTimeline(
      [
        { status: 'IN_TRANSIT', description: null, location: null, occurredAt: '2026-12-02T10:00:00Z', source: 'POLL' },
        { status: 'IN_TRANSIT', description: 'Salió de la sucursal', location: null, occurredAt: '2026-12-02T11:00:00Z', source: 'POLL' },
        { status: 'EXCEPTION', description: 'Domicilio no encontrado', location: null, occurredAt: '2026-12-02T12:00:00Z', source: 'POLL' },
      ],
      now,
    )
    expect(timeline.map((entry) => entry.title)).toEqual(['Incidencia', 'Salió de la sucursal', 'En tránsito'])
    expect(timeline[0]).toMatchObject({ badge: null, detail: 'Domicilio no encontrado', description: 'Domicilio no encontrado', alert: true })
    expect(timeline[2]).toMatchObject({ badge: null, detail: null })
  })

  it('same occurredAt keeps the backend order (stable tiebreak)', () => {
    const at = '2026-12-02T12:00:00Z'
    const timeline = trackingTimeline(
      [
        { status: 'PURCHASED', description: 'A', location: null, occurredAt: at, source: 'POLL' },
        { status: 'IN_TRANSIT', description: 'B', location: null, occurredAt: '2026-12-02T13:00:00Z', source: 'POLL' },
        { status: 'DELIVERED', description: 'C', location: null, occurredAt: at, source: 'POLL' },
      ],
      now,
    )
    expect(timeline.map((entry) => entry.status)).toEqual(['IN_TRANSIT', 'PURCHASED', 'DELIVERED'])
  })

  it('an empty or missing list is an empty timeline', () => {
    expect(trackingTimeline([], now)).toEqual([])
    expect(trackingTimeline(null, now)).toEqual([])
  })
})

describe('lastEventSummary (list rows)', () => {
  const now = new Date('2026-12-02T18:00:00Z')

  // T7 polish (handoff 38 §3.2): an unknown provider status is stored with the kept status, so every
  // movement shows its provider description when it says more than the label.
  it('a tracking event reads by its status with relative time and the provider description', () => {
    expect(lastEventSummary({ status: 'IN_TRANSIT', description: 'Llegó a Querétaro', occurredAt: '2026-12-02T15:00:00Z' }, now)).toEqual({
      title: 'En tránsito',
      detail: 'Llegó a Querétaro',
      when: 'hace 3 h',
      alert: false,
    })
  })

  it('an incident adds the provider description', () => {
    expect(lastEventSummary({ status: 'EXCEPTION', description: 'Domicilio no encontrado', occurredAt: '2026-12-02T17:00:00Z' }, now)).toMatchObject({
      title: 'Incidencia',
      detail: 'Domicilio no encontrado',
      alert: true,
    })
  })

  it('a purchase event keeps its own text', () => {
    expect(lastEventSummary({ status: 'PURCHASE_UNKNOWN', description: 'La compra no respondió a tiempo', occurredAt: null }, now)).toEqual({
      title: 'La compra no respondió a tiempo',
      detail: null,
      when: null,
      alert: false,
    })
    expect(lastEventSummary(null, now)).toBeNull()
  })
})

describe('trackingStaleSince', () => {
  const now = new Date('2026-12-02T18:00:00Z')
  const base = { status: 'IN_TRANSIT', lastEvent: { status: 'IN_TRANSIT', description: null, occurredAt: '2026-11-28T18:00:00Z' }, purchasedAt: '2026-11-27T18:00:00Z' }

  it('a moving shipment without news for 48 h is stale (returns the last time)', () => {
    expect(trackingStaleSince(base, now)).toBe('2026-11-28T18:00:00Z')
  })

  it('recent news, a final shipment or a purchase in course is never stale', () => {
    expect(trackingStaleSince({ ...base, lastEvent: { ...base.lastEvent, occurredAt: '2026-12-01T18:00:00Z' } }, now)).toBeNull()
    expect(trackingStaleSince({ ...base, status: 'DELIVERED' }, now)).toBeNull()
    expect(trackingStaleSince({ ...base, status: 'PURCHASE_UNKNOWN' }, now)).toBeNull()
  })

  it('falls back to the purchase time when there is no event', () => {
    expect(trackingStaleSince({ ...base, status: 'PURCHASED', lastEvent: null }, now)).toBe('2026-11-27T18:00:00Z')
  })
})

// T9 (handoff 37 §2.1.1, L35): Skydropx label bought and paid, still being generated.
describe('LABEL_PENDING (Skydropx async label)', () => {
  it('isLabelPending only for an uncertain purchase with pendingReason LABEL_PENDING', () => {
    expect(isLabelPending({ status: 'PURCHASE_UNKNOWN', pendingReason: 'LABEL_PENDING' })).toBe(true)
    expect(isLabelPending({ status: 'PURCHASING', pendingReason: 'LABEL_PENDING' })).toBe(true)
    expect(isLabelPending({ status: 'PURCHASE_UNKNOWN', pendingReason: null })).toBe(false)
    expect(isLabelPending({ status: 'PURCHASE_UNKNOWN' })).toBe(false)
    expect(isLabelPending({ status: 'PURCHASED', pendingReason: 'LABEL_PENDING' })).toBe(false)
    expect(isLabelPending(null)).toBe(false)
  })

  it('the label badge reads «Generando guía» (info) instead of «Resultado incierto»', () => {
    expect(shipmentStatusBadge('PURCHASE_UNKNOWN', 'LABEL_PENDING')).toEqual({ label: 'Generando guía', tone: 'info' })
    expect(shipmentStatusBadge('PURCHASE_UNKNOWN', null)).toEqual({ label: 'Resultado incierto', tone: 'danger' })
    expect(shipmentStatusBadge('PURCHASED', 'LABEL_PENDING')).toEqual({ label: 'Guía generada', tone: 'info' })
  })
})
