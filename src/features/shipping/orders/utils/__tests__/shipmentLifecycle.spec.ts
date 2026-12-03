// T7 (S4, S11; handoff 39): cancel with refund, pickup request, and the T6 polish minors (pure helpers).
import { describe, expect, it } from 'vitest'
import {
  cancellationSummary,
  isPickupDateAllowed,
  pickupDates,
  pickupRulesFor,
  pickupSummary,
  refundSummary,
  rulesFromOutOfRange,
} from '../shipmentLifecycle'
import { cancelErrorMessage, cancelErrorStops, pickupErrorMessage, pickupErrorStops } from '../shipmentErrors'
import { lastEventSummary, trackingStaleText } from '../shipmentFormat'

const ep = { provider: 'ENVIOS_PERROS', status: 'PURCHASED', purchasedAt: '2026-12-01T18:30:00Z', createdAt: '2026-12-01T18:29:00Z', pickup: null }
const sky = { ...ep, provider: 'SKYDROPX' }

describe('refundSummary (handoff 39 §1.1, §6)', () => {
  it('none until a cancel is confirmed or pending', () => {
    expect(refundSummary({ provider: 'SKYDROPX', status: 'PURCHASED', refund: null })).toBeNull()
  })

  it('PENDING: «Reembolso al saldo de {proveedor} pendiente»; Envíos Perros explains the grace period', () => {
    const summary = refundSummary({ provider: 'ENVIOS_PERROS', status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null } })!
    expect(summary.title).toBe('Reembolso al saldo de Envíos Perros pendiente')
    expect(summary.tone).toBe('warning')
    expect(summary.note).toContain('periodo de gracia')
    expect(summary.note).toContain('pendiente')
  })

  // L42: the EP DELETE returned no daysRemaining (CANCEL_REQUESTED → CANCELLED by the poller).
  it('Envíos Perros PENDING without daysRemaining: pending with no deadline, in review and once cancelled', () => {
    for (const status of ['CANCEL_REQUESTED', 'CANCELLED']) {
      for (const refund of [
        { status: 'PENDING', refundedCents: null },
        { status: 'PENDING', refundedCents: null, daysRemaining: null },
      ] as const) {
        const summary = refundSummary({ provider: 'ENVIOS_PERROS', status, refund })!
        expect(summary.title).toBe('Reembolso al saldo de Envíos Perros pendiente')
        expect(summary.tone).toBe('warning')
        expect(summary.note).toContain('no avisa cuándo')
        expect(summary.note).not.toMatch(/llega|hoy|~\d/)
      }
    }
  })

  it('PENDING on a Skydropx cancel in review says the provider is reviewing it', () => {
    const summary = refundSummary({ provider: 'SKYDROPX', status: 'CANCEL_REQUESTED', refund: { status: 'PENDING', refundedCents: null } })!
    expect(summary.title).toBe('Reembolso al saldo de Skydropx pendiente')
    expect(summary.note).toContain('revisando')
  })

  it('REFUNDED with the amount; REJECTED says the provider refused it', () => {
    expect(refundSummary({ provider: 'SKYDROPX', status: 'CANCELLED', refund: { status: 'REFUNDED', refundedCents: 31200 } })!.title).toBe(
      'Reembolsado al saldo de Skydropx: $312.00',
    )
    const rejected = refundSummary({ provider: 'SKYDROPX', status: 'CANCELLED', refund: { status: 'REJECTED', refundedCents: null } })!
    expect(rejected.tone).toBe('danger')
    expect(rejected.title).toContain('Skydropx rechazó el reembolso')
  })
})

describe('cancellationSummary', () => {
  it('CANCEL_REQUESTED: in process with the carrier, reconciled by tracking', () => {
    const summary = cancellationSummary({ status: 'CANCEL_REQUESTED', cancellation: { reason: 'Cliente canceló', userId: 'u', requestedAt: '2026-12-02T17:00:00Z', cancelledAt: null } })!
    expect(summary.title).toBe('Cancelación en proceso con la paquetería')
    expect(summary.reason).toBe('Cliente canceló')
    expect(summary.note).toContain('Actualizar rastreo')
  })

  it('CANCELLED: «Guía cancelada» with the reason and the Mexico City date', () => {
    const summary = cancellationSummary({ status: 'CANCELLED', cancellation: { reason: 'Cambió la dirección', userId: 'u', requestedAt: null, cancelledAt: '2026-12-02T03:30:00Z' } })!
    expect(summary.title).toBe('Guía cancelada')
    expect(summary.when).toBe('1 dic, 21:30')
  })

  it('other statuses: nothing', () => {
    expect(cancellationSummary({ status: 'PURCHASED', cancellation: null })).toBeNull()
  })
})

