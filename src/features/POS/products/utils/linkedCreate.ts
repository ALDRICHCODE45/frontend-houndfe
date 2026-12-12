/**
 * linked-products T2 (handoff 75 §4): «También crear en» — the per-branch drafts of the create
 * form, the `alsoCreateIn` / `targets` they become, and each per-branch result in words.
 *
 * Rules (S2, S3): «Igual que aquí» copies everything but the stock; «Personalizar» sends only
 * the fields that really have their own value (an empty field inherits). The initial stock is per
 * branch: empty = 0, so nothing is sent; a bulk product's stock is typed in its display unit and
 * travels in base units (handoff 73 §1, `kgTextToBaseUnits`).
 */
import type {
  LinkedCopyMode,
  LinkedCopyResult,
  LinkedCopyTarget,
  LinkedProductOverrides,
  LinkedVariantRef,
  LinkedVariantTarget,
} from '../interfaces/product-links.types'
import { kgTextToBaseUnits } from './bulk'

/** Fields «Personalizar» offers, in the order of the «+ campo» chips. */
export const LINKED_OVERRIDE_FIELDS = [
  'priceCents',
  'minQuantity',
  'name',
  'sku',
  'barcode',
  'location',
  'sellInPos',
  'includeInOnlineCatalog',
] as const
export type LinkedOverrideField = (typeof LINKED_OVERRIDE_FIELDS)[number]

export const LINKED_OVERRIDE_LABELS: Record<LinkedOverrideField, string> = {
  priceCents: 'Precio de venta',
  minQuantity: 'Stock mínimo',
  name: 'Nombre',
  sku: 'SKU',
  barcode: 'Código de barras',
  location: 'Ubicación',
  sellInPos: 'Vender en POS',
  includeInOnlineCatalog: 'Catálogo online',
}

export interface LinkedDraftValues {
  priceCents: number | null
  minQuantity: string
  name: string
  sku: string
  barcode: string
  location: string
  sellInPos: boolean
  includeInOnlineCatalog: boolean
}

/** One selected branch of the section. */
export interface LinkedBranchDraft {
  tenantId: string
  mode: LinkedCopyMode
  /** Initial stock as typed; '' = 0. */
  stock: string
  /** Initial stock per variant, by position in the body `variants`. */
  variantStock: string[]
  /** Fields opened with «Personalizar», in the order they were added. */
  fields: LinkedOverrideField[]
  values: LinkedDraftValues
}

/** What the section needs to know about the product being created here. */
export interface LinkedSourceContext {
  useStock: boolean
  hasVariants: boolean
  variantCount: number
  useLots: boolean
  bulk: boolean
  /** The switches here: a branch value equal to them is not its own. */
  sellInPos: boolean
  includeInOnlineCatalog: boolean
}

export function emptyLinkedDraft(tenantId: string, source?: Pick<LinkedSourceContext, 'sellInPos' | 'includeInOnlineCatalog'>): LinkedBranchDraft {
  return {
    tenantId,
    mode: 'SAME',
    stock: '',
    variantStock: [],
    fields: [],
    values: {
      priceCents: null,
      minQuantity: '',
      name: '',
      sku: '',
      barcode: '',
      location: '',
      sellInPos: source?.sellInPos ?? true,
      includeInOnlineCatalog: source?.includeInOnlineCatalog ?? true,
    },
  }
}

/** Whether a branch takes an initial stock of the product itself (not per variant, not by lots). */
export function takesProductStock(context: LinkedSourceContext): boolean {
  return context.useStock && !context.hasVariants && !context.useLots
}

export function takesVariantStock(context: LinkedSourceContext): boolean {
  return context.useStock && context.hasVariants && context.variantCount > 0
}

const INTEGER_ERROR = 'Escribe un número entero, 0 o más.'
const BULK_ERROR = 'Escribe la cantidad con hasta 3 decimales.'

/** `undefined` = empty (0, not sent); `null` = invalid. */
export function parseLinkedStock(text: string, bulk: boolean): number | undefined | null {
  const trimmed = text.trim()
  if (trimmed === '') return undefined
  if (bulk) return kgTextToBaseUnits(trimmed)
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null
}

export function linkedStockError(text: string, bulk: boolean): string | null {
  return parseLinkedStock(text, bulk) === null ? (bulk ? BULK_ERROR : INTEGER_ERROR) : null
}

