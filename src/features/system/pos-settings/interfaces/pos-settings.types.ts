/**
 * POS settings of a branch (handoff 44 §2). `manualPriceManagerApprovalPercent` is an integer 1–99, or
 * `null` = a manager is never asked. `updatedAt: null` means the branch was never configured.
 */
import { z } from 'zod'

export const posSettingsSchema = z.object({
  manualPriceManagerApprovalPercent: z.number().int().min(1).max(99).nullable(),
  updatedAt: z.string().nullable(),
})

export type PosSettings = z.infer<typeof posSettingsSchema>

/** Full replace: the key is required (`null` turns approval off). */
export interface PosSettingsPutBody {
  manualPriceManagerApprovalPercent: number | null
}
