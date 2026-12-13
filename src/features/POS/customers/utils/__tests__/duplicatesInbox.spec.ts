/**
 * linked-customers T4 (board 06, handoff 76 §5.4): the words of «Posibles duplicados» — pairs
 * grouped by the strength of the match (phone and e-mail, phone only, e-mail only), the reason in
 * words, the compare rows with only readable data (S5) and each result in words.
 */
import { describe, expect, it } from 'vitest'
import type { CustomerDetail } from '../../interfaces/customer.types'
import type { InboxPair } from '../../interfaces/customer-links.types'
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

describe('compareRows (only readable data, S5)', () => {
  const here = {
    id: 'c-1', fullName: 'Patricia Gómez Ibarra', phoneCountryCode: '52', phone: '5533017789', email: 'patricia.gi@gmail.com',
    addresses: [{ id: 'a', street: 'Cerro San Andrés', exteriorNumber: '88', neighborhood: 'Campestre Churubusco' }],
    activePetsCount: 1, createdAt: '2024-06-02T00:00:00.000Z',
  } as unknown as CustomerDetail

  it('the matched fields read «Igual» on both sides; the other side shows nothing it cannot read', () => {
    const rows = compareRows(here, pair('1', ['PHONE'], { other: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'o-1', customerName: 'Fernando Gómez Ibarra' } }))
    expect(rows.map((row) => [row.label, row.here, row.other, row.same])).toEqual([
      ['Nombre', 'Patricia Gómez Ibarra', 'Fernando Gómez Ibarra', 'Distinto'],
      ['Teléfono', '+52 55 3301 7789', 'El mismo', 'Igual'],
      ['Correo', 'patricia.gi@gmail.com', 'No visible desde aquí', '—'],
      ['Dirección principal', 'Cerro San Andrés #88, Campestre Churubusco', 'No visible desde aquí', '—'],
      ['Mascotas', '1 activa', 'No visible desde aquí', '—'],
    ])
  })

  it('a branch without access (NONE) shows only the name', () => {
    const rows = compareRows(here, pair('1', ['EMAIL'], { other: { tenantId: 'p', name: 'Sucursal Poniente', customerId: null, customerName: 'Pati G.' } }))
    expect(rows.find((row) => row.label === 'Correo')).toMatchObject({ other: 'El mismo', same: 'Igual' })
    expect(rows.find((row) => row.label === 'Teléfono')).toMatchObject({ other: 'No visible desde aquí' })
  })
})
