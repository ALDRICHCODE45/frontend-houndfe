/**
 * linked-customers T4 (board 06, handoff 76 §5.4): the words of «Posibles duplicados» — pairs
 * grouped by the strength of the match (phone and e-mail, phone only, e-mail only), the reason in
 * words, the compare rows with only readable data (S5) and each result in words.
 */
import { describe, expect, it } from 'vitest'
import type { DecisionCompare, DecisionCompareSide, InboxPair } from '../../interfaces/customer-links.types'
import { compareRows, groupInboxPairs, inboxDoneText, inboxReasonChips, inboxResolvedText } from '../duplicatesInbox'

const pair = (id: string, matchedBy: InboxPair['matchedBy'], over: Partial<InboxPair> = {}): InboxPair => ({
  id, status: 'PENDING', matchedBy,
  customer: { customerId: `c-${id}`, customerName: `Cliente ${id}` },
  other: { tenantId: 'n', name: 'Sucursal Norte', customerId: `o-${id}`, customerName: `Otro ${id}` },
  byName: 'Laura', at: '2026-12-12T10:00:00.000Z', ...over,
})

describe('groupInboxPairs', () => {
  it('groups by strength, keeps the server order inside each group and drops empty groups', () => {
    const groups = groupInboxPairs([pair('1', ['PHONE']), pair('2', ['PHONE', 'EMAIL']), pair('3', ['EMAIL']), pair('4', ['EMAIL', 'PHONE'])])
    expect(groups.map((group) => [group.kind, group.title, group.pairs.map((item) => item.id)])).toEqual([
      ['both', 'Coinciden teléfono y correo', ['2', '4']],
      ['phone', 'Solo el teléfono', ['1']],
      ['email', 'Solo el correo', ['3']],
    ])
    expect(groups[0]!.hint).toBe('Lo más probable es que sean la misma persona.')
    expect(groups[1]!.hint).toBe('Puede ser familia que comparte el número. Compara antes de decidir.')
    expect(groupInboxPairs([pair('3', ['EMAIL'])]).map((group) => group.kind)).toEqual(['email'])
  })
})

describe('reasons and results in words', () => {
  it('reason chips', () => {
    expect(inboxReasonChips(['PHONE', 'EMAIL'])).toEqual(['Mismo teléfono', 'Mismo correo'])
    expect(inboxReasonChips(['EMAIL'])).toEqual(['Mismo correo'])
  })
  it('resolved texts', () => {
    expect(inboxResolvedText(pair('1', ['PHONE']), 'SAME')).toBe('Vinculados: Cliente 1 y Otro 1 (Sucursal Norte) ahora dicen «Mismo cliente».')
    expect(inboxResolvedText(pair('1', ['PHONE']), 'DISTINCT')).toBe('Marcados como distintos: no volveremos a preguntar por este par.')
    expect(inboxResolvedText(pair('1', ['PHONE']), 'UNDO')).toBe('Se deshizo: si vuelven a coincidir, el par regresa a «Por revisar».')
  })
  it('done text says how many were linked and marked distinct', () => {
    expect(inboxDoneText({ linked: 4, distinct: 3 })).toBe('4 vinculados y 3 marcados como distintos. Si aparece otra coincidencia, la verás aquí.')
    expect(inboxDoneText({ linked: 1, distinct: 0 })).toBe('1 vinculado. Si aparece otra coincidencia, la verás aquí.')
  })
})

