/**
 * linkedStoreCredit.ts — paying with the customer's store credit of several linked branches
 * (handoff 76 §9.7, linked-customers T3b; Risk item 1, money). Pure and framework-free, shared by the
 * POS charge, «Registrar pago» (abono) and «Cobrar todo».
 *
 * - Sources exist only with `linkedStoreCredit` (business switch on and a real link group). Without
 *   it the caller keeps the fixed `store_credit` tender exactly as before (no source, no new key).
 * - Order: this branch first («Aquí»), then the others in the server's order (§9.7: by name).
 * - The default fill takes this branch first, then the next ones; a part never exceeds its branch's
 *   available, and the caller caps the total to what is due (§8.4 of doc 74: no change).
 * - Wire: one `{ method: 'store_credit', amountCents }` per branch used; this branch WITHOUT
 *   `sourceTenantId` (§9.7 «sin sourceTenantId: como hoy»), the others with it. Each branch at most
 *   once (STORE_CREDIT_SOURCE_DUPLICATE otherwise).
 * - Refusals (§9.7, §10) are read here once, in words, so the three sheets say the same thing. None
 *   is retried automatically: the cashier adjusts and confirms again.
 */
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'

export const STORE_CREDIT_METHOD = 'store_credit'

/** The `linkedStoreCredit` block as the server sends it (§9.7), already parsed by the caller. */
export interface LinkedStoreCreditLike {
  totalAvailableCents: number
  branches: ReadonlyArray<{ tenantId: string; name: string; balanceCents: number; current: boolean }>
}

export interface StoreCreditSource {
  tenantId: string
  name: string
  balanceCents: number
  current: boolean
}

/** Cents taken from each branch, by tenant id. */
export type StoreCreditSourceParts = Readonly<Record<string, number>>

export interface StoreCreditSourceTender {
  method: typeof STORE_CREDIT_METHOD
  amountCents: number
  sourceTenantId?: string
}

const cents = (value: unknown): number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0

/** The sources to choose from, this branch first; `null` without a usable block (main behavior). */
export function storeCreditSourcesOf(linked: LinkedStoreCreditLike | null | undefined): StoreCreditSource[] | null {
  if (!linked || !Array.isArray(linked.branches) || linked.branches.length === 0) return null
  const sources = linked.branches.map((branch) => ({
    tenantId: branch.tenantId,
    name: branch.name,
    balanceCents: cents(branch.balanceCents),
    current: branch.current === true,
  }))
  return [...sources.filter((source) => source.current), ...sources.filter((source) => !source.current)]
}

export function sumSourceParts(parts: StoreCreditSourceParts): number {
  return Object.values(parts).reduce((sum, value) => sum + cents(value), 0)
}

export function totalSourceBalance(sources: readonly StoreCreditSource[]): number {
  return sources.reduce((sum, source) => sum + source.balanceCents, 0)
}

/** Default fill of `amountCents`: this branch first, then the next ones, each up to its available. */
export function fillStoreCreditSources(amountCents: number, sources: readonly StoreCreditSource[]): Record<string, number> {
  let left = cents(amountCents)
  const parts: Record<string, number> = {}
  for (const source of sources) {
    if (left <= 0) break
    const take = Math.min(left, source.balanceCents)
    if (take > 0) {
      parts[source.tenantId] = take
      left -= take
    }
  }
  return parts
}

/** «Sucursal Centro tiene $350.00 disponibles.» for every part above its branch's available. */
export function storeCreditSourceErrors(
  sources: readonly StoreCreditSource[],
  parts: StoreCreditSourceParts,
): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const source of sources) {
    if (cents(parts[source.tenantId]) > source.balanceCents) {
      errors[source.tenantId] = `${source.name} tiene ${formatCentsMXN(source.balanceCents)} disponibles.`
    }
  }
  return errors
}

/** The wire tenders of the parts, in the sources' order; only known branches and parts above 0. */
export function storeCreditSourceTenders(
  parts: StoreCreditSourceParts,
  sources: readonly StoreCreditSource[],
): StoreCreditSourceTender[] {
  return sources.flatMap((source) => {
    const amountCents = cents(parts[source.tenantId])
    if (amountCents === 0) return []
    return source.current
      ? [{ method: STORE_CREDIT_METHOD, amountCents }]
      : [{ method: STORE_CREDIT_METHOD, amountCents, sourceTenantId: source.tenantId }]
  })
}

/** «Saldo a favor · Sucursal Centro $150.00» */
export function storeCreditPartLabel(branchName: string, amountCents: number): string {
  return `Saldo a favor · ${branchName} ${formatCentsMXN(amountCents)}`
}

