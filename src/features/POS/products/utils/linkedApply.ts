/**
 * linked-products T4 (S4, handoff 75 §5, §7; artboard 04 «¿Aplicar también en…?»): pure helpers of
 * «apply an edit to the linked branches».
 *
 *   - the §5.1 change keys of an edit (product form diff, variant PATCH), never stock;
 *   - values in words («$720.00», «Sí», «Alimento»…) in the preview's value shape (§5.2);
 *   - one dialog row per branch: selectable or disabled with the reason in words, the own-value
 *     warning («Norte tiene precio propio: $720.00 → quedará $749.00»), the keys «Ver detalle» may
 *     exclude, and the ones always excluded (a cost the user may not see there, a variant that is
 *     not linked there);
 *   - the apply targets for the dialog and for the ALL_EXCEPT_OWN / ALL preferences;
 *   - each per-branch result in words (§5.3), with the action it offers.
 */
import { currencyFormatter } from '@/core/shared/utils/currency.utils'
import type {
  LinkedApplyMode,
  LinkedApplyResult,
  LinkedApplyTarget,
  LinkedFieldPreview,
  LinkedPreview,
  LinkedPreviewBranch,
} from '../interfaces/product-links.types'
import type { ProductFormInput, UpdateVariantPayload } from '../interfaces/product.types'
import { IEPS_OPTIONS, IVA_OPTIONS, moneyTextToCents } from '../composables/useProductForm'
import { linkedFieldLabel, type LinkedFieldContext } from './linkedBranches'
import { joinBranchNames } from './linkedCreate'

// ── Keys (§5.1) ──────────────────────────────────────────────────────────────

const STOCK_FIELDS = new Set(['quantity', 'lots', 'initialStock', 'stockOnHand', 'availableToSell', 'hasVariants'])

/** Stock never propagates (§5.1, §10 LINKED_STOCK_NOT_PROPAGATED). */
export function isLinkedStockKey(key: string): boolean {
  if (STOCK_FIELDS.has(key)) return true
  const field = /^variant:[^:]+:([^:]+)$/.exec(key)?.[1]
  return field !== undefined && STOCK_FIELDS.has(field)
}

/** Cost keys need `read:ProductCost` here to be applied (§5.3, 403 LINKED_COST_NOT_READABLE). */
export function isLinkedCostKey(key: string): boolean {
  return key === 'purchaseCost' || /^variant:[^:]+:purchaseCost$/.test(key)
}

const OPERATION_KEY = /^(archiveProduct|restoreProduct|addVariant:.+|removeVariant:.+)$/

/** Without stock keys and repeats; `archiveProduct` and `restoreProduct` never together (the last wins). */
export function sanitizeLinkedChanges(keys: readonly string[]): string[] {
  const out: string[] = []
  for (const key of keys) {
    if (!key || isLinkedStockKey(key) || out.includes(key)) continue
    if (key === 'archiveProduct' || key === 'restoreProduct') {
      const other = key === 'archiveProduct' ? 'restoreProduct' : 'archiveProduct'
      const index = out.indexOf(other)
      if (index >= 0) out.splice(index, 1)
    }
    out.push(key)
  }
  return out
}

// ── Product form → keys and values ───────────────────────────────────────────

const PLAIN_FORM_FIELDS = [
  'name',
  'type',
  'sku',
  'barcode',
  'categoryId',
  'brandId',
  'description',
  'location',
  'satKey',
  'unit',
  'minQuantity',
  'useStock',
  'useLotsAndExpirations',
  'sellInPos',
  'includeInOnlineCatalog',
  'hidePriceInOnlineCatalog',
  'supportedCatalogPriceListIds',
  'onlineStockPresentation',
  'onlineStockPresentationCustomQty',
  'requiresPrescription',
  'chargeProductTaxes',
  'ivaRate',
  'iepsRate',
] as const

