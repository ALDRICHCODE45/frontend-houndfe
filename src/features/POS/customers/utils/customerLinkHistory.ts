/**
 * linked-customers T4 (S5; handoff 76 §7.1, same reading as products §8.1): one «Historial de
 * sucursales» event as one line in words with one verb («Creó una copia en Sucursal Norte»,
 * «Aplicó Teléfono y Notas en Sucursal Norte», «Marcó «Es otro cliente» con …»), short details
 * and who did it. The history stores key names, never values (nor money).
 *
 * Names are never invented: the other customer's name only as the server sends it (always, by the
 * owner's S5 rule «nombre y sucursal»), «un cliente eliminado» when it is null and the side had a
 * customer, and the branch alone when there was none (a copy not created).
 */
import type { CustomerHistoryEvent, CustomerHistorySide } from '../interfaces/customer-links.types'
import { joinNames } from './linkedCustomers'
import { linkedCustomerKeyLabel } from './customerLinkedApply'

export interface CustomerHistoryContext {
  /** This customer (the history is read from its page). */
  customerId: string
  /** The session branch. */
  tenantId: string
}

export type CustomerHistoryTone = 'neutral' | 'warning' | 'danger'

export interface CustomerHistoryEventView {
  title: string
  details: string[]
  /** «por Ana López», «por un usuario». */
  who: string
  tone: CustomerHistoryTone
  icon: string
}

const REASONS: Record<string, string> = {
  NOT_A_MEMBER: 'sin acceso a esa sucursal',
  NO_PERMISSION: 'sin permiso en esa sucursal',
  TENANT_INACTIVE: 'sucursal inactiva',
  ALREADY_LINKED: 'ya estaba vinculado',
  POSSIBLE_DUPLICATE: 'ya había un cliente con el mismo teléfono o correo',
  AMBIGUOUS_DUPLICATE: 'había varios clientes con el mismo teléfono o correo',
  NOT_LINKED: 'ya no estaba vinculado',
  CONFLICT: 'cambió mientras se editaba',
  NOT_FOUND: 'el cliente ya no existía',
  BRANCH_TWICE: 'dos clientes de la misma sucursal',
  TOO_FEW_MEMBERS: 'faltaba un cliente de otra sucursal',
  SESSION_BRANCH_REQUIRED: 'faltaba el cliente de esta sucursal',
  GROUP_CONFLICT: 'quedarían dos clientes de una sucursal juntos',
}

/** The skip reason (and its code) as the end of a line. */
export function customerHistoryReasonText(reason: string | null, code: string | null): string {
  if (code === 'GROUP_CONFLICT') return REASONS.GROUP_CONFLICT!
  if (reason && REASONS[reason]) return REASONS[reason]
  if (reason === 'VALIDATION') return 'no pasó la revisión'
  return 'otro motivo'
}

const ICONS: Record<CustomerHistoryEvent['op'], string> = {
  COPY: 'i-lucide-copy',
  APPLY: 'i-lucide-pencil-line',
  LINK: 'i-lucide-link',
  UNLINK: 'i-lucide-unlink',
  DECISION: 'i-lucide-users',
  UNKNOWN: 'i-lucide-history',
}

const isHere = (side: CustomerHistorySide, context: CustomerHistoryContext) =>
  side.customerId === context.customerId && side.tenantId === context.tenantId

function direction(event: CustomerHistoryEvent, context: CustomerHistoryContext): { incoming: boolean; other: CustomerHistorySide | null } {
  const { source, target } = event
  if (!target) return { incoming: false, other: null }
  if (isHere(source, context)) return { incoming: false, other: target }
  if (isHere(target, context)) return { incoming: true, other: source }
  if (target.tenantId === context.tenantId && source.tenantId !== context.tenantId) return { incoming: true, other: source }
  return { incoming: false, other: target }
}

/** «Roberto P. (Sucursal Norte)», «un cliente eliminado (Sucursal Norte)» or «Sucursal Norte». */
function customerAt(side: CustomerHistorySide | null): string {
  if (!side) return 'otra sucursal'
  if (side.customerName) return `${side.customerName} (${side.name})`
  return `un cliente eliminado (${side.name})`
}

const labels = (keys: readonly string[]) => joinNames([...new Set(keys.map(linkedCustomerKeyLabel))])

/** «Nombre, Teléfono, 1 dirección y 2 mascotas». */
function copiedText(keys: readonly string[]): string {
  const fields = [...new Set(keys.filter((key) => !key.startsWith('addAddress:') && !key.startsWith('addPet:')).map(linkedCustomerKeyLabel))]
  const addresses = keys.filter((key) => key.startsWith('addAddress:')).length
  const pets = keys.filter((key) => key.startsWith('addPet:')).length
  const parts = [
    ...fields,
    ...(addresses ? [addresses === 1 ? '1 dirección' : `${addresses} direcciones`] : []),
    ...(pets ? [pets === 1 ? '1 mascota' : `${pets} mascotas`] : []),
  ]
  return joinNames(parts)
}

