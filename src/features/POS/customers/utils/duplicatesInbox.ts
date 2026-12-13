/**
 * linked-customers T4 (board 06 «Posibles duplicados», handoff 76 §5.4; S3, S5): the pure words of
 * the inbox — pairs grouped by how strong the match is, the reason in words, the side-by-side
 * compare with only readable data and each result in words.
 *
 * The inbox item carries only names and the branch of the other side (§5.4), and an unlinked
 * customer of another branch cannot be read from here, so the compare shows this branch's customer
 * and, for the other one, its name plus what the match itself proves («El mismo» teléfono / correo);
 * everything else says «No visible desde aquí» (S5: never more than name and branch).
 */
import { formatAddress } from '@/core/shared/utils/formatAddress'
import type { CustomerDetail } from '../interfaces/customer.types'
import type { InboxPair, MatchedBy } from '../interfaces/customer-links.types'
import { formatCustomerPhone } from './customerPhone.utils'

export type InboxGroupKind = 'both' | 'phone' | 'email'

export interface InboxGroup {
  kind: InboxGroupKind
  title: string
  hint: string
  pairs: InboxPair[]
}

const GROUPS: Array<Omit<InboxGroup, 'pairs'>> = [
  { kind: 'both', title: 'Coinciden teléfono y correo', hint: 'Lo más probable es que sean la misma persona.' },
  { kind: 'phone', title: 'Solo el teléfono', hint: 'Puede ser familia que comparte el número. Compara antes de decidir.' },
  { kind: 'email', title: 'Solo el correo', hint: 'Compara antes de decidir.' },
]

export function inboxGroupKind(matchedBy: readonly MatchedBy[]): InboxGroupKind {
  const phone = matchedBy.includes('PHONE')
  const email = matchedBy.includes('EMAIL')
  if (phone && email) return 'both'
  return phone ? 'phone' : 'email'
}

/** Strongest first; the server order (newest first) inside each group; no empty group. */
export function groupInboxPairs(pairs: readonly InboxPair[]): InboxGroup[] {
  return GROUPS.map((group) => ({ ...group, pairs: pairs.filter((pair) => inboxGroupKind(pair.matchedBy) === group.kind) })).filter(
    (group) => group.pairs.length > 0,
  )
}

export function inboxReasonChips(matchedBy: readonly MatchedBy[]): string[] {
  return [...(matchedBy.includes('PHONE') ? ['Mismo teléfono'] : []), ...(matchedBy.includes('EMAIL') ? ['Mismo correo'] : [])]
}

export type InboxAction = 'SAME' | 'DISTINCT' | 'UNDO'

export function inboxResolvedText(pair: InboxPair, action: InboxAction): string {
  if (action === 'SAME') {
    return `Vinculados: ${pair.customer.customerName} y ${pair.other.customerName} (${pair.other.name}) ahora dicen «Mismo cliente».`
  }
  if (action === 'DISTINCT') return 'Marcados como distintos: no volveremos a preguntar por este par.'
  return 'Se deshizo: si vuelven a coincidir, el par regresa a «Por revisar».'
}

/** «4 vinculados y 3 marcados como distintos. …» */
export function inboxDoneText(counts: { linked: number; distinct: number }): string {
  const parts = [
    ...(counts.linked > 0 ? [`${counts.linked} ${counts.linked === 1 ? 'vinculado' : 'vinculados'}`] : []),
    ...(counts.distinct > 0 ? [`${counts.distinct} ${counts.distinct === 1 ? 'marcado como distinto' : 'marcados como distintos'}`] : []),
  ]
  const head = parts.length > 0 ? `${parts.join(' y ')}. ` : ''
  return `${head}Si aparece otra coincidencia, la verás aquí.`
}

export interface CompareRow {
  label: string
  here: string
  other: string
  /** «Igual», «Distinto» or «—» when the other side cannot be read. */
  same: 'Igual' | 'Distinto' | '—'
}

const HIDDEN = 'No visible desde aquí'

export function compareRows(here: CustomerDetail, pair: InboxPair): CompareRow[] {
  const phone = here.phone ? formatCustomerPhone(here.phoneCountryCode, here.phone) : '—'
  const address = here.addresses?.[0]
  const count = here.activePetsCount
  const pets = typeof count === 'number' ? (count === 0 ? 'Sin mascotas' : count === 1 ? '1 activa' : `${count} activas`) : '—'
  const matched = (by: MatchedBy, value: string): CompareRow =>
    pair.matchedBy.includes(by)
      ? { label: by === 'PHONE' ? 'Teléfono' : 'Correo', here: value, other: 'El mismo', same: 'Igual' }
      : { label: by === 'PHONE' ? 'Teléfono' : 'Correo', here: value, other: HIDDEN, same: '—' }
  const sameName = here.fullName.trim().toLowerCase() === pair.other.customerName.trim().toLowerCase()
  return [
    { label: 'Nombre', here: here.fullName, other: pair.other.customerName, same: sameName ? 'Igual' : 'Distinto' },
    matched('PHONE', phone),
    matched('EMAIL', here.email || '—'),
    { label: 'Dirección principal', here: address ? formatAddress(address) || '—' : '—', other: HIDDEN, same: '—' },
    { label: 'Mascotas', here: pets, other: HIDDEN, same: '—' },
  ]
}