const blankToNull = (value: unknown) => {
  if (typeof value !== 'string') return value ?? null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** The form in the preview's value shape (§5.2), keyed by §5.1 key: the «ahora» of the dialog. */
export function productFormLinkedValues(form: ProductFormInput): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const field of PLAIN_FORM_FIELDS) {
    const value = (form as unknown as Record<string, unknown>)[field]
    values[field] = Array.isArray(value) ? [...value] : blankToNull(value)
  }
  values.hidePriceInOnlineCatalog = form.hidePriceInOnlineCatalog ?? false
  values.supportedCatalogPriceListIds = [...(form.supportedCatalogPriceListIds ?? [])]
  values.priceCents = moneyTextToCents(form.price) ?? 0
  const cost = moneyTextToCents(form.purchaseCost) ?? 0
  values.purchaseCost = {
    mode: form.purchaseCostMode,
    netCents: form.purchaseCostMode === 'NET' ? cost : null,
    grossCents: form.purchaseCostMode === 'GROSS' ? cost : null,
  }
  values.serviceDetail = form.serviceDetail
    ? { capacity: form.serviceDetail.capacity ?? null, notes: blankToNull(form.serviceDetail.notes) }
    : null
  return values
}

/** §5.1 keys whose value differs between two states of the product form. Never stock. */
export function productFormChangeKeys(
  before: ProductFormInput,
  after: ProductFormInput,
  options: { ignore?: readonly string[] } = {},
): string[] {
  const a = productFormLinkedValues(before)
  const b = productFormLinkedValues(after)
  const ignore = new Set(options.ignore ?? [])
  return Object.keys(b).filter((key) => !ignore.has(key) && JSON.stringify(a[key]) !== JSON.stringify(b[key]))
}

const VARIANT_PATCH_KEYS: Record<string, string> = {
  name: 'name',
  sku: 'sku',
  barcode: 'barcode',
  minQuantity: 'minQuantity',
  priceCents: 'priceCents',
  purchaseNetCostCents: 'purchaseCost',
}

/** The keys of a variant PATCH (`variant:<linkKey>:<field>`); never its stock. */
export function variantPatchChangeKeys(variantLinkKey: string, payload: UpdateVariantPayload): string[] {
  return Object.keys(payload)
    .map((field) => VARIANT_PATCH_KEYS[field])
    .filter((field): field is string => Boolean(field))
    .map((field) => `variant:${variantLinkKey}:${field}`)
}

// ── Values in words ──────────────────────────────────────────────────────────

export interface LinkedValueContext extends LinkedFieldContext {}

const money = (cents: number) => currencyFormatter.format(cents / 100)
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const numberOr = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const CLIP = 40
const clip = (text: string) => (text.length > CLIP ? `${text.slice(0, CLIP - 1).trimEnd()}…` : text)

/**
 * Two texts of one change, each at most ~40 characters. When they share a long start (a name
 * edited at its end), both are cut from a little before where they first differ, at a word if one
 * is close, so the change stays visible: «…20261212100100 paginado 3» → «…20261212100100 paginado light-1440».
 */
export function clipChangePair(before: string, after: string): [string, string] {
  if (before.length <= CLIP && after.length <= CLIP) return [before, after]
  // Equal values have no difference to centre on: show their start.
  if (before === after) return [clip(before), clip(after)]
  let shared = 0
  while (shared < before.length && shared < after.length && before[shared] === after[shared]) shared += 1
  if (shared < CLIP - 15) return [clip(before), clip(after)]
  let start = shared - 15
  const space = before.lastIndexOf(' ', start)
  if (space >= 0 && space > shared - 30) start = space + 1
  // A word joiner keeps the leading «…» on the same line as the text it cuts.
  const windowOf = (text: string) => {
    const rest = text.slice(start)
    return rest.length > CLIP - 1 ? `…\u2060${rest.slice(0, CLIP - 2).trimEnd()}…` : `…\u2060${rest}`
  }
  return [windowOf(before), windowOf(after)]
}

function priceText(value: unknown): string {
  if (!isRecord(value)) return typeof value === 'number' ? money(value) : 'Sin precio'
  const cents = numberOr(value.priceCents) ?? 0
  const tiers = Array.isArray(value.tiers) ? value.tiers.length : 0
  if (tiers === 0) return money(cents)
  return `${money(cents)} · ${tiers} ${tiers === 1 ? 'escalonado' : 'escalonados'}`
}

function costText(value: unknown): string {
  if (typeof value === 'number') return money(value)
  if (!isRecord(value)) return '—'
  const net = numberOr(value.netCents)
  const gross = numberOr(value.grossCents)
  const cents = value.mode === 'GROSS' ? gross ?? net : net ?? gross
  return cents === null ? '—' : money(cents)
}

