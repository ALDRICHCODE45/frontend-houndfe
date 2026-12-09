import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatPricePerUnit, quantityText } from '@/features/POS/products/utils/bulk'
import { QUOTATION_STATUS_LABEL } from '@/features/POS/quotations/constants/quotation.constants'
import { BUSINESS_TIME_ZONE, orderMethodLabel } from '@/features/shipping/orders/utils/orderFormat'
import { shipmentStatusBadge } from '@/features/shipping/orders/utils/shipmentFormat'
import type {
  RemoteCustomerMeta,
  RemoteOrderMeta,
  RemoteProductMeta,
  RemoteQuotationMeta,
  RemoteSearchItem,
  RemoteSearchScope,
  RemoteShipmentMeta,
  SearchRecentInput,
} from '../remote/remote.types'
import type { SearchEntry, SearchEntryPrimary, SearchGroupId, SearchSaleHandlers } from '../types'

/**
 * ODD global-search T3b — one GET /search item (handoff 47 §3) → one palette row.
 *
 * Context lines are composed here, in es-MX (BRIEF Q11). Enter opens the record;
 * the row primary action (Ctrl ↵, row button) depends on the screen:
 * - sale screen (`sale` handlers lent by SalesView, already permission-gated):
 *   products «Agregar a la venta» (a parent with variants: «Elegir variante»),
 *   customers «Asignar a esta venta»;
 * - elsewhere: products «Vender ahora» (`sellNow`, only when allowed); customers
 *   have no primary (Enter «Abrir ficha»).
 * The exact match (group `exact`, owner L7) confirms its primary action on
 * Enter on the sale screen. Nothing here runs by itself.
 *
 * Bulk (handoff 73 §5.2, live bulk audit A4): a bulk product reads «$100.00 / kg» and «5.250 kg
 * disponibles» (the server text, never grams). A PRESENTATION hit is a pack: «Paquete de 0.400 kg»,
 * «$40.00 / paquete», and its add adds that pack (`presentationId` + 1), never the bare product.
 *
 * Privacy (risk item 2): the customer phone is shown exactly as the server
 * sends it (full only with read:CustomerPhone, «55 **** 5678» otherwise).
 */

export interface RemoteRowDeps {
  navigate: (to: string) => void
  /** Present only on the sale screen AND with the permissions its actions need. */
  sale: SearchSaleHandlers | null
  /**
   * «Vender ahora» outside the sale; null without the permission to sell. A PRESENTATION hit also
   * passes its pack, so the sale adds that pack (handoff 73 §5.2).
   */
  sellNow: ((productId: string, variantId: string | null, presentationId?: string) => void) | null
  now?: Date
}

const ICONS: Record<RemoteSearchScope, string> = {
  products: 'i-lucide-package',
  customers: 'i-lucide-user',
  sales: 'i-lucide-receipt',
  orders: 'i-lucide-package-open',
  quotations: 'i-lucide-file-text',
  shipments: 'i-lucide-truck',
}

const SALE_STATUS_WORDS: Record<string, string> = {
  CONFIRMED: 'Confirmada',
  CANCELED: 'Cancelada',
  DRAFT: 'Borrador',
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function zoned(date: Date) {
  const parts = Object.fromEntries(PARTS.formatToParts(date).map((p) => [p.type, p.value]))
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    dayOfMonth: Number(parts.day),
    month: Number(parts.month) - 1,
    time: `${parts.hour}:${parts.minute}`,
  }
}

