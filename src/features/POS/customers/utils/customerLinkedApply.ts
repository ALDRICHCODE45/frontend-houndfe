/**
 * linked-customers T4 (S2, S4, S5; handoff 76 §6, board 05 «¿Aplicar también en…?»): the pure
 * rules of «apply an edit to the linked branches», the customers twin of the products helpers
 * (`src/features/POS/products/utils/linkedApply.ts`).
 *
 *   - the §6.1 keys of an edit (`phone` = code + number together, `billingAddress` as one key),
 *     never money (credit, store credit, `isTrusted`, sales: S6);
 *   - values in words («55 8123 4400», «Mayoreo mascotas», «Vacío», «Oculto»);
 *   - one dialog row per branch: selectable or disabled with the reason in words, the own-value
 *     warning («Norte tiene un valor propio en «Notas»: … → quedará …»), a phone hidden there (it
 *     is still written, §6.1), an address or pet already there («Ya la tiene»);
 *   - the apply targets for the dialog and the ALL_EXCEPT_OWN / ALL preferences;
 *   - each per-branch result in words with the action it offers.
 */
import { formatAddress } from '@/core/shared/utils/formatAddress'
import { isLinkedMoneyKey } from '../api/customer-links.api'
import type {
  CustomerApplyResult,
  CustomerApplyTarget,
  CustomerFieldPreview,
  CustomerLinkedPreview,
  CustomerPreviewBranch,
  LinkedCustomerApplyMode,
  LinkedCustomerField,
} from '../interfaces/customer-links.types'
import { LINKED_CUSTOMER_FIELDS } from '../interfaces/customer-links.types'
import type { CustomerDetail, UpdateCustomerPayload } from '../interfaces/customer.types'
import { LINKED_FIELD_LABELS, differingValueText, joinNames, type LinkedValueContext } from './linkedCustomers'

export type { LinkedValueContext }

// ── Keys (§6.1) ──────────────────────────────────────────────────────────────

const OPERATION_KEY = /^(archiveCustomer|restoreCustomer|addAddress:.+|addPet:.+)$/
const isField = (key: string): key is LinkedCustomerField => (LINKED_CUSTOMER_FIELDS as readonly string[]).includes(key)

/** Without money keys and repeats; `archiveCustomer` and `restoreCustomer` never together (the last wins). */
export function sanitizeCustomerChanges(keys: readonly string[]): string[] {
  const out: string[] = []
  for (const key of keys) {
    if (!key || isLinkedMoneyKey(key) || out.includes(key)) continue
    if (key === 'archiveCustomer' || key === 'restoreCustomer') {
      const other = key === 'archiveCustomer' ? 'restoreCustomer' : 'archiveCustomer'
      const index = out.indexOf(other)
      if (index >= 0) out.splice(index, 1)
    }
    out.push(key)
  }
  return out
}

const BILLING_PARTS = [
  'billingStreet',
  'billingExteriorNumber',
  'billingInteriorNumber',
  'billingZipCode',
  'billingNeighborhood',
  'billingMunicipality',
  'billingCity',
  'billingState',
] as const

const blank = (value: unknown): string | null => (typeof value === 'string' ? value.trim() || null : null)
const digits = (value: unknown): string | null => (typeof value === 'string' ? value.replace(/\D/g, '') || null : null)

type FieldSource = Partial<Record<string, unknown>>

/** The §6.1 value of a field (snapshot shape, §3.3) from a detail or a PATCH payload. */
function fieldValue(key: LinkedCustomerField, source: FieldSource): unknown {
  if (key === 'phone') {
    const code = digits(source.phoneCountryCode)
    const phone = digits(source.phone)
    return code || phone ? { phoneCountryCode: code, phone } : null
  }
  if (key === 'billingAddress') {
    const parts = Object.fromEntries(BILLING_PARTS.map((part) => [part, blank(source[part])]))
    return Object.values(parts).some((part) => part !== null) ? parts : null
  }
  return blank(source[key])
}

/** Whether a PATCH payload carries that key (an omitted field stays as it was on the server). */
function carries(key: LinkedCustomerField, payload: FieldSource): boolean {
  if (key === 'phone') return 'phone' in payload || 'phoneCountryCode' in payload
  if (key === 'billingAddress') return BILLING_PARTS.some((part) => part in payload)
  return key in payload && payload[key] !== undefined
}