function ownOverrides(draft: LinkedBranchDraft, context: LinkedSourceContext): LinkedProductOverrides | null {
  const overrides: LinkedProductOverrides = {}
  for (const field of draft.fields) {
    const value = draft.values[field]
    if (field === 'priceCents') {
      if (typeof value === 'number') overrides.priceCents = value
    } else if (field === 'minQuantity') {
      const min = draft.values.minQuantity.trim()
      // A product with variants keeps its minimum per variant (product level is 0).
      if (min !== '' && /^\d+$/.test(min) && !context.hasVariants) overrides.minQuantity = Number(min)
    } else if (field === 'sellInPos' || field === 'includeInOnlineCatalog') {
      if (value !== context[field]) overrides[field] = value as boolean
    } else if (typeof value === 'string' && value.trim() !== '') {
      overrides[field] = value.trim()
    }
  }
  return Object.keys(overrides).length > 0 ? overrides : null
}

/** Per-branch messages of the draft fields that cannot be sent (keyed by tenant id). */
export function linkedDraftErrors(drafts: readonly LinkedBranchDraft[], context: LinkedSourceContext): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const draft of drafts) {
    const texts = takesProductStock(context) ? [draft.stock] : takesVariantStock(context) ? draft.variantStock : []
    const stockError = texts.map((value) => linkedStockError(value, context.bulk)).find(Boolean)
    const min = draft.fields.includes('minQuantity') ? draft.values.minQuantity.trim() : ''
    const minError = min !== '' && !/^\d+$/.test(min) ? 'El stock mínimo es un número entero, 0 o más.' : null
    const error = stockError ?? minError
    if (error) errors[draft.tenantId] = error
  }
  return errors
}

export interface LinkedTargetsBuild {
  targets: LinkedCopyTarget[]
  /** Branch tenant id → why it cannot be sent; with any error, nothing should be sent. */
  errors: Record<string, string>
}

/**
 * The drafts as `alsoCreateIn` (default: variants by body position) or as copy `targets`
 * (`variantRef` maps a position to `{ sourceVariantId }`). Never returns a target with an error.
 */
export function buildLinkedTargets(
  drafts: readonly LinkedBranchDraft[],
  context: LinkedSourceContext,
  options: { variantRef?: (index: number) => LinkedVariantRef | null } = {},
): LinkedTargetsBuild {
  const errors = linkedDraftErrors(drafts, context)
  const variantRef = options.variantRef ?? ((index: number) => ({ index }))
  const targets: LinkedCopyTarget[] = []
  for (const draft of drafts) {
    if (errors[draft.tenantId]) continue
    const overrides = draft.mode === 'CUSTOM' ? ownOverrides(draft, context) : null
    const target: LinkedCopyTarget = overrides
      ? { tenantId: draft.tenantId, mode: 'CUSTOM', overrides }
      : { tenantId: draft.tenantId, mode: 'SAME' }
    if (takesProductStock(context)) {
      const stock = parseLinkedStock(draft.stock, context.bulk)
      if (typeof stock === 'number' && stock > 0) target.initialStock = stock
    } else if (takesVariantStock(context)) {
      const variants: LinkedVariantTarget[] = []
      draft.variantStock.slice(0, context.variantCount).forEach((text, index) => {
        const stock = parseLinkedStock(text, context.bulk)
        const ref = variantRef(index)
        if (typeof stock === 'number' && stock > 0 && ref) variants.push({ ref, initialStock: stock })
      })
      if (variants.length > 0) target.variants = variants
    }
    targets.push(target)
  }
  return { targets, errors }
}

// ── Variant ids of a created product (copies after the alta) ──────────────────────────

interface BodyVariant {
  options?: readonly { axis: string; value: string }[]
  option?: string
  value?: string
  name?: string
  sku?: string
}

const norm = (text: unknown) =>
  typeof text === 'string' ? text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() : ''
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function optionsKey(options: unknown): string | null {
  if (!Array.isArray(options) || options.length === 0) return null
  const pairs = options
    .filter(isObject)
    .map((option) => `${norm(option.axis)}=${norm(option.value)}`)
    .sort()
  return pairs.length ? pairs.join('|') : null
}

/**
 * The created variant id of each position of the POST /products body `variants`, for copies made
 * after the alta (`ref.sourceVariantId`). Never by read order (variants created together share
 * `createdAt`, handoff 75 §4.1): by SKU, then axis values, then option / value, then name.
 * `null` where no created variant matches.
 */