describe('pickupSummary', () => {
  it('REQUESTED: date, window and folio', () => {
    expect(
      pickupSummary({ provider: 'ENVIOS_PERROS', pickup: { status: 'REQUESTED', date: '2026-12-03', windowFrom: '11:00', windowTo: '16:00', ref: 'PICKUP-123456' } })!.text,
    ).toBe('Recolección pedida: 3 dic, 11:00 a 16:00. Folio PICKUP-123456.')
  })

  it('UNKNOWN: «No pudimos confirmar la recolección; revísala en el panel de {proveedor}»', () => {
    const summary = pickupSummary({ provider: 'SKYDROPX', pickup: { status: 'UNKNOWN', date: '2026-12-03', windowFrom: null, windowTo: null, ref: null } })!
    expect(summary.tone).toBe('warning')
    expect(summary.text).toBe('No pudimos confirmar la recolección; revísala en el panel de Skydropx.')
  })

  it('none asked: nothing', () => {
    expect(pickupSummary({ provider: 'SKYDROPX', pickup: null })).toBeNull()
  })
})

describe('pickup rules (handoff 39 §2, contract §10.6)', () => {
  it('shipment pickup.rules win (dates recomputed from the label by the backend)', () => {
    const rules = pickupRulesFor(
      { ...sky, pickup: { status: null, date: null, windowFrom: null, windowTo: null, ref: null, rules: { available: true, earliestDate: '2026-12-03', latestDate: '2026-12-06', weekdaysOnly: true, windows: [{ from: '10:00', to: '14:00' }] } } },
      null,
      '2026-12-02',
    )
    expect(rules).toMatchObject({ available: true, earliestDate: '2026-12-03', latestDate: '2026-12-06', weekdaysOnly: true, windows: [{ from: '10:00', to: '14:00' }] })
  })

  // T8 (EP audit): the four documented windows and latest = min(label + 4, today + 3).
  it('Envíos Perros without rules: day after the label (not before today) … min(label + 4, today + 3), Mon–Fri, the 4 windows', () => {
    // Label 1 dic (Mexico City); today 2 dic → 2 dic … 5 dic.
    expect(pickupRulesFor(ep, null, '2026-12-02')).toMatchObject({
      available: true,
      earliestDate: '2026-12-02',
      latestDate: '2026-12-05',
      weekdaysOnly: true,
      windows: [
        { from: '11:00', to: '16:00' },
        { from: '12:00', to: '17:00' },
        { from: '13:00', to: '18:00' },
        { from: '14:00', to: '19:00' },
      ],
      closed: null,
    })
    // Today later than the day after the label.
    expect(pickupRulesFor(ep, null, '2026-12-04')).toMatchObject({ earliestDate: '2026-12-04', latestDate: '2026-12-05' })
    // Label bought today: never more than 3 days ahead (label + 4 would be 6 dic).
    expect(pickupRulesFor({ ...ep, purchasedAt: '2026-12-02T18:30:00Z' }, null, '2026-12-02')).toMatchObject({ earliestDate: '2026-12-03', latestDate: '2026-12-05' })
    // The window passed: closed as expired.
    expect(pickupRulesFor(ep, null, '2026-12-07')).toMatchObject({ closed: 'expired' })
  })

  it('closed: shipment rules available=false after a service that had pickup → expired; a service without pickup → not offered', () => {
    const own = (rules: Record<string, unknown>) => ({ ...ep, pickup: { status: null, date: null, windowFrom: null, windowTo: null, ref: null, rules } })
    const optionWithPickup = { pickup: { available: true, requiredAtPurchase: false, earliestDate: '2026-11-30', latestDate: '2026-12-03', weekdaysOnly: true, windows: [{ from: '11:00', to: '16:00' }] } }
    // Paquetexpress past its window: the option had pickup, the label rules no longer.
    expect(pickupRulesFor(own({ available: false, requiredAtPurchase: false, earliestDate: null, latestDate: null, weekdaysOnly: null, windows: null }), optionWithPickup, '2026-12-08')).toMatchObject({
      available: false,
      closed: 'expired',
    })
    // The backend still lists dates / windows on an expired rule set.
    expect(pickupRulesFor(own({ available: false, requiredAtPurchase: false, earliestDate: '2026-12-06', latestDate: '2026-12-05', weekdaysOnly: true, windows: [{ from: '11:00', to: '16:00' }] }), null, '2026-12-08').closed).toBe('expired')
    // earliestDate > latestDate with available=true (handoff 39 §6.1).
    expect(pickupRulesFor(own({ available: true, earliestDate: '2026-12-06', latestDate: '2026-12-05', weekdaysOnly: true, windows: [] }), null, '2026-12-06').closed).toBe('expired')
    // Estafeta / J&T (no pickup at Envíos Perros): available=false, dates and windows null.
    expect(pickupRulesFor(own({ available: false, requiredAtPurchase: false, earliestDate: null, latestDate: null, weekdaysOnly: null, windows: null }), null, '2026-12-02').closed).toBe('not_offered')
    expect(pickupRulesFor(own({ available: false, requiredAtPurchase: false, earliestDate: null, latestDate: null, weekdaysOnly: null, windows: null }), { pickup: { available: false } }, '2026-12-02').closed).toBe('not_offered')
    // «Económica con Recolección»: only at purchase.
    expect(pickupRulesFor(own({ available: false, requiredAtPurchase: true, earliestDate: null, latestDate: null, weekdaysOnly: null, windows: null }), optionWithPickup, '2026-12-02').closed).toBe('not_offered')
    // Open rules.
    expect(pickupRulesFor(own({ available: true, earliestDate: '2026-12-03', latestDate: '2026-12-05', weekdaysOnly: true, windows: [] }), null, '2026-12-02').closed).toBeNull()
  })

  it('the option rules keep availability / weekdays / windows, but the dates follow the label', () => {
    const rules = pickupRulesFor(ep, { pickup: { available: true, requiredAtPurchase: false, earliestDate: '2026-11-20', latestDate: '2026-11-24', weekdaysOnly: true, windows: [{ from: '11:00', to: '15:00' }] } }, '2026-12-02')
    expect(rules).toMatchObject({ earliestDate: '2026-12-02', latestDate: '2026-12-05', windows: [{ from: '11:00', to: '15:00' }] })
  })

  it('an option without pickup is not available', () => {
    expect(pickupRulesFor(ep, { pickup: { available: false, requiredAtPurchase: false } }, '2026-12-02')).toMatchObject({ available: false, closed: 'not_offered' })
  })

  it('Skydropx without rules: only a past date is refused (no latest date, coverage checked by the backend)', () => {
    expect(pickupRulesFor(sky, null, '2026-12-02')).toMatchObject({ available: true, earliestDate: '2026-12-02', latestDate: null, weekdaysOnly: false, windows: [] })
  })

  it('a PICKUP_DATE_OUT_OF_RANGE answer replaces the dates and windows', () => {
    const base = pickupRulesFor(sky, null, '2026-12-02')
    expect(rulesFromOutOfRange(base, { earliestDate: '2026-12-04', latestDate: '2026-12-08', windows: [{ from: '09:00', to: '13:00' }] }, '2026-12-02')).toMatchObject({
      earliestDate: '2026-12-04',
      latestDate: '2026-12-08',
      windows: [{ from: '09:00', to: '13:00' }],
    })
  })

  it('pickupDates lists the allowed days, skipping weekends when weekdaysOnly', () => {
    // 4 dic 2026 is Friday; 5–6 are the weekend.
    expect(pickupDates({ available: true, earliestDate: '2026-12-04', latestDate: '2026-12-08', weekdaysOnly: true, windows: [] })).toEqual(['2026-12-04', '2026-12-07', '2026-12-08'])
    expect(pickupDates({ available: true, earliestDate: '2026-12-02', latestDate: null, weekdaysOnly: false, windows: [] })).toEqual([])
    expect(pickupDates({ available: true, earliestDate: '2026-12-06', latestDate: '2026-12-05', weekdaysOnly: false, windows: [] })).toEqual([])
  })

  it('isPickupDateAllowed: range and weekday rule', () => {
    const rules = { available: true, earliestDate: '2026-12-02', latestDate: null, weekdaysOnly: true, windows: [] }
    expect(isPickupDateAllowed(rules, '2026-12-01')).toBe(false)
    expect(isPickupDateAllowed(rules, '2026-12-05')).toBe(false)
    expect(isPickupDateAllowed(rules, '2026-12-07')).toBe(true)
    expect(isPickupDateAllowed(rules, 'not-a-date')).toBe(false)
  })
})

