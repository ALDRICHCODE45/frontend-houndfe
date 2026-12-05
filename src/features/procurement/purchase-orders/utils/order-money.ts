import type { OrderTotal, TaxBasis } from '../interfaces/purchase-order.types'
import { isValidOrderAmount, validateOrderQuantity } from './order-quantities'

// Exact decimal arithmetic on plain decimal strings (scaled BigInt), so what the screen adds up
// matches the server's numeric math to the last digit: 3 × 28.3333 = 84.9999, never 84.99990000001.

function split(amount: string) {
  const negative = amount.startsWith('-')
  const [whole = '0', fraction = ''] = amount.replace('-', '').split('.')
  return { negative, whole, fraction }
}
function format(value: bigint, scale: number): string {
  const digits = (value < 0n ? -value : value).toString().padStart(scale + 1, '0')
  const whole = digits.slice(0, digits.length - scale)
  return `${value < 0n ? '-' : ''}${whole}${scale ? `.${digits.slice(-scale)}` : ''}`
}

/** Adds plain decimal strings exactly, e.g. "0.1" + "0.2" = "0.3". */
export function addDecimals(amounts: readonly string[]): string {
  const scale = Math.max(0, ...amounts.map(amount => amount.split('.')[1]?.length ?? 0))
  const total = amounts.reduce((sum, amount) => {
    const { negative, whole, fraction } = split(amount)
    const value = BigInt(whole + fraction.padEnd(scale, '0'))
    return sum + (negative ? -value : value)
  }, 0n)
  return format(total, scale)
}

/** Multiplies two non-negative plain decimal strings exactly, e.g. "3" × "28.3333" = "84.9999". */
export function multiplyDecimals(a: string, b: string): string {
  const left = split(a); const right = split(b)
  const product = BigInt(left.whole + left.fraction) * BigInt(right.whole + right.fraction)
  return format(product, left.fraction.length + right.fraction.length)
}

/** quantity × unit cost while both are valid wire values; null while either is missing or malformed. */
export function lineSubtotalOf(quantity: string | null | undefined, amount: string | null | undefined): string | null {
  if (!quantity || !amount) return null
  if (validateOrderQuantity(quantity, null) === 'invalid' || !isValidOrderAmount(amount)) return null
  return multiplyDecimals(quantity, amount)
}

export interface BasisAmount { amount: string; taxBasis: TaxBasis }
/** One exact total per tax basis (EXCLUDES_TAX first, never mixed) and how many entries had no amount. */
export function sumByBasis(entries: ReadonlyArray<BasisAmount | null>): { totals: OrderTotal[]; missing: number } {
  const byBasis = new Map<TaxBasis, string[]>()
  let missing = 0
  for (const entry of entries) {
    if (!entry) { missing += 1; continue }
    byBasis.set(entry.taxBasis, [...(byBasis.get(entry.taxBasis) ?? []), entry.amount])
  }
  const totals = (['EXCLUDES_TAX', 'INCLUDES_TAX'] as const).filter(basis => byBasis.has(basis))
    .map(basis => ({ amount: addDecimals(byBasis.get(basis)!), currency: 'MXN' as const, taxBasis: basis }))
  return { totals, missing }
}

/** Integer cents (catalog money) as a plain decimal string: 7200 → "72.00". */
export function centsToDecimal(cents: number): string {
  return format(BigInt(Math.round(cents)), 2)
}