export type LinkedStoreCreditErrorCode =
  | 'STORE_CREDIT_INSUFFICIENT'
  | 'STORE_CREDIT_SOURCE_NOT_LINKED'
  | 'SHARED_STORE_CREDIT_DISABLED'
  | 'STORE_CREDIT_SOURCE_INVALID'
  | 'STORE_CREDIT_SOURCE_DUPLICATE'
  | 'CONCURRENT_UPDATE_CONFLICT'

export interface LinkedStoreCreditError {
  code: LinkedStoreCreditErrorCode
  tenantId?: string
  availableCents?: number
  message: string
}

const CODES: ReadonlySet<string> = new Set<LinkedStoreCreditErrorCode>([
  'STORE_CREDIT_INSUFFICIENT',
  'STORE_CREDIT_SOURCE_NOT_LINKED',
  'SHARED_STORE_CREDIT_DISABLED',
  'STORE_CREDIT_SOURCE_INVALID',
  'STORE_CREDIT_SOURCE_DUPLICATE',
  'CONCURRENT_UPDATE_CONFLICT',
])

export const LINKED_STORE_CREDIT_CONFLICT_MESSAGE =
  'Otra operación usó el saldo a favor de este cliente al mismo tiempo. No se cobró nada: revisa los saldos y vuelve a confirmar.'

function detail(body: Record<string, unknown>, key: string): unknown {
  const details = body.details && typeof body.details === 'object' ? (body.details as Record<string, unknown>) : {}
  return details[key] ?? body[key]
}

/**
 * The linked store-credit refusal of a charge, abono or collection, `null` for anything else. Read
 * only when the sheet offers sources (`linkedStoreCredit` present); without it the callers keep the
 * store-credit messages of main.
 */
export function readLinkedStoreCreditError(
  error: unknown,
  sources: readonly StoreCreditSource[],
): LinkedStoreCreditError | null {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data
  if (!data || typeof data !== 'object') return null
  const body = data as Record<string, unknown>
  const code = typeof body.error === 'string' ? body.error : typeof body.code === 'string' ? body.code : ''
  if (!CODES.has(code)) return null
  const rawTenant = detail(body, 'tenantId')
  const tenantId = typeof rawTenant === 'string' && rawTenant.length > 0 ? rawTenant : undefined
  const rawAvailable = detail(body, 'availableCents')
  const availableCents =
    typeof rawAvailable === 'number' && Number.isSafeInteger(rawAvailable) && rawAvailable >= 0 ? rawAvailable : undefined
  return describeLinkedStoreCreditRefusal({ code: code as LinkedStoreCreditErrorCode, tenantId, availableCents }, sources)
}

/** The words of a linked refusal already read elsewhere (e.g. «Cobrar todo»'s failure reader). */
export function isLinkedStoreCreditCode(code: string | null | undefined): code is LinkedStoreCreditErrorCode {
  return !!code && CODES.has(code)
}

export function describeLinkedStoreCreditRefusal(
  refusal: { code: LinkedStoreCreditErrorCode; tenantId?: string; availableCents?: number },
  sources: readonly StoreCreditSource[],
): LinkedStoreCreditError {
  const { code, tenantId, availableCents } = refusal
  const branch = tenantId ? sources.find((source) => source.tenantId === tenantId)?.name : undefined
  const base = { code, ...(tenantId ? { tenantId } : {}), ...(availableCents !== undefined ? { availableCents } : {}) }
  switch (code) {
    case 'STORE_CREDIT_INSUFFICIENT': {
      const who = branch ?? 'Una de las sucursales'
      const has = availableCents === undefined ? 'tiene menos disponible' : `tiene ${formatCentsMXN(availableCents)} disponibles`
      return { ...base, message: `${who} ya no tiene ese saldo a favor: ${has}. Ajusta el monto y vuelve a confirmar.` }
    }
    case 'STORE_CREDIT_SOURCE_NOT_LINKED':
      return {
        ...base,
        message: `${branch ?? 'Una de las sucursales'} ya no está vinculada con este cliente: quita esa parte y vuelve a confirmar.`,
      }
    case 'SHARED_STORE_CREDIT_DISABLED':
      return {
        ...base,
        message: 'El saldo a favor compartido se apagó: ya solo puedes usar el saldo de esta sucursal. Ajusta el monto y vuelve a confirmar.',
      }
    case 'CONCURRENT_UPDATE_CONFLICT':
      return { ...base, message: LINKED_STORE_CREDIT_CONFLICT_MESSAGE }
    default:
      return {
        ...base,
        message: 'No se pudo usar el saldo de otra sucursal tal como se eligió. Revisa las sucursales y vuelve a confirmar.',
      }
  }
}

/** Whether a set of wire tenders used store credit of another branch. */
export function usesOtherBranchStoreCredit(tenders: ReadonlyArray<{ method: string; sourceTenantId?: string }> | null | undefined): boolean {
  return !!tenders?.some((tender) => tender.method === STORE_CREDIT_METHOD && typeof tender.sourceTenantId === 'string')
}