describe('refund.daysRemaining (T8, EP audit)', () => {
  it('a PENDING refund with daysRemaining says «El reembolso llega en ~N días»', () => {
    const summary = refundSummary({ provider: 'ENVIOS_PERROS', status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null, daysRemaining: 7 } })!
    expect(summary.title).toBe('Reembolso al saldo de Envíos Perros pendiente')
    expect(summary.note).toBe('El reembolso llega en ~7 días.')
    expect(refundSummary({ provider: 'ENVIOS_PERROS', status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null, daysRemaining: 1 } })!.note).toBe('El reembolso llega en ~1 día.')
    expect(refundSummary({ provider: 'ENVIOS_PERROS', status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null, daysRemaining: 0 } })!.note).toBe('El reembolso debería llegar hoy.')
  })

  it('null daysRemaining keeps the grace-period note', () => {
    expect(refundSummary({ provider: 'ENVIOS_PERROS', status: 'CANCELLED', refund: { status: 'PENDING', refundedCents: null, daysRemaining: null } })!.note).toContain('periodo de gracia')
  })
})

describe('cancel window (T8, EP audit: CANCEL_WINDOW_EXPIRED)', () => {
  it('names the last day it could be cancelled (Mexico City calendar date)', () => {
    expect(cancelErrorMessage('SHIPMENT_NOT_CANCELLABLE', { status: 'PURCHASED', reason: 'CANCEL_WINDOW_EXPIRED', cancellableUntil: '2026-12-04', message: null }, 'ENVIOS_PERROS')).toBe(
      'Ya pasó el plazo para cancelar esta guía (hasta 4 dic).',
    )
  })

  it('without cancellableUntil explains the 3-day rule', () => {
    expect(cancelErrorMessage('SHIPMENT_NOT_CANCELLABLE', { status: 'PURCHASED', reason: 'CANCEL_WINDOW_EXPIRED' }, 'ENVIOS_PERROS')).toBe(
      'Ya pasó el plazo para cancelar esta guía: Envíos Perros solo permite cancelar dentro de los 3 días siguientes a la guía.',
    )
    expect(cancelErrorStops('SHIPMENT_NOT_CANCELLABLE')).toBe(true)
  })
})

