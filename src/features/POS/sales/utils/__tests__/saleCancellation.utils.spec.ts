import { describe, expect, it } from 'vitest'
import {
  saleCancelReasonLabel,
  saleCanceledByLabel,
  saleCanceledViaLabel,
  saleRowCancelNote,
} from '../saleCancellation.utils'

// BE handoff 24 §4: HOLD_EXPIRED is cancelled by the system (canceledBy null → «Sistema»).
describe('saleCancelReasonLabel', () => {
  it.each([
    ['CUSTOMER_REQUEST', 'Solicitud del cliente'],
    ['ORDER_ERROR', 'Error en el pedido'],
    ['OUT_OF_STOCK', 'Sin existencias'],
    ['DUPLICATE_SALE', 'Venta duplicada'],
    ['OTHER', 'Otro'],
    ['HOLD_EXPIRED', 'Plazo vencido'],
  ] as const)('%s → %s', (reason, label) => {
    expect(saleCancelReasonLabel(reason)).toBe(label)
  })
})

describe('saleCanceledByLabel', () => {
  it('names the person who cancelled', () => {
    expect(saleCanceledByLabel({ cancelReason: 'CUSTOMER_REQUEST', canceledBy: { id: 'u', name: 'Ana' } })).toBe('Ana')
  })

  it('says «Sistema» for the deadline sweep', () => {
    expect(saleCanceledByLabel({ cancelReason: 'HOLD_EXPIRED', canceledBy: null })).toBe('Sistema')
    expect(saleCanceledByLabel({ cancelReason: 'HOLD_EXPIRED' })).toBe('Sistema')
  })

  it('stays silent for a staff cancellation whose user no longer exists', () => {
    expect(saleCanceledByLabel({ cancelReason: 'CUSTOMER_REQUEST', canceledBy: null })).toBeNull()
    expect(saleCanceledByLabel({ cancelReason: null, canceledBy: null })).toBeNull()
  })
})

describe('saleRowCancelNote', () => {
  it('tags a HOLD_EXPIRED cancellation «Plazo vencido» and explains it', () => {
    expect(saleRowCancelNote({ status: 'CANCELED', cancelReason: 'HOLD_EXPIRED' })).toEqual({
      label: 'Plazo vencido',
      title: 'Cancelada porque venció el plazo del apartado sin pagarse',
    })
  })

  it('stays silent for staff reasons and confirmed sales', () => {
    expect(saleRowCancelNote({ status: 'CANCELED', cancelReason: 'OTHER' })).toBeNull()
    expect(saleRowCancelNote({ status: 'CONFIRMED', cancelReason: null })).toBeNull()
  })
})

// Bot cancellations T1 (handoff 74 §3): the channel that cancelled the sale.
describe('saleCanceledViaLabel', () => {
  it.each([
    ['BOT', 'Cancelada por el cliente (WhatsApp)'],
    ['POS', 'Cancelada en el POS'],
    ['SYSTEM', 'Cancelada por el sistema'],
  ] as const)('%s → %s', (via, label) => {
    expect(saleCanceledViaLabel(via)).toBe(label)
  })

  it('is null without a channel (cancelled before T1, or not cancelled)', () => {
    expect(saleCanceledViaLabel(null)).toBeNull()
    expect(saleCanceledViaLabel(undefined)).toBeNull()
  })
})