const RATE_LABELS: Record<string, string> = Object.fromEntries(
  [...IVA_OPTIONS, ...IEPS_OPTIONS].map((option) => [option.value, option.label]),
)

/** A §5.1 key's value (preview shape) in words. */
export function linkedValueText(key: string, value: unknown, context: LinkedValueContext = {}): string {
  return valueText(key, value, context, clip)
}

/** Like `linkedValueText`, but a plain text value is not cut: for `clipChangePair`. */
function fullValueText(key: string, value: unknown, context: LinkedValueContext = {}): string {
  return valueText(key, value, context, (text) => text)
}

function valueText(key: string, value: unknown, context: LinkedValueContext, cut: (text: string) => string): string {
  const field = /^variant:[^:]+:(.+)$/.exec(key)?.[1] ?? key
  if (key === 'archiveProduct' || key === 'restoreProduct') return value === true ? 'Archivado' : 'Activo'
  if (key.startsWith('removeVariant:')) return isRecord(value) && typeof value.name === 'string' ? value.name : 'Eliminada'
  if (key.startsWith('addVariant:')) return isRecord(value) && typeof value.name === 'string' ? value.name : 'No está'
  if (key === 'images') {
    const count = Array.isArray(value) ? value.length : 0
    if (count === 0) return 'Sin imágenes'
    return count === 1 ? '1 imagen' : `${count} imágenes`
  }
  if (key.startsWith('priceList:') || field.startsWith('price:')) return priceText(value)
  if (field === 'priceCents') return typeof value === 'number' ? money(value) : '—'
  if (field === 'purchaseCost') return costText(value)
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (key === 'categoryId' && typeof value === 'string') return context.categoryName?.(value) ?? 'Otra categoría'
  if (key === 'brandId' && typeof value === 'string') return context.brandName?.(value) ?? 'Otra marca'
  if (key === 'ivaRate' || key === 'iepsRate') return RATE_LABELS[String(value)] ?? String(value)
  if (key === 'type') return value === 'SERVICE' ? 'Servicio' : 'Producto'
  if (key === 'supportedCatalogPriceListIds' && Array.isArray(value)) {
    if (value.length === 0) return 'Ninguna'
    return joinBranchNames(value.map((id) => context.priceListName?.(String(id)) ?? 'otra lista'))
  }
  if (key === 'serviceDetail' && isRecord(value)) {
    const parts = [
      typeof value.capacity === 'number' ? `Capacidad ${value.capacity}` : null,
      typeof value.notes === 'string' && value.notes ? clip(value.notes) : null,
    ].filter(Boolean)
    return parts.length > 0 ? parts.join(' · ') : '—'
  }
  if (isRecord(value) && typeof value.name === 'string') return value.name
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') return cut(value)
  return '—'
}

// ── «Tus cambios en Centro» ──────────────────────────────────────────────────

export interface LinkedChangeRow {
  key: string
  label: string
  before: string
  after: string
}

/** Where the «ahora» of a key comes from: the form, or the saved source for operations / after saving. */
function afterValueOf(
  key: string,
  after: Readonly<Record<string, unknown>>,
  source: LinkedPreview['source'],
  afterSave: boolean,
): { known: boolean; value: unknown } {
  if (key in after) return { known: true, value: after[key] }
  if (afterSave || OPERATION_KEY.test(key) || key === 'images') {
    if (key in source.values) return { known: true, value: source.values[key] }
  }
  return { known: false, value: undefined }
}

export function linkedChangeRows(
  changes: readonly string[],
  source: LinkedPreview['source'],
  after: Readonly<Record<string, unknown>>,
  context: LinkedValueContext = {},
  options: { before?: Readonly<Record<string, unknown>>; afterSave?: boolean } = {},
): LinkedChangeRow[] {
  return changes.map((key) => {
    const label = linkedFieldLabel(key, context)
    if (key === 'archiveProduct') return { key, label, before: 'Activo', after: 'Archivado' }
    if (key === 'restoreProduct') return { key, label, before: 'Archivado', after: 'Activo' }
    const next = afterValueOf(key, after, source, options.afterSave ?? false)
    const hidden = source.redacted.includes(key)
    const beforeValue = options.before && key in options.before ? options.before[key] : source.values[key]
    if (hidden) return { key, label, before: 'Oculto', after: 'Oculto' }
    const [before, afterText] = clipChangePair(
      key.startsWith('addVariant:') ? '—' : fullValueText(key, beforeValue, context),
      next.known ? fullValueText(key, next.value, context) : '—',
    )
    return { key, label, before, after: afterText }
  })
}

