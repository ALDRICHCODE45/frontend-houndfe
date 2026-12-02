// shippingProviders.api.ts — GET /shipping/providers and GET /shipping/locations
// (backend handoff 34 §1–§2, `read:Shipment`). Read-only: credentials stay in
// the server .env (S5). Responses are returned as the backend sends them.

import { http } from '@/core/shared/api/http'
import type {
  CartaPorteCatalogResponse,
  CartaPortePackaging,
  CartaPorteProductCode,
  CartaPorteUnitCode,
  InsuranceCommoditiesResponse,
  ShippingLocations,
  ShippingProvidersResponse,
} from '../interfaces/shipping-providers.types'

/** Never quotes. Without `withBalance` no provider is called; with it each connected one is asked (5 s timeout). */
async function getProviders(options: { withBalance?: boolean } = {}): Promise<ShippingProvidersResponse> {
  const params: Record<string, string> = options.withBalance ? { withBalance: 'true' } : {}
  const { data } = await http.get<ShippingProvidersResponse>('/shipping/providers', { params })
  return data
}

/** Sepomex colonias for a 5-digit zip code. 400 ZIP_CODE_INVALID; 503 LOCATIONS_UNAVAILABLE without Envíos Perros. */
async function getLocations(zipCode: string): Promise<ShippingLocations> {
  const { data } = await http.get<ShippingLocations>('/shipping/locations', { params: { zipCode } })
  return data
}

/**
 * Envíos Perros insurance catalog (handoff 35 §6, `read:Shipment`): its labels need the exact `id` +
 * `description`. `q` matches description or category; at most 100 rows. 503
 * INSURANCE_COMMODITIES_UNAVAILABLE when the provider cannot answer.
 */
async function getInsuranceCommodities(q: string, options: { signal?: AbortSignal } = {}): Promise<InsuranceCommoditiesResponse> {
  const { data } = await http.get<InsuranceCommoditiesResponse>('/shipping/insurance/commodities', { params: { q }, signal: options.signal })
  return data
}

/**
 * Carta Porte product / service keys (handoff 37 §10): `q` ≥ 2 characters (400 QUERY_TOO_SHORT
 * otherwise, never sent); 8 digits = exact code lookup, else a description search (≤ 30 items).
 * 503 CARTA_PORTE_CATALOG_UNAVAILABLE `{ provider, reason }` when Skydropx cannot answer.
 */
async function getCartaPorteProductCodes(
  q: string,
  options: { signal?: AbortSignal } = {},
): Promise<CartaPorteCatalogResponse<CartaPorteProductCode>> {
  const { data } = await http.get<CartaPorteCatalogResponse<CartaPorteProductCode>>('/shipping/carta-porte/product-codes', {
    params: { q },
    signal: options.signal,
  })
  return data
}

/** Skydropx packaging catalog, whole (filtered locally). 503 CARTA_PORTE_CATALOG_UNAVAILABLE. */
async function getCartaPortePackagings(): Promise<CartaPorteCatalogResponse<CartaPortePackaging>> {
  const { data } = await http.get<CartaPorteCatalogResponse<CartaPortePackaging>>('/shipping/carta-porte/packagings')
  return data
}

/** SAT unit codes: a short static list; never 503. */
async function getCartaPorteUnitCodes(): Promise<CartaPorteCatalogResponse<CartaPorteUnitCode>> {
  const { data } = await http.get<CartaPorteCatalogResponse<CartaPorteUnitCode>>('/shipping/carta-porte/unit-codes')
  return data
}

export const shippingProvidersApi = {
  getProviders,
  getLocations,
  getInsuranceCommodities,
  getCartaPorteProductCodes,
  getCartaPortePackagings,
  getCartaPorteUnitCodes,
}
