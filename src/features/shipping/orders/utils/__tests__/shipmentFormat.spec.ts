// T5 (S4, S9, S11): label display helpers — statuses, formats per provider, remembered format per branch.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  currentShipment,
  hasActiveShipment,
  labelFormatLabel,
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
    ['PURCHASED', 'Guía activa', 'info'],
    ['IN_TRANSIT', 'Guía activa', 'info'],
    ['DELIVERED', 'Entregada', 'success'],
    ['CANCELLED', 'Cancelada', 'neutral'],
    ['FAILED', 'Sin guía', 'warning'],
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