/** Comparable form (the backend's rule): blank = null, e-mail lower case, RFC upper case, phone digits. */
function comparable(key: string, value: unknown): string {
  if (value === undefined) return 'null'
  if (key === 'email') return JSON.stringify(blank(value)?.toLowerCase() ?? null)
  if (key === 'rfc') return JSON.stringify(blank(value)?.toUpperCase() ?? null)
  if (key === 'phone') {
    const phone = isRecord(value) ? value : null
    const pair = [digits(phone?.phoneCountryCode), digits(phone?.phone)]
    return JSON.stringify(pair.some(Boolean) ? pair : null)
  }
  if (key === 'billingAddress') {
    const billing = isRecord(value) ? value : null
    const parts = BILLING_PARTS.map((part) => blank(billing?.[part]))
    return JSON.stringify(parts.some((part) => part !== null) ? parts : null)
  }
  if (typeof value === 'string' || value === null) return JSON.stringify(blank(value))
  return JSON.stringify(value)
}

export const sameCustomerValue = (key: string, a: unknown, b: unknown) => comparable(key, a) === comparable(key, b)

/**
 * The §6.1 keys a save changes (before = the loaded detail, after = what the form sends), and the
 * new values in the preview shape for «Ahora». Never money; a key the payload omits is unchanged.
 */
export function customerEditChanges(before: CustomerDetail, after: UpdateCustomerPayload): { changes: string[]; after: Record<string, unknown> } {
  const saved = before as unknown as FieldSource
  const next = after as unknown as FieldSource
  const changes: string[] = []
  const values: Record<string, unknown> = {}
  for (const key of LINKED_CUSTOMER_FIELDS) {
    if (key === 'preferredPaymentMethod' || !carries(key, next)) continue
    const value = fieldValue(key, next)
    if (sameCustomerValue(key, fieldValue(key, saved), value)) continue
    changes.push(key)
    values[key] = value
  }
  return { changes, after: values }
}

// ── Words ────────────────────────────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function linkedCustomerKeyLabel(key: string): string {
  if (isField(key)) return LINKED_FIELD_LABELS[key]
  if (key.startsWith('addAddress:')) return 'Dirección de envío'
  if (key.startsWith('addPet:')) return 'Mascota'
  if (key === 'archiveCustomer' || key === 'restoreCustomer') return 'Archivado'
  return 'Otro dato'
}

/** «Teléfono, Notas y Dirección de envío» (each label once). */
export function linkedCustomerKeyLabels(keys: readonly string[]): string {
  return joinNames([...new Set(keys.map(linkedCustomerKeyLabel))])
}

const CLIP = 40
const clip = (text: string) => (text.length > CLIP ? `${text.slice(0, CLIP - 1).trimEnd()}…` : text)

function fullValueText(key: string, value: unknown, context: LinkedValueContext): string {
  if (isRecord(value) && value.redacted === true) return 'Oculto'
  if (key === 'archiveCustomer' || key === 'restoreCustomer') return value === true ? 'Archivado' : 'Activo'
  if (key.startsWith('addAddress:')) {
    if (!isRecord(value)) return 'No la tiene'
    return formatAddress({
      street: value.street as string | null,
      exteriorNumber: value.exteriorNumber as string | null,
      interiorNumber: value.interiorNumber as string | null,
      neighborhood: value.neighborhood as string | null,
      municipality: value.municipality as string | null,
      city: value.city as string | null,
      state: value.state as string | null,
      zipCode: value.zipCode as string | null,
      label: value.label as string | null,
    }) || 'Dirección'
  }
  if (key.startsWith('addPet:')) return isRecord(value) && typeof value.name === 'string' ? value.name : 'No la tiene'
  if (isField(key)) return differingValueText(key, value, context)
  return typeof value === 'string' ? value : '—'
}

/** A §6.1 value (preview shape) in words, cut near 40 characters. */
export function linkedCustomerValueText(key: string, value: unknown, context: LinkedValueContext = {}): string {
  return clip(fullValueText(key, value, context))
}

/**
 * Two texts of one change, each at most ~40 characters, cut near where they first differ so a
 * change at the end stays visible (same rule as products, system.md «Before → after table»).
 */