describe('compareRows (§5.4 compare: both sides, only readable data, S5)', () => {
  const read = (over: Partial<DecisionCompareSide> = {}): DecisionCompareSide => ({
    tenantId: 'centro', branchName: 'Sucursal Centro', access: 'READ', customerId: 'c-1', customerName: 'Patricia Gómez Ibarra',
    fields: {
      phone: { kind: 'value', phoneCountryCode: '52', phone: '5533017789' }, email: 'patricia.gi@gmail.com', rfc: 'GOIP800101AB1',
      firstAddress: { street: 'Cerro San Andrés', exteriorNumber: '88', neighborhood: 'Campestre Churubusco', city: 'CDMX', state: 'CDMX', zipCode: '04200' },
      petsCount: 1, createdAt: '2024-06-02T18:00:00.000Z', lastPurchaseAt: '2026-11-20T18:00:00.000Z',
    },
    ...over,
  })
  const compare = (sides: [DecisionCompareSide, DecisionCompareSide], matchedBy: DecisionCompare['matchedBy'] = ['PHONE']): DecisionCompare => ({
    decisionId: 'd', status: 'PENDING', matchedBy, sides,
  })

  it('both readable: every field side by side, short dates, «Igual» / «Distinto»', () => {
    const other = read({
      tenantId: 'norte', branchName: 'Sucursal Norte', customerId: 'o-1', customerName: 'Fernando Gómez Ibarra',
      fields: { ...read().fields!, email: 'fer@gmail.com', petsCount: 0, lastPurchaseAt: null, firstAddress: null },
    })
    const rows = compareRows(compare([read(), other]))
    expect(rows.map((row) => [row.label, row.here, row.other, row.same])).toEqual([
      ['Nombre', 'Patricia Gómez Ibarra', 'Fernando Gómez Ibarra', 'Distinto'],
      ['Teléfono', '+52 55 3301 7789', '+52 55 3301 7789', 'Igual'],
      ['Correo', 'patricia.gi@gmail.com', 'fer@gmail.com', 'Distinto'],
      ['RFC', 'GOIP800101AB1', 'GOIP800101AB1', 'Igual'],
      ['Dirección principal', 'Cerro San Andrés #88, Campestre Churubusco, CDMX, CDMX, CP 04200', '—', 'Distinto'],
      ['Mascotas', '1 activa', 'Sin mascotas', 'Distinto'],
      ['Cliente desde', '2 jun 2024', '2 jun 2024', '—'],
      // Info finding (L15): each side's last purchase is in its own branch, said per side.
      ['Última compra', '20 nov 2026 en Sucursal Centro', 'Sin compras en Sucursal Norte', '—'],
    ])
    expect(rows.every((row) => row.otherHidden === false)).toBe(true)
  })

  it('NONE: only the name and the branch; the rest stays «No visible desde aquí»', () => {
    const none: DecisionCompareSide = { tenantId: 'poniente', branchName: 'Sucursal Poniente', access: 'NONE', customerId: null, customerName: 'Pati G.', fields: null }
    const rows = compareRows(compare([read(), none], ['EMAIL']))
    expect(rows[0]).toMatchObject({ label: 'Nombre', other: 'Pati G.', same: 'Distinto', otherHidden: false })
    // The match itself proves the matched field, even without access there.
    expect(rows.find((row) => row.label === 'Correo')).toMatchObject({ other: 'El mismo', same: 'Igual', otherHidden: false })
    for (const label of ['Teléfono', 'RFC', 'Dirección principal', 'Mascotas', 'Cliente desde', 'Última compra']) {
      expect(rows.find((row) => row.label === label)).toMatchObject({ other: 'No visible desde aquí', same: '—', otherHidden: true })
    }
  })

  it('a phone without read:CustomerPhone there says so in words; never compared', () => {
    const other = read({ tenantId: 'norte', branchName: 'Sucursal Norte', customerName: 'Patricia Gómez Ibarra', fields: { ...read().fields!, phone: { kind: 'redacted' } } })
    const rows = compareRows(compare([read(), other]))
    expect(rows.find((row) => row.label === 'Teléfono')).toMatchObject({ other: 'Sin permiso para ver el teléfono', same: '—' })
    expect(rows[0]).toMatchObject({ same: 'Igual' })
  })

  it('never says «aquí» for the other side\'s last purchase', () => {
    const rows = compareRows(compare([read(), read({ tenantId: 'norte', branchName: 'Sucursal Norte' })]))
    const last = rows.find((row) => row.label === 'Última compra')!
    expect(last.here).toBe('20 nov 2026 en Sucursal Centro')
    expect(last.other).toBe('20 nov 2026 en Sucursal Norte')
    expect(JSON.stringify(rows)).not.toContain('aquí')
  })

  it('never shows money', () => {
    const rows = compareRows(compare([read(), read({ tenantId: 'norte', branchName: 'Sucursal Norte' })]))
    expect(JSON.stringify(rows)).not.toMatch(/\$|saldo|crédito/i)
  })
})
