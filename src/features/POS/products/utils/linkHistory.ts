/**
 * linked-products T7 (S5, S6; handoff 75 §8.1): one link-history event as one line in words, one
 * verb («Creó una copia en Sucursal Norte», «Aplicó Precio de venta en Sucursal Norte»), plus short
 * detail lines (excluded keys, what was tried, warnings) and who did it.
 *
 * The other side's product name shows only when the server sends it: `productId` null means it is
 * not visible to this user (branch name only); `productId` with `productName` null means that
 * product was deleted. Key labels reuse `linkedFieldLabel` (variant names by link key here).
 */
import { MEXICO_CITY_TIME_ZONE } from '@/core/shared/utils/mexicoCityCalendar'
import type { LinkHistoryEvent, LinkHistorySide } from '../interfaces/product-links.types'
import { linkedFieldLabel, type LinkedFieldContext } from './linkedBranches'
import { joinBranchNames } from './linkedCreate'

export interface LinkHistoryContext extends LinkedFieldContext {
  /** This product (the history is read from its detail). */
  productId: string
  /** The session branch. */
  tenantId: string
}

export type LinkHistoryTone = 'neutral' | 'warning' | 'danger'

export interface LinkHistoryEventView {
  title: string
  details: string[]
  /** «por Ana López», «por un usuario». */
  who: string
  tone: LinkHistoryTone
  icon: string
}

const REASONS: Record<string, string> = {
  SKU_TAKEN: 'SKU ya usado',
  BARCODE_TAKEN: 'código de barras ya usado',
  ALREADY_LINKED: 'ya estaba vinculado',
  NOT_A_MEMBER: 'sin acceso a esa sucursal',
  NO_PERMISSION: 'sin permiso en esa sucursal',
  TENANT_INACTIVE: 'sucursal inactiva',
  NOT_LINKED: 'ya no estaba vinculado',
  CONFLICT: 'cambió mientras se editaba',
  VARIANT_NOT_LINKED: 'una variante no estaba vinculada',
  NOT_FOUND: 'el producto ya no existía',
  BRANCH_TWICE: 'dos productos de la misma sucursal',
  TOO_FEW_MEMBERS: 'faltaba un producto de otra sucursal',
  GROUP_CONFLICT: 'ya estaban en grupos distintos',
}

const VALIDATION_CODES: Record<string, string> = {
  LINKED_VARIANT_HAS_STOCK: 'la variante tenía stock',
  LINKED_STOCK_NOT_PROPAGATED: 'el producto no tenía variantes allí',
  IMAGES_NOT_COPIED: 'no se pudieron copiar las imágenes',
}

/** The skip reason (and its code) as the end of a line: «SKU ya usado», «la variante tenía stock». */
export function linkHistoryReasonText(reason: string | null, code: string | null): string {
  if (reason && REASONS[reason]) return REASONS[reason]
  if (code && VALIDATION_CODES[code]) return VALIDATION_CODES[code]
  if (reason === 'VALIDATION') return 'no pasó la revisión'
  return 'otro motivo'
}

const WARNINGS: Record<string, string> = {
  IMAGES_NOT_COPIED: 'Las imágenes no se copiaron.',
  COST_NOT_COPIED: 'El costo no se copió: faltaba permiso para ver el costo.',
}

const ICONS: Record<LinkHistoryEvent['op'], string> = {
  COPY: 'i-lucide-copy',
  APPLY: 'i-lucide-pencil-line',
  LINK: 'i-lucide-link',
  UNLINK: 'i-lucide-unlink',
  PAIR_VARIANTS: 'i-lucide-link-2',
  DISMISS: 'i-lucide-ban',
  UNDISMISS: 'i-lucide-undo-2',
  UNKNOWN: 'i-lucide-history',
}

const isHere = (side: LinkHistorySide, context: LinkHistoryContext) => side.productId === context.productId

/** Which side is the other one, and whether the event came into this product. */
function direction(event: LinkHistoryEvent, context: LinkHistoryContext): { incoming: boolean; other: LinkHistorySide | null } {
  const { source, target } = event
  if (!target) return { incoming: false, other: null }
  if (isHere(source, context)) return { incoming: false, other: target }
  if (isHere(target, context)) return { incoming: true, other: source }
  // An older event without this product's id: the side in this branch is «here».
  if (target.tenantId === context.tenantId && source.tenantId !== context.tenantId) return { incoming: true, other: source }
  return { incoming: false, other: target }
}

const deleted = (side: LinkHistorySide) => side.productId !== null && side.productName === null

/** «Croquetas 2 kg (Sucursal Norte)», «un producto eliminado (Sucursal Norte)» or «Sucursal Norte». */
function productAt(side: LinkHistorySide | null): string {
  if (!side) return 'otra sucursal'
  if (side.productName) return `${side.productName} (${side.name})`
  if (deleted(side)) return `un producto eliminado (${side.name})`
  return side.name
}