export function clipCustomerChangePair(before: string, after: string): [string, string] {
  if (before.length <= CLIP && after.length <= CLIP) return [before, after]
  if (before === after) return [clip(before), clip(after)]
  let shared = 0
  while (shared < before.length && shared < after.length && before[shared] === after[shared]) shared += 1
  if (shared < CLIP - 15) return [clip(before), clip(after)]
  let start = shared - 15
  const space = before.lastIndexOf(' ', start)
  if (space >= 0 && space > shared - 30) start = space + 1
  const windowOf = (text: string) => {
    const rest = text.slice(start)
    return rest.length > CLIP - 1 ? `…⁠${rest.slice(0, CLIP - 2).trimEnd()}…` : `…⁠${rest}`
  }
  return [windowOf(before), windowOf(after)]
}

// ── «Tus cambios en Centro» ──────────────────────────────────────────────────

export interface CustomerChangeRow {
  key: string
  label: string
  before: string
  after: string
}

function afterValueOf(key: string, after: Readonly<Record<string, unknown>>, source: CustomerLinkedPreview['source'], afterSave: boolean) {
  if (key in after) return { known: true, value: after[key] }
  if ((afterSave || OPERATION_KEY.test(key)) && key in source.values) return { known: true, value: source.values[key] }
  return { known: false, value: undefined }
}

export function customerChangeRows(
  changes: readonly string[],
  source: CustomerLinkedPreview['source'],
  after: Readonly<Record<string, unknown>>,
  context: LinkedValueContext = {},
  options: { afterSave?: boolean } = {},
): CustomerChangeRow[] {
  return changes.map((key) => {
    const label = linkedCustomerKeyLabel(key)
    if (key === 'archiveCustomer') return { key, label, before: 'Activo', after: 'Archivado' }
    if (key === 'restoreCustomer') return { key, label, before: 'Archivado', after: 'Activo' }
    if (source.redacted.includes(key)) return { key, label, before: 'Oculto', after: 'Oculto' }
    const next = afterValueOf(key, after, source, options.afterSave ?? false)
    const isAdd = key.startsWith('addAddress:') || key.startsWith('addPet:')
    const [before, afterText] = clipCustomerChangePair(
      isAdd ? '—' : fullValueText(key, source.values[key], context),
      next.known ? fullValueText(key, next.value, context) : '—',
    )
    return { key, label, before, after: afterText }
  })
}

// ── Dialog rows (one per linked branch) ──────────────────────────────────────

export interface CustomerApplyRowKey {
  key: string
  label: string
  /** What happens to this key there, in words. */
  text: string
  /** That branch has its own value (`sameAsSource: false`). */
  ownValue: boolean
  /** «Ver detalle» may exclude it. */
  toggleable: boolean
}

export interface CustomerApplyRow {
  tenantId: string
  name: string
  token: string | null
  selectable: boolean
  /** Why it cannot be chosen, in words (null when selectable). */
  reason: string | null
  keys: CustomerApplyRowKey[]
  warnings: string[]
  summary: string | null
}

export interface CustomerRowsInput {
  changes: readonly string[]
  after: Readonly<Record<string, unknown>>
  context?: LinkedValueContext
  /** The source is already saved (address, pet, archive, «Revisar de nuevo»): «ahora» = the saved source. */
  afterSave?: boolean
}

function rowReason(branch: CustomerPreviewBranch): string | null {
  switch (branch.skipReason) {
    case 'NOT_A_MEMBER':
      return `No perteneces a ${branch.name}: se queda como está.`
    case 'TENANT_INACTIVE':
      return `${branch.name} está inactiva: se queda como está.`
    case 'NO_PERMISSION':
      return `No tienes permiso para editar clientes en ${branch.name}: se queda como está.`
    // move-user-customer T4: the customer there was moved away; it is worked in its new branch.
    case 'CUSTOMER_MOVED':
      return `En ${branch.name} este cliente se movió a otra sucursal: no se edita allí y se queda como está.`
    default:
      return null
  }
}

function ownValueWarning(name: string, label: string, there: string, next: string | null): string {
  return `${name} tiene un valor propio en «${label}»: ${there}${next === null ? '' : ` → quedará ${next}`}`
}

