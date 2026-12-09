import { describe, expect, it } from 'vitest'
import { notificationMeta, notificationTargetPath, notificationTransferPath } from '../notification-format'

// Handoff 71 §10.4: TRANSFER_SENT and TRANSFER_RECEIVED_WITH_DIFFERENCES carry transferId and the T folio.
describe('transfer notices', () => {
  it.each([
    ['TRANSFER_SENT', 'Traspaso por recibir', 'info'],
    ['TRANSFER_RECEIVED_WITH_DIFFERENCES', 'Traspaso con diferencias', 'warning'],
  ])('%s has the label «%s» and tone %s', (type, label, tone) => {
    expect(notificationMeta(type)).toMatchObject({ label, tone })
    expect(notificationMeta(type).icon).toMatch(/^i-lucide-/)
  })
  it('links to the transfer', () => {
    expect(notificationTransferPath('t/1')).toBe('/inventory/transfers?traspaso=t%2F1')
    expect(notificationTransferPath(null)).toBeNull()
    expect(notificationTargetPath({ requestId: null, transferId: 't-1' })).toBe('/inventory/transfers?traspaso=t-1')
  })
  it('keeps the other targets when transferId is null or absent', () => {
    expect(notificationTargetPath({ requestId: null, saleId: 's1', transferId: null })).toBe('/pos/ventas/s1')
    expect(notificationTargetPath({ requestId: 'r1' })).toBe('/chatbot/solicitudes/r1')
  })
})