// ── Dialog rows (one per linked branch) ──────────────────────────────────────

export interface LinkedApplyRowKey {
  key: string
  label: string
  /** What happens to this key there, in words. */
  text: string
  /** That branch has its own value (`sameAsSource: false`). */
  ownValue: boolean
  /** «Ver detalle» may exclude it; false = always excluded (hidden cost, variant not linked). */
  toggleable: boolean
}

export interface LinkedApplyRow {
  tenantId: string
  name: string
  token: string | null
  selectable: boolean
  /** Why it cannot be chosen, in words (null when selectable). */
  reason: string | null
  keys: LinkedApplyRowKey[]
  /** «Norte tiene precio propio: $720.00 → quedará $749.00». */
  warnings: string[]
  /** A one-line explanation when there is no warning. */
  summary: string | null
  /** Keys never applied there. */
  forcedExcluded: string[]
}

export interface LinkedRowsInput {
  changes: readonly string[]
  after: Readonly<Record<string, unknown>>
  context?: LinkedValueContext
  /** The source is already saved (add variant, «Revisar de nuevo»): «ahora» = the saved source. */
  afterSave?: boolean
  /**
   * T6: the source values before the change (preview shape), when the source is already saved. A
   * branch that still has that value is not «own»: it just has not received the change yet.
   */
  before?: Readonly<Record<string, unknown>>
}

function normalizedLinkedValue(key: string, value: unknown): unknown {
  if (value === undefined || value === '') return null
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim()
  // A variant price of 0 without tiers is «no own price» (null in the preview).
  if (PRICE_KEY.test(key) && isRecord(value)) {
    const tiers = Array.isArray(value.tiers) ? value.tiers : []
    if ((numberOr(value.priceCents) ?? 0) === 0 && tiers.length === 0) return null
    return { priceCents: numberOr(value.priceCents) ?? 0, tiers: tiers.map((tier) => (isRecord(tier) ? { minQuantity: tier.minQuantity, priceCents: tier.priceCents } : tier)) }
  }
  return value
}

/** T6: two values of a §5.1 key (preview shape) are the same, ignoring blanks and key order. */
export function linkedValuesEqual(key: string, a: unknown, b: unknown): boolean {
  const stable = (value: unknown): string =>
    JSON.stringify(value, (_k, item: unknown) =>
      isRecord(item) ? Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]])) : item,
    )
  return stable(normalizedLinkedValue(key, a)) === stable(normalizedLinkedValue(key, b))
}

const PRICE_KEY = /^(priceCents|priceList:.+|variant:[^:]+:(priceCents|price:.+))$/

function ownValueWarning(name: string, key: string, label: string, there: string, next: string | null): string {
  const tail = next === null ? '' : ` → quedará ${next}`
  if (key === 'images') return `${name} tiene imágenes propias: se reemplazarán por las de aquí`
  if (key === 'priceCents') return `${name} tiene precio propio: ${there}${tail}`
  if (key.startsWith('priceList:')) return `${name} tiene precio propio en ${label.replace(/^Precio en /, '')}: ${there}${tail}`
  if (PRICE_KEY.test(key)) return `${name} tiene precio propio en «${label}»: ${there}${tail}`
  return `${name} tiene un valor propio en «${label}»: ${there}${tail}`
}

function variantNameOf(key: string, context: LinkedValueContext): string {
  const linkKey = /^(?:variant|removeVariant):([^:]+)/.exec(key)?.[1]
  return (linkKey && context.variantName?.(linkKey)) || 'La variante'
}