export function buildCustomerApplyRows(preview: CustomerLinkedPreview, input: CustomerRowsInput): CustomerApplyRow[] {
  const context = input.context ?? {}
  return preview.branches.map((branch) => {
    const reason = rowReason(branch)
    const keys: CustomerApplyRowKey[] = []
    const warnings: string[] = []
    let allSame = true
    for (const key of input.changes) {
      const label = linkedCustomerKeyLabel(key)
      const field: CustomerFieldPreview | undefined = branch.fields[key]
      const next = afterValueOf(key, input.after, preview.source, input.afterSave ?? false)
      const nextText = next.known ? linkedCustomerValueText(key, next.value, context) : null
      const isAdd = key.startsWith('addAddress:') || key.startsWith('addPet:')
      if (branch.access === 'NONE') {
        allSame = false
        keys.push({ key, label, text: 'Se aplica; no puedes ver sus valores allí', ownValue: false, toggleable: true })
        continue
      }
      if (field?.kind === 'redacted') {
        // §6.1: a phone hidden there is not compared and is written anyway.
        allSame = false
        keys.push({ key, label, text: `No puedes ver el teléfono en ${branch.name}: se reemplaza por el de aquí`, ownValue: false, toggleable: true })
        continue
      }
      if (field?.kind !== 'value') {
        allSame = false
        keys.push({ key, label, text: nextText ? `Quedará ${nextText}` : 'Se aplica', ownValue: false, toggleable: true })
        continue
      }
      if (isAdd) {
        const there = field.sameAsSource === true
        if (!there) allSame = false
        keys.push({
          key,
          label,
          text: there ? 'Ya la tiene: no se duplica' : `Se agrega ${nextText ?? ''}`.trim(),
          ownValue: false,
          toggleable: true,
        })
        continue
      }
      const [thereText, nextClipped] =
        nextText === null
          ? [linkedCustomerValueText(key, field.value, context), null]
          : clipCustomerChangePair(fullValueText(key, field.value, context), fullValueText(key, next.value, context))
      const ownValue = field.sameAsSource === false && !OPERATION_KEY.test(key)
      if (field.sameAsSource !== true) allSame = false
      if (ownValue) warnings.push(ownValueWarning(branch.name, label, thereText, nextClipped))
      keys.push({ key, label, text: nextClipped ? `${thereText} → ${nextClipped}` : thereText, ownValue, toggleable: true })
    }
    return {
      tenantId: branch.tenantId,
      name: branch.name,
      token: branch.token,
      selectable: reason === null,
      reason,
      keys,
      warnings,
      summary:
        reason === null && warnings.length === 0 && allSame && keys.length > 0
          ? input.afterSave
            ? 'Ya tiene lo mismo que aquí.'
            : 'Tiene los mismos valores que aquí antes de tu cambio. Quedará igual que aquí.'
          : null,
    }
  })
}

function targetOf(row: CustomerApplyRow, userExcluded: readonly string[]): CustomerApplyTarget | null {
  const asked = new Set(row.keys.map((key) => key.key))
  const exclude = [...new Set(userExcluded)].filter((key) => asked.has(key))
  if (row.keys.length === 0 || row.keys.every((key) => exclude.includes(key.key))) return null
  return {
    tenantId: row.tenantId,
    ...(row.token ? { token: row.token } : {}),
    ...(exclude.length > 0 ? { excludeChanges: exclude } : {}),
  }
}

/** Targets of the dialog: the chosen selectable rows, each with its token and excluded keys. */
export function customerTargetsFor(
  rows: readonly CustomerApplyRow[],
  selected: readonly string[],
  excluded: Readonly<Record<string, readonly string[]>>,
): CustomerApplyTarget[] {
  return rows
    .filter((row) => row.selectable && selected.includes(row.tenantId))
    .map((row) => targetOf(row, excluded[row.tenantId] ?? []))
    .filter((target): target is CustomerApplyTarget => target !== null)
}

/** Targets without the dialog (§6 preference): every selectable branch; ALL_EXCEPT_OWN keeps its own values. */
export function customerAutoTargets(
  rows: readonly CustomerApplyRow[],
  mode: Extract<LinkedCustomerApplyMode, 'ALL' | 'ALL_EXCEPT_OWN'>,
): CustomerApplyTarget[] {
  return rows
    .filter((row) => row.selectable)
    .map((row) => targetOf(row, mode === 'ALL_EXCEPT_OWN' ? row.keys.filter((key) => key.ownValue).map((key) => key.key) : []))
    .filter((target): target is CustomerApplyTarget => target !== null)
}

// ── Preference (§6, doc 75 §7) ───────────────────────────────────────────────

