/**
 * Audit ENVIOS-03 (Alto, money): the Envíos Perros insurance policy needs a real RFC (handoff 37
 * §11.3): beneficiary `sender` → the shipping origin `rfc`, `recipient` → the customer `rfc`
 * (`422 INSURANCE_RFC_REQUIRED` at label purchase). The POS used to charge the insurance and only
 * learn at purchase that nobody had an RFC. This reads both before the insurance is turned on.
 *
 *   - `origin`           the store has an RFC: «Tienda» works.
 *   - `customer`         only the customer has one: «Cliente» works.
 *   - `none`             neither has one: the label could never be bought with insurance.
 *   - `customer-unknown` the store has none and the customer could not be read (permission/network).
 *   - `unknown`          the origin could not be read: leave the check to the backend.
 *
 * Never throws.
 */
import { customerApi } from '@/features/POS/customers/api/customer.api'
import { shippingSettingsApi } from '@/features/shipping/shipping-settings/api/shippingSettings.api'

export type InsuranceRfcStatus = 'origin' | 'customer' | 'none' | 'customer-unknown' | 'unknown'

const hasRfc = (value: string | null | undefined) => typeof value === 'string' && value.trim().length > 0

export async function checkInsuranceRfc(tenantId: string, customerId: string | null): Promise<InsuranceRfcStatus> {
  if (!tenantId) return 'unknown'
  let originRfc: string | null | undefined
  try {
    const response = await shippingSettingsApi.getOrigin(tenantId)
    originRfc = response.configured ? response.origin?.rfc : null
  } catch {
    return 'unknown'
  }
  if (hasRfc(originRfc)) return 'origin'
  if (!customerId) return 'none'
  try {
    const customer = await customerApi.getById(customerId)
    return hasRfc(customer.rfc) ? 'customer' : 'none'
  } catch {
    return 'customer-unknown'
  }
}

/** Copy shown next to «Asegurar el envío» (Spanish UI). */
export const INSURANCE_RFC_MESSAGES = {
  none:
    'No se puede asegurar: la póliza pide el RFC de la tienda o del cliente y ninguno lo tiene. Captura el RFC de la tienda en Envíos → Origen o el del cliente en su ficha, y vuelve a activarlo.',
  customerUnknown:
    'La tienda no tiene RFC (Envíos → Origen). Para comprar la guía con seguro, el cliente debe tener RFC en su ficha.',
} as const
