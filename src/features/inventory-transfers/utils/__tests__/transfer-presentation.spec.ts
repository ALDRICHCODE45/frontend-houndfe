import { describe, expect, it } from 'vitest'
import { closedAt, matchReason, nextStep, otherBranchText, statusLabels, statusTones, stepSummary, transferSteps, warningText } from '../transfer-presentation'
import { lines, transfer, transferLine } from '../../__tests__/fixtures'

const now = new Date('2026-12-15T18:00:00.000Z')

describe('transfer presentation', () => {
  it('names and tones the five states (draft and cancelled are neutral)', () => {
    expect(statusLabels).toEqual({ DRAFT: 'Borrador', SENT: 'Enviado', RECEIVED: 'Recibido', RECEIVED_WITH_DIFFERENCES: 'Recibido con diferencias', CANCELLED: 'Cancelado' })
    expect(statusTones).toEqual({ DRAFT: 'neutral', SENT: 'info', RECEIVED: 'success', RECEIVED_WITH_DIFFERENCES: 'warning', CANCELLED: 'neutral' })
  })
  it('«Qué sigue» depends on the state and on which branch looks', () => {
    expect(nextStep(transfer({ status: 'DRAFT', direction: 'OUTGOING' }), now)).toEqual({ text: 'Listo para enviar', tone: 'muted', icon: null })
    expect(nextStep(transfer({ direction: 'OUTGOING' }), now).text).toBe('Por recibir en IKAAN PETS')
    expect(nextStep(transfer({ direction: 'INCOMING' }), now).text).toBe('Recíbelo cuando llegue')
    expect(nextStep(transfer({ stale: true, sentAt: '2026-12-09T16:40:00.000Z' }), now)).toEqual({ text: 'Lleva 6 días sin recibirse', tone: 'warning', icon: 'i-lucide-clock' })
    const differences = transfer({ status: 'RECEIVED_WITH_DIFFERENCES', lines: [transferLine({ id: 'a', quantity: 5, receivedQuantity: 2, shortageQuantity: 3 }), transferLine({ id: 'b', quantity: 1, shortageQuantity: 1, shortageResolution: { action: 'WRITE_OFF', reason: 'x', resolvedAt: '', resolvedBy: { displayName: 'Rita' } } })] })
    expect(nextStep({ ...differences, direction: 'OUTGOING' }, now)).toEqual({ text: 'Falta resolver 3 piezas', tone: 'warning', icon: null })
    expect(nextStep({ ...differences, direction: 'INCOMING' }, now).text).toBe('CEDIS resuelve 3 piezas faltantes')
    expect(nextStep(transfer({ status: 'RECEIVED' }), now).text).toBe('Cerrado')
    expect(nextStep(transfer({ status: 'CANCELLED', direction: 'OUTGOING' }), now).text).toBe('Envío cancelado · el stock regresó')
    expect(nextStep(transfer({ status: 'CANCELLED', direction: 'OUTGOING', sentAt: null }), now).text).toBe('Borrador cancelado')
  })
  it('says the other branch from the point of view of the session', () => {
    expect(otherBranchText(transfer({ direction: 'INCOMING' }))).toBe('De CEDIS')
    expect(otherBranchText(transfer({ direction: 'OUTGOING' }))).toBe('A IKAAN PETS')
  })
  it('explains why a product is saved where it is', () => {
    expect(matchReason('LINK')).toBe('Vinculado en un traspaso anterior')
    expect(matchReason('LINK', 'T-0231')).toBe('Vinculado en T-0231')
    expect(matchReason('BARCODE', 'T-0231')).toBe('Mismo código de barras')
    expect(matchReason('BARCODE')).toBe('Mismo código de barras')
    expect(matchReason('SKU')).toBe('Mismo SKU')
    expect(matchReason('NONE')).toBe('No existe en esta sucursal')
  })
  it('words the three receive warnings', () => {
    expect(warningText('DESTINATION_WITHOUT_LOTS')).toBe('Aquí el producto no maneja lotes: todo entra sin lote.')
    expect(warningText('LOT_EXPIRATION_DIFFERS')).toBe('Un lote ya existía aquí con otra caducidad. Se sumó igual; revisa la caducidad de la caja.')
    expect(warningText('COPY_CODE_DROPPED')).toBe('La copia se creó sin código de barras o SKU: aquí ya lo usa otro producto. Revísalo en el producto.')
    // §4.2 / §12.20: a line received as 0 comes back with NOT_RECEIVED.
    expect(warningText('NOT_RECEIVED')).toBe('No llegó')
    expect(warningText('SOMETHING_NEW')).toBe('Aviso de la recepción: SOMETHING_NEW')
  })
  it('draws the step strip of each state', () => {
    expect(transferSteps(transfer({ status: 'DRAFT', direction: 'OUTGOING' })).map(step => step.state)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming'])
    expect(transferSteps(transfer()).map(step => [step.label, step.state])).toEqual([['Creado', 'done'], ['Enviado', 'done'], ['Recibir', 'current'], ['Cerrado', 'upcoming']])
    const diff = transferSteps(transfer({ status: 'RECEIVED_WITH_DIFFERENCES', lines: [{ ...lines.amox, shortageQuantity: 2 }] }))
    expect(diff[3]).toMatchObject({ label: 'Cerrar', state: 'current', count: 1 })
    expect(transferSteps(transfer({ status: 'RECEIVED' })).every(step => step.state === 'done')).toBe(true)
    // Audit M11: a cancelled transfer ends in a neutral terminal step, never a green done one.
    expect(transferSteps(transfer({ status: 'CANCELLED' })).map(step => [step.label, step.state])).toEqual([['Creado', 'done'], ['Enviado', 'done'], ['Cancelado', 'cancelled']])
    expect(transferSteps(transfer({ status: 'CANCELLED', sentAt: null })).map(step => step.state)).toEqual(['done', 'cancelled'])
  })
  it('the phone step summary says where it stands (audit A7)', () => {
    expect(stepSummary(transfer())).toBe('Paso 3 de 4 · Recibir')
    expect(stepSummary(transfer({ status: 'RECEIVED_WITH_DIFFERENCES', lines: [{ ...lines.amox, shortageQuantity: 2 }] }))).toBe('Paso 4 de 4 · Cerrar · 1 faltante')
    expect(stepSummary(transfer({ status: 'RECEIVED' }))).toBe('Cerrado')
    expect(stepSummary(transfer({ status: 'CANCELLED' }))).toBe('Cancelado')
  })
  it('the closed meta says when it closed (audit B10)', () => {
    const closed = transfer({ status: 'RECEIVED', receivedAt: '2026-12-09T19:22:00.000Z', lines: [{ ...lines.amox, shortageQuantity: 2, shortageResolution: { action: 'WRITE_OFF', reason: 'x', resolvedAt: '2026-12-10T15:05:00.000Z', resolvedBy: null } }] })
    expect(closedAt(closed)).toBe('2026-12-10T15:05:00.000Z')
    expect(closedAt(transfer({ status: 'RECEIVED', receivedAt: '2026-12-09T19:22:00.000Z' }))).toBe('2026-12-09T19:22:00.000Z')
    expect(closedAt(transfer())).toBeNull()
  })
})