describe('cancel errors (handoff 39 §1, §9)', () => {
  it.each([
    ['IN_TRANSIT', 'ya no se puede cancelar'],
    ['CANCELLATIONS_DISABLED', 'no tiene habilitadas las cancelaciones'],
    ['NOT_PURCHASED', 'no está comprada'],
    ['ALREADY_CANCELLED', 'ya estaba cancelada'],
  ])('SHIPMENT_NOT_CANCELLABLE %s → Spanish', (reason, text) => {
    expect(cancelErrorMessage('SHIPMENT_NOT_CANCELLABLE', { status: 'PURCHASED', reason }, 'SKYDROPX')).toContain(text)
    expect(cancelErrorStops('SHIPMENT_NOT_CANCELLABLE')).toBe(true)
  })

  it('PROVIDER_REFUSED shows the provider message', () => {
    expect(cancelErrorMessage('SHIPMENT_NOT_CANCELLABLE', { status: 'PURCHASED', reason: 'PROVIDER_REFUSED', message: 'La guía ya fue recolectada' }, 'ENVIOS_PERROS')).toBe(
      'Envíos Perros rechazó la cancelación: La guía ya fue recolectada',
    )
    expect(cancelErrorMessage('SHIPMENT_NOT_CANCELLABLE', { status: 'PURCHASED', reason: 'PROVIDER_REFUSED', message: null }, 'ENVIOS_PERROS')).toBe(
      'Envíos Perros rechazó la cancelación.',
    )
  })

  it('reason, in-progress, provider and uncertain codes', () => {
    expect(cancelErrorMessage('CANCEL_REASON_REQUIRED', { minLength: 3, maxLength: 200 }, 'SKYDROPX')).toContain('3 a 200')
    expect(cancelErrorMessage('SHIPMENT_CANCEL_IN_PROGRESS', { shipmentId: 's' }, 'SKYDROPX')).toContain('Ya hay una cancelación en curso')
    expect(cancelErrorMessage('PROVIDER_ERROR', { provider: 'SKYDROPX' }, 'SKYDROPX')).toContain('No se canceló')
    expect(cancelErrorMessage('PRODUCTION_PURCHASE_BLOCKED', null, 'SKYDROPX')).toContain('no puede cancelar guías reales')
    expect(cancelErrorMessage('NETWORK', null, 'SKYDROPX')).toContain('no se cancelará dos veces')
    expect(cancelErrorStops('SHIPMENT_CANCEL_IN_PROGRESS')).toBe(true)
    expect(cancelErrorStops('PROVIDER_ERROR')).toBe(false)
    expect(cancelErrorStops('CANCEL_REASON_REQUIRED')).toBe(false)
  })
})

