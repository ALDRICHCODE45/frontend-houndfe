/** Public response contract for GET /public/catalog/:tenantSlug/price-contexts. */
export interface PublicCatalogPriceContextDto {
  priceListId: string
  name: string
  isCatalogDefault: boolean
  /**
   * Name for customers («Precio regular»), D33 (proposed `GlobalPriceList.customerFacingName`,
   * backend handoff 58). Absent on a backend without it; `null` when the list has none.
   */
  customerFacingName?: string | null
}