function rowReason(branch: LinkedPreviewBranch, changes: readonly string[]): string | null {
  const onlyRemovals = changes.length > 0 && changes.every((key) => key.startsWith('removeVariant:'))
  const verb = onlyRemovals ? 'eliminar' : 'editar'
  switch (branch.skipReason) {
    case 'NOT_A_MEMBER':
      return `No perteneces a ${branch.name}: se queda como está.`
    case 'TENANT_INACTIVE':
      return `${branch.name} está inactiva: se queda como está.`
    case 'NO_PERMISSION':
      return `No tienes permiso para ${verb} productos en ${branch.name}: se queda como está.`
    case null:
      break
    default:
      return `${branch.name} no puede recibir este cambio: se queda como está.`
  }
  if (branch.access === 'NONE') return `No puedes ver los productos de ${branch.name}: se queda como está.`
  if (branch.access === 'READ' && !onlyRemovals) {
    return `Solo puedes ver los productos de ${branch.name}, no editarlos: se queda como está.`
  }
  return null
}

export function buildLinkedApplyRows(preview: LinkedPreview, input: LinkedRowsInput): LinkedApplyRow[] {
  const context = input.context ?? {}
  return preview.branches.map((branch) => {
    const reason = rowReason(branch, input.changes)
    const keys: LinkedApplyRowKey[] = []
    const warnings: string[] = []
    const forcedExcluded: string[] = []
    let allSame = true
    for (const key of input.changes) {
      const label = linkedFieldLabel(key, context)
      const field: LinkedFieldPreview | undefined = branch.fields[key]
      const next = afterValueOf(key, input.after, preview.source, input.afterSave ?? false)
      const nextText = next.known ? linkedValueText(key, next.value, context) : null
      if (field?.kind === 'redacted' || (isLinkedCostKey(key) && preview.source.redacted.includes(key))) {
        forcedExcluded.push(key)
        keys.push({ key, label, text: `Sin permiso para ver el costo en ${branch.name}: no se aplica ahí`, ownValue: false, toggleable: false })
        continue
      }
      if (field?.kind === 'missing') {
        forcedExcluded.push(key)
        keys.push({
          key,
          label,
          text: `${variantNameOf(key, context)} no está vinculada en ${branch.name}: no se aplica ahí`,
          ownValue: false,
          toggleable: false,
        })
        continue
      }
      if (field?.kind !== 'value') {
        allSame = false
        keys.push({ key, label, text: nextText ? `Quedará ${nextText}` : 'Se aplica', ownValue: false, toggleable: true })
        continue
      }
      const [there, nextClipped] = nextText === null
        ? [linkedValueText(key, field.value, context), null]
        : clipChangePair(fullValueText(key, field.value, context), fullValueText(key, next.value, context))
      const hasBefore = input.before !== undefined && key in input.before
      const sameBefore = hasBefore && linkedValuesEqual(key, field.value, input.before![key])
      const ownValue = field.sameAsSource === false && !sameBefore && !OPERATION_KEY.test(key)
      if (field.sameAsSource !== true && !sameBefore) allSame = false
      if (ownValue) warnings.push(ownValueWarning(branch.name, key, label, there, nextClipped))
      keys.push({ key, label, text: nextClipped ? `${there} → ${nextClipped}` : there, ownValue, toggleable: true })
    }
    const effective = keys.filter((key) => !forcedExcluded.includes(key.key))
    const nothingLeft = reason === null && effective.length === 0
    return {
      tenantId: branch.tenantId,
      name: branch.name,
      token: branch.token,
      selectable: reason === null && !nothingLeft,
      reason: reason ?? (nothingLeft ? `Ningún cambio se puede aplicar en ${branch.name}: se queda como está.` : null),
      keys,
      warnings,
      summary:
        reason === null && !nothingLeft && warnings.length === 0 && allSame
          ? 'Tiene los mismos valores que aquí antes de tu cambio. Quedará igual que aquí.'
          : null,
      forcedExcluded,
    }
  })
}

function targetOf(row: LinkedApplyRow, userExcluded: readonly string[]): LinkedApplyTarget | null {
  const asked = new Set(row.keys.map((key) => key.key))
  const exclude = [...new Set([...row.forcedExcluded, ...userExcluded])].filter((key) => asked.has(key))
  if (row.keys.every((key) => exclude.includes(key.key))) return null
  return {
    tenantId: row.tenantId,
    ...(row.token ? { token: row.token } : {}),
    ...(exclude.length > 0 ? { excludeChanges: exclude } : {}),
  }
}

