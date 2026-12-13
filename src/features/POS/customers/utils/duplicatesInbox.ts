/**
 * linked-customers T4 (board 06 «Posibles duplicados», handoff 76 §5.4; S3, S5): the pure words of
 * the inbox — pairs grouped by how strong the match is, the reason in words, the side-by-side
 * compare with only readable data and each result in words.
 *
 * «Comparar» reads `GET /customer-links/decisions/:id/compare` (T3b part A): both customers side by
 * side with what each branch lets this user read. Without access there (`NONE`) only the name and the
 * branch show, plus what the match itself proves («El mismo» teléfono / correo); everything else says
 * «No visible desde aquí» (S5: never more than name and branch). Never money.
 */
import { formatAddress } from '@/core/shared/utils/formatAddress'
import type { CompareSideFields, DecisionCompare, DecisionCompareSide, InboxPair, MatchedBy } from '../interfaces/customer-links.types'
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
  /** «Igual», «Distinto» or «—» when a side cannot be read (or the field is not compared). */
  same: 'Igual' | 'Distinto' | '—'
  /** The other side's value is not readable from here (S5). */
  otherHidden: boolean
}

export const COMPARE_HIDDEN = 'No visible desde aquí'
const PHONE_REDACTED = 'Sin permiso para ver el teléfono'
const EMPTY = '—'
const MATCHED = 'El mismo'

const SHORT_DATE = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Mexico_City' })

/** «2 jun 2024» (no time: an account date, not an event). */
export function compareShortDate(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : SHORT_DATE.format(date).replace(/\./g, '')
}

/** One side's value of a field: its text, a normalized form to compare (`null` = nothing to compare), and whether it is hidden. */
type SideValue = { text: string; norm: string | null; hidden: boolean }

const HIDDEN_VALUE: SideValue = { text: COMPARE_HIDDEN, norm: null, hidden: true }
const plain = (value: string | null): SideValue => ({ text: value ?? EMPTY, norm: value ? value.trim().toLowerCase() : null, hidden: false })

function phoneOf(fields: CompareSideFields): SideValue {
  const phone = fields.phone
  if (!phone) return { text: EMPTY, norm: null, hidden: false }
  if (phone.kind === 'redacted') return { text: PHONE_REDACTED, norm: null, hidden: false }
  const digits = `${phone.phoneCountryCode ?? ''}${phone.phone}`.replace(/\D/g, '')
  return { text: formatCustomerPhone(phone.phoneCountryCode, phone.phone), norm: digits, hidden: false }
}

function petsText(count: number | null): string {
  if (count === null) return EMPTY
  return count === 0 ? 'Sin mascotas' : count === 1 ? '1 activa' : `${count} activas`
}

type CompareField = 'phone' | 'email' | 'rfc' | 'address' | 'pets' | 'since' | 'last'

/** Values of one side, by field; NONE reads hidden (only the name is known). */
function sideValues(side: DecisionCompareSide): Record<CompareField, SideValue> {
  const fields = side.access === 'READ' ? side.fields : null
  if (!fields) {
    return { phone: HIDDEN_VALUE, email: HIDDEN_VALUE, rfc: HIDDEN_VALUE, address: HIDDEN_VALUE, pets: HIDDEN_VALUE, since: HIDDEN_VALUE, last: HIDDEN_VALUE }
  }
  const address = fields.firstAddress ? formatAddress(fields.firstAddress) : ''
  return {
    phone: phoneOf(fields),
    email: plain(fields.email),
    rfc: plain(fields.rfc),
    address: { text: address || EMPTY, norm: address ? address.toLowerCase() : null, hidden: false },
    pets: { text: petsText(fields.petsCount), norm: fields.petsCount === null ? null : String(fields.petsCount), hidden: false },
    since: { text: compareShortDate(fields.createdAt) ?? EMPTY, norm: null, hidden: false },
    // Each side's last purchase is in its own branch (L15 info): said per side, never «aquí».
    last: { text: `${compareShortDate(fields.lastPurchaseAt) ?? 'Sin compras'} en ${side.branchName}`, norm: null, hidden: false },
  }
}

function sameOf(here: SideValue, other: SideValue): CompareRow['same'] {
  if (here.hidden || other.hidden) return '—'
  // A redacted phone is never compared; two empty values are not «Igual».
  if (here.text === PHONE_REDACTED || other.text === PHONE_REDACTED) return '—'
  if (here.norm === null && other.norm === null) return '—'
  return here.norm === other.norm ? 'Igual' : 'Distinto'
}

/**
 * §5.4 compare: both customers side by side. This branch is always readable; the other side shows
 * what its access allows — with `NONE` only the name (S5) plus what the match itself proves («El
 * mismo» teléfono / correo). Dates are short and never compared; money never appears.
 */
export function compareRows(compare: DecisionCompare): CompareRow[] {
  const [hereSide, otherSide] = compare.sides
  const here = sideValues(hereSide)
  const other = sideValues(otherSide)
  const row = (label: string, field: CompareField, compared = true): CompareRow => {
    const mine = here[field]
    const theirs = other[field]
    // The match proves the field even when the other side cannot be read.
    const proven = (field === 'phone' && compare.matchedBy.includes('PHONE')) || (field === 'email' && compare.matchedBy.includes('EMAIL'))
    if (theirs.hidden && proven) return { label, here: mine.text, other: MATCHED, same: 'Igual', otherHidden: false }
    return { label, here: mine.text, other: theirs.text, same: compared ? sameOf(mine, theirs) : '—', otherHidden: theirs.hidden }
  }
  const sameName = hereSide.customerName.trim().toLowerCase() === otherSide.customerName.trim().toLowerCase()
  return [
    { label: 'Nombre', here: hereSide.customerName, other: otherSide.customerName, same: sameName ? 'Igual' : 'Distinto', otherHidden: false },
    row('Teléfono', 'phone'),
    row('Correo', 'email'),
    row('RFC', 'rfc'),
    row('Dirección principal', 'address'),
    row('Mascotas', 'pets'),
    row('Cliente desde', 'since', false),
    row('Última compra', 'last', false),
  ]
}