export function matchCreatedVariantIds(body: readonly BodyVariant[], created: readonly unknown[]): Array<string | null> {
  const pool = created.filter(isObject).filter((variant) => typeof variant.id === 'string')
  const used = new Set<string>()
  const take = (test: (variant: Record<string, unknown>) => boolean): string | null => {
    const found = pool.find((variant) => !used.has(variant.id as string) && test(variant))
    if (!found) return null
    used.add(found.id as string)
    return found.id as string
  }
  return body.map((variant) => {
    if (variant.sku && norm(variant.sku)) {
      const bySku = take((entry) => norm(entry.sku) === norm(variant.sku))
      if (bySku) return bySku
    }
    const key = optionsKey(variant.options)
    if (key) return take((entry) => optionsKey(entry.options) === key)
    if (variant.option) return take((entry) => norm(entry.option) === norm(variant.option) && norm(entry.value) === norm(variant.value))
    if (variant.name) return take((entry) => norm(entry.name) === norm(variant.name))
    return null
  })
}

/** «Centro», «Centro y Norte», «Centro, Norte y Sur». */
export function joinBranchNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

// ── Results (§4.3) ───────────────────────────────────────────────────────────

export type LinkedResultTone = 'success' | 'warning' | 'danger' | 'neutral'
/** `sku` / `barcode`: retry with another code for that branch; `plain`: retry as it was. */
export type LinkedRetryKind = 'none' | 'plain' | 'sku' | 'barcode'

export interface LinkedResultView {
  tone: LinkedResultTone
  badge: string
  text: string
  note: string | null
  retry: LinkedRetryKind
  /** Counts as done (created now or already linked). */
  done: boolean
}

const CATALOG_LIST_MESSAGE = 'Catalog price list selection is invalid'

export function linkedResultView(
  result: LinkedCopyResult,
  branchName: string,
  codes: { sku?: string | null; barcode?: string | null } = {},
): LinkedResultView {
  if (result.status === 'CREATED') {
    return {
      tone: 'success',
      badge: 'Creado',
      text: `Se creó en ${branchName} y quedó vinculado.`,
      note: result.warnings.includes('IMAGES_NOT_COPIED') ? `Se creó en ${branchName} sin imágenes. Súbelas allí.` : null,
      retry: 'none',
      done: true,
    }
  }
  if (result.status === 'FAILED') {
    return {
      tone: 'danger',
      badge: 'Falló',
      text: `No se pudo crear en ${branchName}. Reintentar no duplica el producto.`,
      note: null,
      retry: 'plain',
      done: false,
    }
  }
  const skipped = (tone: LinkedResultTone, badge: string, text: string, retry: LinkedRetryKind): LinkedResultView => ({
    tone,
    badge,
    text,
    note: null,
    retry,
    done: false,
  })
  switch (result.reason) {
    case 'ALREADY_LINKED':
      return { ...skipped('success', 'Ya estaba', `Ya existía vinculado en ${branchName}; no se duplicó.`, 'none'), done: true }
    case 'NO_PERMISSION':
      return skipped('neutral', 'Omitido', `Te falta el permiso «Crear productos» en ${branchName}.`, 'none')
    case 'NOT_A_MEMBER':
      return skipped('neutral', 'Omitido', `Ya no perteneces a ${branchName}.`, 'none')
    case 'TENANT_INACTIVE':
      return skipped('neutral', 'Omitido', `${branchName} está desactivada.`, 'none')
    case 'SKU_TAKEN': {
      const sku = codes.sku ? ` ${codes.sku}` : ''
      return skipped('warning', 'SKU ya usado', `Otro producto de ${branchName} ya usa el SKU${sku}. Dale a ${branchName} otro SKU y vuelve a intentarlo.`, 'sku')
    }
    case 'BARCODE_TAKEN': {
      const barcode = codes.barcode ? ` ${codes.barcode}` : ''
      return skipped(
        'warning',
        'Código ya usado',
        `Otro producto de ${branchName} ya usa el código de barras${barcode}. Dale a ${branchName} otro código y vuelve a intentarlo.`,
        'barcode',
      )
    }
    default:
      return skipped(
        'warning',
        'Omitido',
        result.message?.startsWith(CATALOG_LIST_MESSAGE)
          ? `${branchName} no tiene habilitadas en su catálogo las listas de precios que elegiste. Habilítalas allí y vuelve a intentarlo.`
          : `${branchName} no aceptó los datos del producto. Revísalos y vuelve a intentarlo.`,
        'plain',
      )
  }
}
