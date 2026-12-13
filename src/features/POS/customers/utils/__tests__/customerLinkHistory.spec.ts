/**
 * linked-customers T4 (S5; handoff 76 §7.1): one history event = one line with one verb, short
 * details, who and when. Never invents a name: the other customer's name only as the server sends
 * it, «un cliente eliminado» when it was deleted, the branch alone when there was no customer.
 */
import { describe, expect, it } from 'vitest'
import type { CustomerHistoryEvent, CustomerHistorySide } from '../../interfaces/customer-links.types'
import { customerHistoryEventView, visibleHistoryEvents } from '../customerLinkHistory'

const here: CustomerHistorySide = { tenantId: 'centro', name: 'Sucursal Centro', customerId: 'c1', customerName: 'Roberto Pérez' }
const norte: CustomerHistorySide = { tenantId: 'norte', name: 'Sucursal Norte', customerId: 'c-n', customerName: 'Roberto P.' }
const hidden: CustomerHistorySide = { tenantId: 'sur', name: 'Sucursal Sur', customerId: null, customerName: 'Roberto Sur' }
const event = (over: Partial<CustomerHistoryEvent>): CustomerHistoryEvent => ({
  id: 'e', at: '2026-12-12T14:20:22.000Z', op: 'APPLY', status: 'APPLIED', reason: null, code: null, byName: 'Ana López',
  source: here, target: norte, keys: { applied: [], excluded: [] }, warnings: [], ...over,
})
const view = (over: Partial<CustomerHistoryEvent>) => customerHistoryEventView(event(over), { customerId: 'c1', tenantId: 'centro' })

describe('customerHistoryEventView', () => {
  it('COPY: outgoing, incoming, skipped and failed, with what was copied', () => {
    expect(view({ op: 'COPY', status: 'CREATED', keys: { applied: ['firstName', 'phone', 'addAddress:a1', 'addPet:p1', 'addPet:p2'], excluded: [] } })).toMatchObject({
      title: 'Creó una copia en Sucursal Norte',
      details: ['Copió: Nombre, Teléfono, 1 dirección y 2 mascotas'],
      who: 'por Ana López',
      tone: 'neutral',
    })
    expect(view({ op: 'COPY', status: 'CREATED', source: norte, target: here }).title).toBe('Se creó como copia de Roberto P. (Sucursal Norte)')
    expect(view({ op: 'COPY', status: 'LINKED' }).title).toBe('Vinculó con Roberto P. (Sucursal Norte) en vez de crear una copia')
    expect(view({ op: 'COPY', status: 'SKIPPED', reason: 'POSSIBLE_DUPLICATE', target: { ...norte, customerId: null, customerName: null } })).toMatchObject({
      title: 'Copia en Sucursal Norte omitida: ya había un cliente con el mismo teléfono o correo',
      tone: 'warning',
    })
    expect(view({ op: 'COPY', status: 'FAILED', target: { ...norte, customerId: null, customerName: null } })).toMatchObject({ title: 'Falló la copia en Sucursal Norte', tone: 'danger' })
  })

  it('APPLY: one verb per line, excluded keys, UNCHANGED never «applied», the duplicate warning in words', () => {
    expect(view({ keys: { applied: ['phone', 'comments'], excluded: ['globalPriceListId'] }, warnings: ['POSSIBLE_DUPLICATE_THERE'] })).toMatchObject({
      title: 'Aplicó Teléfono y Notas en Sucursal Norte',
      details: ['Sin aplicar: Lista de precios', 'Allí ya había otro cliente con ese teléfono o correo.'],
    })
    expect(view({ status: 'UNCHANGED', keys: { applied: ['comments'], excluded: [] } })).toMatchObject({
      title: 'Sin cambios en Sucursal Norte',
      details: ['Ya tenía los mismos valores: Notas'],
    })
    expect(view({ status: 'SKIPPED', reason: 'NO_PERMISSION', keys: { applied: ['comments'], excluded: [] } })).toMatchObject({
      title: 'Omitido en Sucursal Norte: sin permiso en esa sucursal',
      details: ['Se intentó: Notas'],
      tone: 'warning',
    })
    expect(view({ source: norte, target: here, keys: { applied: ['email'], excluded: [] } }).title).toBe('Aplicó Correo desde Sucursal Norte')
  })

  it('LINK, UNLINK and a hidden other side (name and branch only, S5)', () => {
    expect(view({ op: 'LINK', status: 'LINKED', target: hidden }).title).toBe('Vinculó con Roberto Sur (Sucursal Sur)')
    expect(view({ op: 'LINK', status: 'LINKED', target: here }).title).toBe('Vinculó este cliente con otras sucursales')
    expect(view({ op: 'LINK', status: 'SKIPPED', reason: 'GROUP_CONFLICT' }).title).toBe(
      'Vínculo con Roberto P. (Sucursal Norte) omitido: quedarían dos clientes de una sucursal juntos',
    )
    expect(view({ op: 'UNLINK', status: 'UNLINKED', target: here }).title).toBe('Desvinculó este cliente')
    expect(view({ op: 'UNLINK', status: 'UNLINKED', source: norte, target: norte }).title).toBe('Desvinculó a Roberto P. de Sucursal Norte')
  })

  it('DECISION: distinct, pending, resolved same and undone', () => {
    expect(view({ op: 'DECISION', status: 'DISTINCT' }).title).toBe('Marcó «Es otro cliente» con Roberto P. (Sucursal Norte)')
    expect(view({ op: 'DECISION', status: 'PENDING' }).title).toBe('Dejó para decidir después si es el mismo que Roberto P. (Sucursal Norte)')
    expect(view({ op: 'DECISION', status: 'RESOLVED_SAME' }).title).toBe('Confirmó que es el mismo cliente que Roberto P. (Sucursal Norte)')
    expect(view({ op: 'DECISION', status: 'UNDONE' }).title).toBe('Deshizo la decisión con Roberto P. (Sucursal Norte)')
  })

  it('never invents names: deleted customer, unknown user, unknown operation', () => {
    expect(view({ op: 'DECISION', status: 'DISTINCT', target: { ...norte, customerName: null } }).title).toBe('Marcó «Es otro cliente» con un cliente eliminado (Sucursal Norte)')
    expect(view({ byName: null }).who).toBe('por un usuario')
    expect(view({ op: 'UNKNOWN', status: 'UNKNOWN' }).title).toBe('Movimiento con Roberto P. (Sucursal Norte)')
  })
})

describe('visibleHistoryEvents', () => {
  it('drops the self LINK line when the same link has a line naming the other customer', () => {
    const self = event({ id: 's', op: 'LINK', status: 'LINKED', target: here })
    const other = event({ id: 'o', op: 'LINK', status: 'LINKED', target: norte })
    const lone = event({ id: 'l', op: 'LINK', status: 'LINKED', target: here, at: '2026-12-01T00:00:00.000Z' })
    expect(visibleHistoryEvents([self, other, lone], { customerId: 'c1', tenantId: 'centro' }).map((item) => item.id)).toEqual(['o', 'l'])
  })
})
