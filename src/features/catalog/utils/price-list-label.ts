import type { PublicCatalogPriceContextDto } from '../interfaces/public-catalog-price-context.types'

/** What a customer reads for the branch's default list when it has no customer-facing name. */
export const DEFAULT_PRICE_LIST_LABEL = 'Precio regular'

/** «MAYOREO» → «Mayoreo»: an all-caps internal name reads as shouting in the store. */
function sentenceCase(name: string): string {
  const text = name.trim()
  if (text !== text.toLocaleUpperCase('es-MX') || text === text.toLocaleLowerCase('es-MX')) return text
  const lower = text.toLocaleLowerCase('es-MX')
  return lower.charAt(0).toLocaleUpperCase('es-MX') + lower.slice(1)
}

/**
 * The name a customer sees for a price list (CHATBOT-CATALOGO-17, D33): its customer-facing name
 * when the backend sends one; else, for the branch default, «Precio regular» (never the internal
 * «PUBLICO»); else the list name without shouting capitals.
 */
export function customerPriceListLabel(
  context: Pick<PublicCatalogPriceContextDto, 'name' | 'isCatalogDefault' | 'customerFacingName'>,
): string {
  const facing = context.customerFacingName?.trim()
  if (facing) return facing
  if (context.isCatalogDefault) return DEFAULT_PRICE_LIST_LABEL
  return sentenceCase(context.name)
}