const labels = (keys: readonly string[], context: LinkHistoryContext) =>
  joinBranchNames([...new Set(keys.map((key) => linkedFieldLabel(key, context)))])

function variantsText(linkKeys: readonly string[], context: LinkHistoryContext): string {
  if (linkKeys.length === 0) return 'Sin cambios en las parejas'
  const names = linkKeys.map((key) => context.variantName?.(key) ?? null).filter((name): name is string => Boolean(name))
  const unnamed = linkKeys.length - names.length
  if (names.length === 0) return unnamed === 1 ? '1 variante' : `${unnamed} variantes`
  return `Variantes: ${joinBranchNames(unnamed > 0 ? [...names, `${unnamed} más`] : names)}`
}

function whoText(event: LinkHistoryEvent): string {
  return event.by?.name ? `por ${event.by.name}` : 'por un usuario'
}

function toneOf(event: LinkHistoryEvent): LinkHistoryTone {
  if (event.status === 'FAILED') return 'danger'
  if (event.status === 'SKIPPED') return 'warning'
  return 'neutral'
}

export function linkHistoryEventView(event: LinkHistoryEvent, context: LinkHistoryContext): LinkHistoryEventView {
  const { incoming, other } = direction(event, context)
  const branch = other?.name ?? 'otra sucursal'
  const where = incoming ? `desde ${branch}` : `en ${branch}`
  const reason = linkHistoryReasonText(event.reason, event.code)
  const details: string[] = []
  let title: string

  switch (event.op) {
    case 'COPY':
      if (event.status === 'CREATED') title = incoming ? `Creó este producto como copia de ${branch}` : `Creó una copia en ${branch}`
      else if (event.status === 'SKIPPED') title = `Copia ${where} omitida: ${reason}`
      else if (event.status === 'FAILED') title = `Falló la copia ${where}`
      else title = `Copia ${where}`
      if (other && deleted(other)) details.push(`El producto de ${branch} ya fue eliminado.`)
      break
    case 'APPLY': {
      const keys = event.keys.applied
      if (event.status === 'APPLIED') title = keys.length > 0 ? `Aplicó ${labels(keys, context)} ${where}` : `Aplicó cambios ${where}`
      else if (event.status === 'UNCHANGED') title = `Sin cambios ${where}`
      else if (event.status === 'SKIPPED') title = `Omitido ${where}: ${reason}`
      else if (event.status === 'FAILED') title = `Falló ${where}`
      else title = `Cambios ${where}`
      if (keys.length > 0 && event.status === 'UNCHANGED') details.push(`Ya tenía los mismos valores: ${labels(keys, context)}`)
      if (keys.length > 0 && (event.status === 'SKIPPED' || event.status === 'FAILED')) details.push(`Se intentó: ${labels(keys, context)}`)
      if (event.keys.excluded.length > 0) details.push(`Sin aplicar: ${labels(event.keys.excluded, context)}`)
      if (other && deleted(other)) details.push(`El producto de ${branch} ya fue eliminado.`)
      break
    }
    case 'LINK':
      if (event.status === 'LINKED') title = `Vinculó con ${productAt(other)}`
      else if (event.status === 'SKIPPED') title = `Vínculo con ${productAt(other)} omitido: ${reason}`
      else if (event.status === 'FAILED') title = `Falló el vínculo con ${productAt(other)}`
      else title = `Vínculo con ${productAt(other)}`
      break
    case 'UNLINK': {
      // Source and target are the same product.
      const side = event.target ?? event.source
      if (isHere(side, context) || side.tenantId === context.tenantId) title = 'Desvinculó este producto'
      else if (side.productName) title = `Desvinculó ${side.productName} de ${side.name}`
      else title = `Desvinculó el producto de ${side.name}`
      break
    }
    case 'PAIR_VARIANTS':
      title = `Emparejó variantes con ${productAt(other)}`
      details.push(variantsText(event.keys.applied, context))
      break
    case 'DISMISS':
      title = `Marcó «No son el mismo» con ${productAt(other)}`
      break
    case 'UNDISMISS':
      title = `Deshizo «No son el mismo» con ${productAt(other)}`
      break
    default:
      title = `Movimiento con ${productAt(other)}`
  }

  for (const warning of event.warnings) if (WARNINGS[warning]) details.push(WARNINGS[warning])
  return { title, details, who: whoText(event), tone: toneOf(event), icon: ICONS[event.op] }
}

const FULL_DATE = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: MEXICO_CITY_TIME_ZONE,
})

/** The full date for the short date's `title`: «2 de noviembre de 2026, 20:43» (built from parts,
 * so every ICU version writes the same). */
export function linkHistoryFullDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const parts = FULL_DATE.formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('day')} de ${part('month')} de ${part('year')}, ${part('hour')}:${part('minute')}`
}