/** Targets of the dialog: the chosen selectable rows, each with its token and excluded keys. */
export function linkedTargetsFor(
  rows: readonly LinkedApplyRow[],
  selected: readonly string[],
  excluded: Readonly<Record<string, readonly string[]>>,
): LinkedApplyTarget[] {
  return rows
    .filter((row) => row.selectable && selected.includes(row.tenantId))
    .map((row) => targetOf(row, excluded[row.tenantId] ?? []))
    .filter((target): target is LinkedApplyTarget => target !== null)
}

/** Targets without the dialog (§7): every selectable branch; ALL_EXCEPT_OWN keeps its own values. */
export function linkedAutoTargets(rows: readonly LinkedApplyRow[], mode: Extract<LinkedApplyMode, 'ALL' | 'ALL_EXCEPT_OWN'>): LinkedApplyTarget[] {
  return rows
    .filter((row) => row.selectable)
    .map((row) => targetOf(row, mode === 'ALL_EXCEPT_OWN' ? row.keys.filter((key) => key.ownValue).map((key) => key.key) : []))
    .filter((target): target is LinkedApplyTarget => target !== null)
}

// ── Preference (§7) ──────────────────────────────────────────────────────────

export const LINKED_APPLY_MODE_LABELS: Record<LinkedApplyMode, string> = {
  ASK: 'Preguntarme siempre',
  ALL_EXCEPT_OWN: 'Aplicar siempre en todas, salvo valores propios',
  ALL: 'Aplicar siempre en todas (incluso valores propios)',
  NEVER: 'No preguntar',
}

export const LINKED_APPLY_MODE_DESCRIPTIONS: Record<LinkedApplyMode, string> = {
  ASK: 'Te mostramos este aviso cada vez que guardes.',
  ALL_EXCEPT_OWN: 'Sin preguntar. Si otra sucursal tiene su propio valor, lo respeta.',
  ALL: 'Sin preguntar. Copia tus cambios aunque otra sucursal tenga su propio valor.',
  NEVER: 'Guarda solo en la sucursal donde estás.',
}

// ── Results (§5.3) ───────────────────────────────────────────────────────────

export type LinkedApplyTone = 'success' | 'warning' | 'danger' | 'neutral'
/**
 * `retry`: apply again to that branch only (no token); `review`: preview again, then apply;
 * `exclude` (T6, SKU_TAKEN / BARCODE_TAKEN): apply again to that branch without that field.
 */
export type LinkedApplyAction = 'none' | 'retry' | 'review' | 'exclude'

export type LinkedExcludableField = 'sku' | 'barcode'

export interface LinkedApplyResultView {
  tone: LinkedApplyTone
  badge: string
  text: string
  notes: string[]
  action: LinkedApplyAction
  /** With `exclude`: the field left out («Aplicar sin el SKU» / «Aplicar sin el código»). */
  excludeField?: LinkedExcludableField
  /** `UNCHANGED`: it already had those values (success, but nothing was written). */
  unchanged?: true
}

export const LINKED_EXCLUDE_LABELS: Record<LinkedExcludableField, string> = {
  sku: 'Aplicar sin el SKU',
  barcode: 'Aplicar sin el código',
}

/** T6: the keys of `changes` that are that field (`sku`, `variant:<k>:sku`…). */
export function linkedFieldKeys(changes: readonly string[], field: LinkedExcludableField): string[] {
  return changes.filter((key) => key === field || new RegExp(`^variant:[^:]+:${field}$`).test(key))
}

const labelsOf = (keys: readonly string[], context: LinkedValueContext) =>
  joinBranchNames([...new Set(keys.map((key) => linkedFieldLabel(key, context)))])

function conflictText(name: string, fields: Record<string, LinkedFieldPreview> | null, context: LinkedValueContext): string {
  const now = Object.entries(fields ?? {})
    .filter((entry): entry is [string, Extract<LinkedFieldPreview, { kind: 'value' }>] => entry[1].kind === 'value')
    .map(([key, field]) => `${linkedFieldLabel(key, context)} ${linkedValueText(key, field.value, context)}`)
  const current = now.length > 0 ? ` Ahora tiene ${joinBranchNames(now)}.` : ''
  return `${name} cambió mientras editabas.${current} No se cambió nada en ${name}.`
}

