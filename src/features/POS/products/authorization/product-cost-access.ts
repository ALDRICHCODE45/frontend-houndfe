// D3 (PRODUCTOS-12, handoffs 50 §11 / 51): the purchase cost, the margin and the gain are visible only with
// read:ProductCost. Decided from the session permission list, never from keys missing in a response.
// manage:all implies it; manage:Product does NOT, and neither do create/update:Product or inventory access.
export function canReadProductCost(codes: readonly string[]): boolean {
  return codes.includes('manage:all') || codes.includes('read:ProductCost')
}
