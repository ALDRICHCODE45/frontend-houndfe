/** Display helpers of the order workspace (Spanish, Mexico). Pure. */
import type { OptionPickup, PickupLocationAddress, QuotePackage } from '../interfaces/pos-order.types'

const SHORT_DATE = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const LONG_DATE = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** `2026-12-02` → `2 dic` (a calendar date: read in UTC so it never shifts a day). */
export function shortDate(isoDate: string): string {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? isoDate : SHORT_DATE.format(date).replace('.', '')
}

export function longDate(isoDate: string): string {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? isoDate : LONG_DATE.format(date).replace('.', '')
}

const CLOCK = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** `2026-12-04T19:58:00Z` → `13:58` in the device time zone (24 h); `null` when it cannot be read. */
export function clockTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : CLOCK.format(date)
}

export function etaText(etaDays: number | null | undefined): string {
  if (etaDays == null) return 'Sin estimado'
  return etaDays === 1 ? '1 día' : `${etaDays} días`
}

/**
 * Why an option cannot be bought (handoff 37 §2.3): Envíos Perros «Económica con Recolección»
 * (PaqueteExpress / TresGuerras) needs the pickup scheduled at purchase, which v1 cannot send
 * (422 PICKUP_REQUIRED_AT_PURCHASE). `null` when the option can be bought.
 */
export function optionPurchaseBlockReason(option: { pickup?: OptionPickup | null }): string | null {
  if (option.pickup?.requiredAtPurchase) {
    return 'Pide agendar la recolección al comprar la guía y todavía no se puede desde el punto de venta. Elige otra tarifa.'
  }
  return null
}

export function pickupText(pickup: OptionPickup | null | undefined): string {
  if (!pickup || !pickup.available) return 'Sin recolección'
  if (pickup.requiredAtPurchase) return 'Se agenda al comprar'
  if (pickup.earliestDate) return `Desde ${shortDate(pickup.earliestDate)}`
  return 'Disponible'
}

/** 17800 g → `17.8 kg`; under 1 kg in grams. */
export function weightText(grams: number): string {
  if (grams < 1000) return `${grams} g`
  const kg = Math.round(grams / 100) / 10
  return `${kg} kg`
}

export function dimensionsText(pkg: Pick<QuotePackage, 'lengthCm' | 'widthCm' | 'heightCm'>): string {
  return `${pkg.lengthCm} × ${pkg.widthCm} × ${pkg.heightCm} cm`
}

/** Today in the browser's calendar as `YYYY-MM-DD` (min of the pickup date). */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/**
 * One line for the branch address of a store pickup (handoff 36 §3
 * `pickupLocation.address`): the backend `formatted` text, else built from the
 * fields («Calle 5, Industrial, Monterrey, Nuevo León, C.P. 64000»); `null` when empty.
 */
export function pickupAddressText(address: PickupLocationAddress | null | undefined): string | null {
  if (!address) return null
  const formatted = address.formatted?.trim()
  if (formatted) return formatted
  const parts = [
    address.addressLine1,
    address.addressLine2,
    address.neighborhood,
    address.municipality,
    address.state,
    address.postalCode ? `C.P. ${address.postalCode}` : null,
  ]
    .map((part) => part?.trim())
    .filter(Boolean)
  return parts.length ? parts.join(', ') : null
}