export const CUSTOMER_APPLY_MODE_LABELS: Record<LinkedCustomerApplyMode, string> = {
  ASK: 'Preguntarme siempre',
  ALL_EXCEPT_OWN: 'Aplicar siempre en todas, salvo valores propios',
  ALL: 'Aplicar siempre en todas (incluso valores propios)',
  NEVER: 'No preguntar',
}

export const CUSTOMER_APPLY_MODE_DESCRIPTIONS: Record<LinkedCustomerApplyMode, string> = {
  ASK: 'Te mostramos este aviso cada vez que guardes.',
  ALL_EXCEPT_OWN: 'Sin preguntar. Si otra sucursal tiene su propio valor, lo respeta.',
  ALL: 'Sin preguntar. Copia tus cambios aunque otra sucursal tenga su propio valor.',
  NEVER: 'Guarda solo en la sucursal donde estás.',
}

// ── Results ──────────────────────────────────────────────────────────────────

export type CustomerApplyTone = 'success' | 'warning' | 'danger' | 'neutral'
/** `retry`: apply again to that branch only (no token); `review`: preview again, then apply. */
export type CustomerApplyAction = 'none' | 'retry' | 'review'

export interface CustomerApplyResultView {
  tone: CustomerApplyTone
  badge: string
  text: string
  notes: string[]
  action: CustomerApplyAction
  /** `UNCHANGED`: it already had those values (success, but nothing was written). */
  unchanged?: true
}

function conflictText(name: string, fields: Record<string, CustomerFieldPreview> | null, context: LinkedValueContext): string {
  const now = Object.entries(fields ?? {})
    .filter((entry): entry is [string, Extract<CustomerFieldPreview, { kind: 'value' }>] => entry[1].kind === 'value')
    .map(([key, field]) => `${linkedCustomerKeyLabel(key)} ${linkedCustomerValueText(key, field.value, context)}`)
  const current = now.length > 0 ? ` Ahora tiene ${joinNames(now)}.` : ''
  return `${name} cambió mientras editabas.${current} No se cambió nada en ${name}.`
}

export function customerApplyResultView(result: CustomerApplyResult, name: string, context: LinkedValueContext = {}): CustomerApplyResultView {
  const view = (tone: CustomerApplyTone, badge: string, text: string, action: CustomerApplyAction = 'none'): CustomerApplyResultView => ({
    tone,
    badge,
    text,
    notes: [],
    action,
  })
  switch (result.status) {
    case 'APPLIED': {
      const applied = result.applied.length > 0 ? `${linkedCustomerKeyLabels(result.applied)}.` : 'Se aplicó.'
      const excluded = result.excluded.length > 0 ? ` No se aplicó: ${linkedCustomerKeyLabels(result.excluded)}.` : ''
      return {
        ...view('success', 'Aplicado', `${applied}${excluded}`),
        notes: result.warnings.includes('POSSIBLE_DUPLICATE_THERE')
          ? [`En ${name} ya hay otro cliente con ese teléfono o correo. Se guardó igual; revísalo allí.`]
          : [],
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
      return view('neutral', 'Sin permiso', `No tienes permiso para editar clientes en ${name}. Pídelo a quien administra tu negocio.`)
    case 'TENANT_INACTIVE':
      return view('neutral', 'Sucursal inactiva', `${name} está inactiva; no se cambió.`)
    case 'CUSTOMER_MOVED':
      return view('neutral', 'Se movió', `En ${name} este cliente se movió a otra sucursal; no se cambió allí.`)
    case 'NOT_LINKED':
      return view('neutral', 'Ya no vinculado', `Este cliente ya no está vinculado en ${name}; no se cambió.`)
    case 'CONFLICT':
      return view('warning', 'Cambió mientras editabas', conflictText(name, result.fields, context), 'review')
    default:
      return view(
        'warning',
        'No pasó la revisión',
        result.code === 'VALIDATION_ERROR'
          ? `${name} no aceptó el cambio: algún dato no es válido allí. No se cambió nada en ${name}.`
          : `${name} no aceptó el cambio. No se cambió nada en ${name}; revísalo allí.`,
      )
  }
}

/** A branch the dialog could not choose, as a result row («Omitido» with its reason). */
export function customerSkippedRowView(row: CustomerApplyRow): CustomerApplyResultView {
  return { tone: 'neutral', badge: 'Omitido', text: row.reason ?? `${row.name} se quedó como estaba.`, notes: [], action: 'none' }
}
