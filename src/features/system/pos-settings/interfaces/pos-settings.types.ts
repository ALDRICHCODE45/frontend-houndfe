/**
 * POS settings of a branch (handoff 44 §2, handoff 70 §2). `manualPriceManagerApprovalPercent` is an
 * integer 1–99, or `null` = a manager is never asked. `updatedAt: null` means the branch was never
 * configured. `stockDeductionMode` / `reservedStockPolicy` default to `AT_SALE` / `BLOCK` (nothing
 * changes) when the server omits them.
 */
import { z } from 'zod'

export const STOCK_DEDUCTION_MODES = ['AT_SALE', 'AT_DELIVERY'] as const
export const RESERVED_STOCK_POLICIES = ['BLOCK', 'ALLOW_WITH_PIN'] as const

export type StockDeductionMode = (typeof STOCK_DEDUCTION_MODES)[number]
export type ReservedStockPolicy = (typeof RESERVED_STOCK_POLICIES)[number]

export const posSettingsSchema = z.object({
  manualPriceManagerApprovalPercent: z.number().int().min(1).max(99).nullable(),
  stockDeductionMode: z.enum(STOCK_DEDUCTION_MODES).default('AT_SALE'),
  reservedStockPolicy: z.enum(RESERVED_STOCK_POLICIES).default('BLOCK'),
  updatedAt: z.string().nullable(),
})

export type PosSettings = z.infer<typeof posSettingsSchema>

/**
 * Full replace of the threshold: the key is required (`null` turns approval off). The two stock
 * fields are optional: absent keeps the saved value (handoff 70 §2).
 */
export interface PosSettingsPutBody {
  manualPriceManagerApprovalPercent: number | null
  stockDeductionMode?: StockDeductionMode
  reservedStockPolicy?: ReservedStockPolicy
}
