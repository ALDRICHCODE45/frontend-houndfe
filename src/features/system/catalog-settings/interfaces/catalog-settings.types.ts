// catalog-settings.types.ts — DTOs and Zod schemas for
// /tenants/:tenantId/catalog-settings.
//
// The Zod schemas are the single source of truth for both the response DTO and
// the PATCH body. The response schema is `.strict()`-shaped so any future
// additive server field that the front has not yet been updated for is parsed
// by the WU2B mappers; the client never enforces structural parsing here for
// unknown keys (a closed-set warning filter lives in the mapper layer).
//
// PATCH body keys are an explicit whitelist: the backend DTO uses
// `forbidNonWhitelisted`, so any extra key (tenantId / effectivePublication /
// priceContexts / warnings / updatedAt) is rejected with 400. The TypeScript
// type mirrors that whitelist.

import { z } from 'zod'

/** Backend-closed stock presentation modes for the tenant default. */
export type OnlineStockPresentationMode =
  | 'SYSTEM_STATUS'
  | 'ABSTRACT_STATUS'
  | 'CUSTOM_QUANTITY'
  | 'HIDDEN'

/** Variant publication mode — typed here for symmetry, body/UI land in WU6. */
export type CatalogPublishMode = 'INHERIT' | 'ON' | 'OFF'

const onlineStockPresentationModeSchema = z.enum([
  'SYSTEM_STATUS',
  'ABSTRACT_STATUS',
  'CUSTOM_QUANTITY',
  'HIDDEN',
])

export const catalogSettingsWarningSchema = z.enum(['DEFAULT_CONTEXT_HAS_NO_VALID_PRICES'])

const catalogPriceContextDtoSchema = z.object({
  priceListId: z.string().min(1),
  name: z.string(),
  isCatalogDefault: z.boolean(),
})

const catalogStockPresentationDefaultDtoSchema = z.object({
  mode: onlineStockPresentationModeSchema,
  customQuantity: z.number().int().nonnegative().nullable(),
})

export const catalogSettingsResponseDtoSchema = z.object({
  catalogPublished: z.boolean(),
  /** Public catalog shows only products with a Published editorial (never null). */
  catalogRequiresPublishedEditorial: z.boolean(),
  effectivePublication: z.boolean(),
  priceContexts: z.array(catalogPriceContextDtoSchema),
  stockPresentationDefault: catalogStockPresentationDefaultDtoSchema,
  /** D32 (handoff 58): the branch «Pedir por WhatsApp» number, E.164, or null. Optional until deployed. */
  whatsappNumber: z.string().nullable().optional(),
  warnings: z.array(z.string()),
  updatedAt: z.string(),
})

export const catalogSettingsPatchBodySchema = z.object({
  catalogPublished: z.boolean().optional(),
  catalogRequiresPublishedEditorial: z.boolean().optional(),
  publicPriceListIds: z.array(z.string().min(1)).optional(),
  catalogDefaultPriceListId: z.string().min(1).nullable().optional(),
  stockPresentationDefault: catalogStockPresentationDefaultDtoSchema.optional(),
  /** D32: normalized E.164 (`+5215512345678`); `null` clears it. Sent only when it changed. */
  whatsappNumber: z.string().nullable().optional(),
})

export type CatalogPriceContextDto = z.infer<typeof catalogPriceContextDtoSchema>
export type CatalogStockPresentationDefaultDto = z.infer<
  typeof catalogStockPresentationDefaultDtoSchema
>
export type CatalogSettingsResponseDto = z.infer<typeof catalogSettingsResponseDtoSchema>
export type CatalogSettingsPatchBody = z.infer<typeof catalogSettingsPatchBodySchema>

/**
 * Editable form snapshot. Derived from the response by
 * `fromCatalogSettingsResponse` in the WU2B mappers. WU2A only ships the
 * shape so PATCH consumers can speak the body type explicitly.
 */
export interface CatalogSettingsDraft {
  catalogPublished: boolean
  catalogRequiresPublishedEditorial: boolean
  publicPriceListIds: string[]
  catalogDefaultPriceListId: string | null
  stockPresentationDefault: CatalogStockPresentationDefaultDto
  /** D32: the number as typed (spaces allowed); normalized at validation and save. Empty = none. */
  whatsappNumber?: string
}

/** UI notice after the default list stopped being public and the next public list took over. */
export interface CatalogDefaultMove {
  fromName: string
  toName: string
}