function validDate(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/** «hoy 11:42» or «3 dic, 11:00», in the business time zone. */
export function whenText(iso: string | null | undefined, now: Date = new Date()): string | null {
  const date = validDate(iso)
  if (!date) return null
  const at = zoned(date)
  if (at.day === zoned(now).day) return `hoy ${at.time}`
  return `${at.dayOfMonth} ${MONTHS[at.month]}, ${at.time}`
}

function dayText(iso: string | null | undefined): string | null {
  const date = validDate(iso)
  if (!date) return null
  const at = zoned(date)
  return `${at.dayOfMonth} ${MONTHS[at.month]}`
}

function join(parts: Array<string | null | undefined | false>): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of parts) {
    const value = typeof part === 'string' ? part.trim() : ''
    if (!value || seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  return out.join(' · ')
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function money(cents: unknown): string | undefined {
  return typeof cents === 'number' && Number.isFinite(cents) ? formatCentsMXN(cents) : undefined
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toLocaleUpperCase('es-MX'))
    .join('')
}

function petsText(names: readonly string[] | undefined): string | null {
  const list = (names ?? []).filter((n) => typeof n === 'string' && n.trim())
  if (list.length === 0) return null
  if (list.length <= 2) return list.join(', ')
  return `${list.slice(0, 2).join(', ')} y ${list.length - 2} más`
}

// ── Products ─────────────────────────────────────────────────────────────────

function productRow(item: RemoteSearchItem, exact: boolean, deps: RemoteRowDeps) {
  const meta = item.meta as Partial<RemoteProductMeta>
  const productId = str(meta.productId) ?? item.id
  const variantId = str(meta.variantId)
  const parentWithVariants = meta.hasVariants === true && !variantId

  const sku = str(meta.sku)
  const packSize =
    meta.presentation && str(meta.presentation.baseQuantityDisplay)
      ? `Paquete de ${quantityText({ value: meta.presentation.baseQuantity, display: meta.presentation.baseQuantityDisplay, unit: meta.presentation.displayUnit ?? meta.displayUnit ?? null })}`
      : str(meta.presentationId)
        ? 'Paquete'
        : null
  const context = join([
    packSize,
    str(meta.brand),
    item.match?.field === 'barcode' ? `Código ${item.match.value}` : sku ? `SKU ${sku}` : null,
    item.match?.field === 'sku' && item.match.value !== sku ? `SKU ${item.match.value}` : null,
    !str(meta.brand) && !sku && item.match?.field !== 'barcode' ? str(item.subtitle) : null,
  ])

  const presentationId = str(meta.presentationId)
  const pack = presentationId ? (meta.presentation ?? null) : null
  const bulkUnit = meta.soldInBulk === true && meta.displayUnit ? meta.displayUnit : null

  const priceCents = meta.priceCents
  const priced = typeof priceCents === 'number' && priceCents > 0
  // T5 (handoff 73 §9.3): on a sale with another list, a pack without a fixed price is charged at
  // that list; the PUBLICO figure of the search is not shown as its price.
  const saleList = presentationId && pack?.priceSource !== 'FIXED' ? (deps.sale?.packPriceListName?.() ?? null) : null
  const value = saleList
    ? `Precio de ${saleList}`
    : !priced
      ? 'Sin precio'
      : presentationId
        ? `${formatCentsMXN(priceCents)} / paquete`
        : formatPricePerUnit(priceCents, bulkUnit)
  let status: string | undefined
  let tone: 'danger' | undefined
  if (typeof meta.stock === 'number') {
    if (presentationId && meta.addable === false && meta.stock > 0) {
      // Handoff 73 §5.2: a pack row is addable only when a whole pack fits.
      status = 'No alcanza para un paquete'
      tone = 'danger'
    } else if (meta.stock <= 0) {
      status = 'Sin existencias'
      tone = 'danger'
    } else if (bulkUnit) {
      status = `${quantityText({ value: meta.stock, display: meta.stockDisplay, scale: meta.quantityScale ?? 1000, unit: bulkUnit })} disponibles`
    } else {
      status = `${meta.stock} ${meta.stock === 1 ? 'disponible' : 'disponibles'}`
    }
  } else if (meta.isService) {
    status = 'Servicio'
  }

  let primary: SearchEntryPrimary | undefined
  if (deps.sale) {
    const sale = deps.sale
    if (presentationId) {
      const addPresentation = sale.addPresentation
      if (addPresentation && meta.addable === true) {
        primary = {
          label: 'Agregar a la venta',
          ariaLabel: `Agregar 1 ${pack?.name ?? 'paquete'} de ${item.title} a la venta`,
          icon: 'i-lucide-plus',
          run: () => addPresentation(productId, variantId, presentationId),
        }
      }
    } else if (parentWithVariants) {
      primary = {
        label: 'Elegir variante',
        ariaLabel: `Elegir variante de ${item.title}`,
        icon: 'i-lucide-list',
        run: () => sale.pickVariant(productId),
      }
    } else if (meta.addable === true) {
      primary = {
        label: 'Agregar a la venta',
        ariaLabel: `Agregar ${item.title} a la venta`,
        icon: 'i-lucide-plus',
        run: () => sale.addProduct(productId, variantId),
      }
    }
  } else if (deps.sellNow && !parentWithVariants && meta.addable === true) {
    const sellNow = deps.sellNow
    primary = {
      label: 'Vender ahora',
      ariaLabel: `Vender ahora ${item.title}`,
      icon: 'i-lucide-shopping-cart',
      run: () => (presentationId ? sellNow(productId, variantId, presentationId) : sellNow(productId, variantId)),
    }
  }

  const open = () => deps.navigate(`/pos/products/${productId}`)
  const confirm = exact && deps.sale && primary
  return {
    context,
    meta: tone ? { value, status, tone } : status ? { value, status } : { value },
    primary,
    enterLabel: confirm ? primary!.label.toLocaleLowerCase('es-MX') : 'ver producto',
    run: confirm ? primary!.run : open,
    recent: { kind: 'product', refId: item.id, label: item.title } satisfies SearchRecentInput,
  }
}

// ── Customers ────────────────────────────────────────────────────────────────

function customerRow(item: RemoteSearchItem, exact: boolean, deps: RemoteRowDeps) {
  const meta = item.meta as Partial<RemoteCustomerMeta>
  const customerId = str(meta.customerId) ?? item.id
  const field = item.match?.field
  const purchases = typeof meta.purchasesCount === 'number' ? meta.purchasesCount : null
  const context = join([
    field === 'email' || field === 'businessName' ? item.match!.value : null,
    // Shown as it comes: never unmasked nor re-masked here.
    str(meta.phone),
    petsText(meta.petNames),
    purchases !== null && purchases > 0 ? `${purchases} ${purchases === 1 ? 'compra' : 'compras'}` : null,
  ])

  let primary: SearchEntryPrimary | undefined
  if (deps.sale) {
    const sale = deps.sale
    primary = {
      label: 'Asignar a esta venta',
      ariaLabel: `Asignar ${item.title} a esta venta`,
      icon: 'i-lucide-user-check',
      run: () => sale.assignCustomer(customerId),
    }
  }
  const open = () => deps.navigate(`/pos/customers/${customerId}`)
  const confirm = exact && primary
  return {
    context,
    initials: initialsOf(item.title),
    primary,
    enterLabel: confirm ? primary!.label.toLocaleLowerCase('es-MX') : 'abrir ficha',
    run: confirm ? primary!.run : open,
    recent: { kind: 'customer', refId: customerId, label: item.title } satisfies SearchRecentInput,
  }
}

// ── Sales, orders, quotations, shipments ─────────────────────────────────────

function saleRow(scope: 'sales' | 'orders', item: RemoteSearchItem, deps: RemoteRowDeps) {
  const meta = item.meta as Partial<RemoteOrderMeta>
  const saleId = str(meta.saleId) ?? item.id
  const isOrder = scope === 'orders'
  const context = join([
    str(meta.customerName) ?? str(item.subtitle),
    whenText(meta.createdAt, deps.now),
    isOrder && meta.deliveryMethod ? orderMethodLabel(meta.deliveryMethod) : null,
    isOrder ? str(meta.carrier) : null,
    isOrder ? str(meta.trackingNumber) : null,
  ])
  const status =
    isOrder && str(meta.shipmentStatus)
      ? shipmentStatusBadge(meta.shipmentStatus).label
      : (meta.status && SALE_STATUS_WORDS[meta.status]) || undefined
  return {
    context,
    meta: { value: money(meta.totalCents), status },
    run: () => deps.navigate(`/pos/ventas/${saleId}`),
    recent: { kind: 'sale', refId: saleId, label: str(meta.folio) ?? item.title } satisfies SearchRecentInput,
  }
}

function quotationRow(item: RemoteSearchItem, deps: RemoteRowDeps) {
  const meta = item.meta as Partial<RemoteQuotationMeta>
  const quotationId = str(meta.quotationId) ?? item.id
  const expires = dayText(meta.expiresAt)
  const status = meta.status ? (QUOTATION_STATUS_LABEL as Record<string, string>)[meta.status] : undefined
  return {
    context: join([
      str(meta.customerName) ?? str(item.subtitle),
      whenText(meta.createdAt, deps.now),
      expires ? `vence ${expires}` : null,
    ]),
    meta: { value: money(meta.totalCents), status },
    run: () => deps.navigate(`/pos/cotizaciones/${quotationId}`),
    recent: { kind: 'quotation', refId: quotationId, label: str(meta.folio) ?? item.title } satisfies SearchRecentInput,
  }
}

function shipmentRow(item: RemoteSearchItem, deps: RemoteRowDeps) {
  const meta = item.meta as Partial<RemoteShipmentMeta>
  const saleId = str(meta.saleId) ?? item.id
  return {
    context: join([str(item.subtitle) ?? str(meta.carrier)]),
    meta: { status: str(meta.status) ? shipmentStatusBadge(meta.status).label : undefined },
    run: () => deps.navigate(`/pos/ventas/${saleId}`),
    // An order is a sale: record the order (handoff 47 §7).
    recent: { kind: 'sale', refId: saleId, label: item.title } satisfies SearchRecentInput,
  }
}

function clean<T extends Record<string, unknown>>(meta: T | undefined): T | undefined {
  if (!meta) return undefined
  const entries = Object.entries(meta).filter(([, v]) => v !== undefined)
  return entries.length ? (Object.fromEntries(entries) as T) : undefined
}

export function buildRemoteEntry(
  scope: RemoteSearchScope,
  item: RemoteSearchItem,
  group: SearchGroupId,
  deps: RemoteRowDeps,
): SearchEntry {
  const exact = group === 'exact'
  const base = {
    id: `${group}:${scope}:${item.id}`,
    group,
    title: item.title,
    icon: ICONS[scope],
    remote: item,
  }
  switch (scope) {
    case 'products': {
      const row = productRow(item, exact, deps)
      return { ...base, ...row, meta: clean(row.meta) }
    }
    case 'customers':
      return { ...base, ...customerRow(item, exact, deps) }
    case 'sales':
    case 'orders': {
      const row = saleRow(scope, item, deps)
      return { ...base, ...row, meta: clean(row.meta) }
    }
    case 'quotations': {
      const row = quotationRow(item, deps)
      return { ...base, ...row, meta: clean(row.meta) }
    }
    case 'shipments': {
      const row = shipmentRow(item, deps)
      return { ...base, ...row, meta: clean(row.meta) }
    }
  }
}
