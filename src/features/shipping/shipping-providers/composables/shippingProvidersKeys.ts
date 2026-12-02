/** Query keys of the shipping-provider reads (not per tenant: credentials are server-wide). */
export const shippingProvidersKeys = {
  all: ['shipping-providers'] as const,
  providers: (withBalance: boolean) => ['shipping-providers', 'status', { withBalance }] as const,
  locations: (zipCode: string) => ['shipping-providers', 'locations', zipCode] as const,
  commodities: (q: string) => ['shipping-providers', 'insurance-commodities', q] as const,
  cartaPorteProducts: (q: string) => ['shipping-providers', 'carta-porte', 'product-codes', q] as const,
  cartaPortePackagings: () => ['shipping-providers', 'carta-porte', 'packagings'] as const,
  cartaPorteUnits: () => ['shipping-providers', 'carta-porte', 'unit-codes'] as const,
}