function toneOf(event: CustomerHistoryEvent): CustomerHistoryTone {
  if (event.status === 'FAILED') return 'danger'
  if (event.status === 'SKIPPED') return 'warning'
  return 'neutral'
}

export function customerHistoryEventView(event: CustomerHistoryEvent, context: CustomerHistoryContext): CustomerHistoryEventView {
  const { incoming, other } = direction(event, context)
  const branch = other?.name ?? 'otra sucursal'
  const where = incoming ? `desde ${branch}` : `en ${branch}`
  const reason = customerHistoryReasonText(event.reason, event.code)
  const details: string[] = []
  let title: string

  switch (event.op) {
    case 'COPY':
      if (event.status === 'CREATED') title = incoming ? `Se creó como copia de ${customerAt(other)}` : `Creó una copia en ${branch}`
      else if (event.status === 'LINKED') title = `Vinculó con ${customerAt(other)} en vez de crear una copia`
      else if (event.status === 'SKIPPED') title = `Copia ${where} omitida: ${reason}`
      else if (event.status === 'FAILED') title = `Falló la copia ${where}`
      else title = `Copia ${where}`
      if (event.keys.applied.length > 0) {
        details.push(`${event.status === 'CREATED' ? 'Copió' : 'Se intentó copiar'}: ${copiedText(event.keys.applied)}`)
      }
      break
    case 'APPLY': {
      const keys = event.keys.applied
      if (event.status === 'APPLIED') title = keys.length > 0 ? `Aplicó ${labels(keys)} ${where}` : `Aplicó cambios ${where}`
      else if (event.status === 'UNCHANGED') title = `Sin cambios ${where}`
      else if (event.status === 'SKIPPED') title = `Omitido ${where}: ${reason}`
      else if (event.status === 'FAILED') title = `Falló ${where}`
      else title = `Cambios ${where}`
      if (keys.length > 0 && event.status === 'UNCHANGED') details.push(`Ya tenía los mismos valores: ${labels(keys)}`)
      if (keys.length > 0 && (event.status === 'SKIPPED' || event.status === 'FAILED')) details.push(`Se intentó: ${labels(keys)}`)
      if (event.keys.excluded.length > 0) details.push(`Sin aplicar: ${labels(event.keys.excluded)}`)
      break
    }
    case 'LINK': {
      // One event per branch involved: the one of this customer itself says only that it was linked.
      const self = !other || isHere(other, context)
      if (event.status === 'LINKED') title = self ? 'Vinculó este cliente con otras sucursales' : `Vinculó con ${customerAt(other)}`
      else if (event.status === 'SKIPPED') title = `Vínculo con ${customerAt(other)} omitido: ${reason}`
      else if (event.status === 'FAILED') title = `Falló el vínculo con ${customerAt(other)}`
      else title = `Vínculo con ${customerAt(other)}`
      break
    }
    case 'UNLINK': {
      // Source and target are the same customer (the one that left the group).
      const side = event.target ?? event.source
      if (isHere(side, context) || side.tenantId === context.tenantId) title = 'Desvinculó este cliente'
      else if (side.customerName) title = `Desvinculó a ${side.customerName} de ${side.name}`
      else title = `Desvinculó un cliente de ${side.name}`
      break
    }
    case 'DECISION':
      if (event.status === 'DISTINCT') title = `Marcó «Es otro cliente» con ${customerAt(other)}`
      else if (event.status === 'PENDING') title = `Dejó para decidir después si es el mismo que ${customerAt(other)}`
      else if (event.status === 'RESOLVED_SAME') title = `Confirmó que es el mismo cliente que ${customerAt(other)}`
      else if (event.status === 'UNDONE') title = `Deshizo la decisión con ${customerAt(other)}`
      else title = `Decisión con ${customerAt(other)}`
      break
    default:
      title = `Movimiento con ${customerAt(other)}`
  }

  if (event.warnings.includes('POSSIBLE_DUPLICATE_THERE')) details.push('Allí ya había otro cliente con ese teléfono o correo.')
  return { title, details, who: event.byName ? `por ${event.byName}` : 'por un usuario', tone: toneOf(event), icon: ICONS[event.op] }
}

/**
 * The events to list: a LINK of this customer to itself (§7.1 writes one per branch involved) is
 * dropped when the same link, at the same moment, has a line that names the other customer.
 */
export function visibleHistoryEvents(events: readonly CustomerHistoryEvent[], context: CustomerHistoryContext): CustomerHistoryEvent[] {
  const named = new Set(
    events
      .filter((event) => event.op === 'LINK' && event.target && !(isHere(event.source, context) && isHere(event.target, context)))
      .map((event) => event.at),
  )
  return events.filter((event) => {
    const self = event.op === 'LINK' && event.target && isHere(event.source, context) && isHere(event.target, context)
    return !(self && named.has(event.at))
  })
}