export function linkedApplyResultView(result: LinkedApplyResult, name: string, context: LinkedValueContext = {}): LinkedApplyResultView {
  const view = (tone: LinkedApplyTone, badge: string, text: string, action: LinkedApplyAction = 'none'): LinkedApplyResultView => ({
    tone,
    badge,
    text,
    notes: [],
    action,
  })
  switch (result.status) {
    case 'APPLIED': {
      const applied = result.applied.length > 0 ? `${labelsOf(result.applied, context)}.` : 'Se aplicó.'
      const excluded = result.excluded.length > 0 ? ` No se aplicó: ${labelsOf(result.excluded, context)}.` : ''
      return {
        ...view('success', 'Aplicado', `${applied}${excluded}`),
        notes: [
          ...(result.warnings.includes('COST_NOT_COPIED')
            ? [`La variante se creó sin costo en ${name}: no tienes permiso para ver el costo aquí.`]
            : []),
          ...(result.warnings.includes('IMAGES_NOT_COPIED') ? [`Las imágenes no se copiaron a ${name}.`] : []),
        ],
      }
    }
    case 'UNCHANGED':
      return { ...view('success', 'Sin cambios', 'Ya tenía esos mismos valores.'), unchanged: true }
    case 'FAILED':
      return view('danger', 'Falló', `No se pudo aplicar. No se cambió nada en ${name}. Reintentar es seguro.`, 'retry')
    case 'SKIPPED':
      break
  }
  switch (result.reason) {
    case 'NOT_A_MEMBER':
      return view('neutral', 'Omitido', `No perteneces a ${name}. Se quedó como estaba.`)
    case 'NO_PERMISSION':
      return view('neutral', 'Sin permiso', `No tienes permiso para editar productos en ${name}. Pídelo a quien administra tu negocio.`)
    case 'TENANT_INACTIVE':
      return view('neutral', 'Sucursal inactiva', `${name} está inactiva; no se cambió.`)
    case 'NOT_LINKED':
      return view('neutral', 'Ya no vinculado', `Este producto ya no está vinculado en ${name}; no se cambió.`)
    case 'CONFLICT':
      return view('warning', 'Cambió mientras editabas', conflictText(name, result.fields, context), 'review')
    case 'VARIANT_NOT_LINKED':
      return view('warning', 'Variante no vinculada', `Una variante de este cambio no está vinculada en ${name}. No se cambió nada en ${name}.`)
    case 'SKU_TAKEN':
      return {
        ...view('warning', 'SKU ya usado', `Otro producto de ${name} ya usa ese SKU. No se cambió nada en ${name}.`, 'exclude'),
        excludeField: 'sku',
      }
    case 'BARCODE_TAKEN':
      return {
        ...view('warning', 'Código ya usado', `Otro producto de ${name} ya usa ese código de barras. No se cambió nada en ${name}.`, 'exclude'),
        excludeField: 'barcode',
      }
    default:
      break
  }
  switch (result.code) {
    case 'LINKED_VARIANT_HAS_STOCK':
      return view('warning', 'Tiene stock', `La variante tiene stock en ${name}. Déjala en 0 allí (ajuste o traspaso) y vuelve a intentarlo.`, 'retry')
    case 'IMAGES_NOT_COPIED':
      return view('warning', 'Imágenes sin copiar', `No se pudieron copiar las imágenes a ${name}. No se cambió nada allí.`, 'retry')
    case 'LINKED_STOCK_NOT_PROPAGATED':
      return view(
        'warning',
        'No pasó la revisión',
        `En ${name} el producto no tiene variantes: agregarla pondría en 0 su stock, así que no se cambió.`,
      )
    default:
      return view('warning', 'No pasó la revisión', `${name} no aceptó el cambio. Revísalo allí.`)
  }
}

/** A branch the dialog could not choose, as a result row («Omitido» with its reason). */
export function linkedSkippedRowView(row: LinkedApplyRow): LinkedApplyResultView {
  return { tone: 'neutral', badge: 'Omitido', text: row.reason ?? `${row.name} se quedó como estaba.`, notes: [], action: 'none' }
}