describe('pickup errors (handoff 39 §2, §9)', () => {
  it('maps the four pickup codes', () => {
    expect(pickupErrorMessage('PICKUP_NOT_AVAILABLE', { carrier: 'Estafeta', service: 'Terrestre' }, 'ENVIOS_PERROS')).toContain('Estafeta Terrestre no ofrece recolección')
    expect(pickupErrorMessage('PICKUP_DATE_OUT_OF_RANGE', { earliestDate: '2026-12-03', latestDate: '2026-12-05', windows: null }, 'ENVIOS_PERROS')).toContain('del 3 dic al 5 dic')
    expect(pickupErrorMessage('PICKUP_ALREADY_REQUESTED', { pickupDate: '2026-12-03', pickupStatus: 'REQUESTED' }, 'ENVIOS_PERROS')).toContain('ya tiene una recolección pedida para el 3 dic')
    expect(pickupErrorMessage('SHIPMENT_NOT_ACTIVE', { status: 'CANCEL_REQUESTED' }, 'ENVIOS_PERROS')).toContain('cancelación en curso')
    expect(pickupErrorMessage('SHIPMENT_NOT_ACTIVE', { status: 'IN_TRANSIT' }, 'ENVIOS_PERROS')).toContain('ya no está activa')
    expect(pickupErrorStops('PICKUP_ALREADY_REQUESTED')).toBe(true)
    expect(pickupErrorStops('PICKUP_NOT_AVAILABLE')).toBe(true)
    expect(pickupErrorStops('PICKUP_DATE_OUT_OF_RANGE')).toBe(false)
  })
})

describe('T6 polish', () => {
  const now = new Date('2026-12-10T18:00:00Z')

  it('stale note: no duplicated date when the event is older than a week', () => {
    expect(trackingStaleText('2026-12-01T18:00:00Z', now)).toBe('Último evento recibido el 1 dic. La paquetería pudo no reportar todavía.')
    expect(trackingStaleText('2026-12-07T18:00:00Z', now)).toBe('Último evento recibido hace 3 días (7 dic). La paquetería pudo no reportar todavía.')
  })

  it('list: an unknown provider status (kept as a movement) shows its description', () => {
    const summary = lastEventSummary({ status: 'IN_TRANSIT', description: 'Paquete retenido por aduana', occurredAt: '2026-12-10T17:00:00Z' }, now)!
    expect(summary.title).toBe('En tránsito')
    expect(summary.detail).toBe('Paquete retenido por aduana')
  })
})
