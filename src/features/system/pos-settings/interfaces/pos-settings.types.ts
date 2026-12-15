/**
 * POS settings of a branch (handoff 44 §2, handoff 70 §2). `manualPriceManagerApprovalPercent` is an
 * integer 1–99, or `null` = a manager is never asked. `updatedAt: null` means the branch was never
 * configured. `stockDeductionMode` / `reservedStockPolicy` default to `AT_SALE` / `BLOCK` (nothing
 * changes) when the server omits them. Handoff 72 §2 adds the branch credit defaults (15 days, no
 * limit, WARN, overdue not checked, reminders off at [-3, 0, 7]), with the same «absent = default».
 * Handoff 74 §2 adds the bot cancellation approval and the refund deduction policy (INSTANT, no
 * threshold, 24 h reminder, no deduction): an older backend that omits them changes nothing.
 * ODD move-sale T4 adds `saleMoveClosedTillCorrectionMaxDays` (30 by default, `null` = no limit).
 */
import { z } from 'zod'

export const STOCK_DEDUCTION_MODES = ['AT_SALE', 'AT_DELIVERY'] as const
export const RESERVED_STOCK_POLICIES = ['BLOCK', 'ALLOW_WITH_PIN'] as const

/** Handoff 72 §2: what a charge over the customer's credit limit / with overdue debt does. */
export const CREDIT_OVER_LIMIT_POLICIES = ['ALLOW', 'WARN', 'ALLOW_WITH_PIN', 'BLOCK'] as const
export const CREDIT_OVERDUE_POLICIES = ['OFF', 'WARN', 'ALLOW_WITH_PIN', 'BLOCK'] as const

/** Handoff 74 §2: when a paid cancellation asked by the customer on WhatsApp needs the team's approval. */
export const BOT_CANCEL_MODES = ['INSTANT', 'APPROVAL_ABOVE_THRESHOLD', 'ALWAYS_APPROVAL'] as const
/** Handoff 74 §2: the expected deduction the branch computes on every cancellation (owner S4). */
export const REFUND_DEDUCTION_TYPES = ['NONE', 'SHIPPING', 'PERCENT'] as const

export type StockDeductionMode = (typeof STOCK_DEDUCTION_MODES)[number]
export type ReservedStockPolicy = (typeof RESERVED_STOCK_POLICIES)[number]
export type CreditOverLimitPolicy = (typeof CREDIT_OVER_LIMIT_POLICIES)[number]
export type CreditOverduePolicy = (typeof CREDIT_OVERDUE_POLICIES)[number]
export type BotCancelMode = (typeof BOT_CANCEL_MODES)[number]
export type RefundDeductionType = (typeof REFUND_DEDUCTION_TYPES)[number]

/** `percent` is 0.01–100 with `PERCENT`, `null` with the other types. */
export const refundDeductionPolicySchema = z.object({
  type: z.enum(REFUND_DEDUCTION_TYPES),
  percent: z.number().min(0.01).max(100).nullable().default(null),
})

export type RefundDeductionPolicy = z.infer<typeof refundDeductionPolicySchema>

export const posSettingsSchema = z.object({
  manualPriceManagerApprovalPercent: z.number().int().min(1).max(99).nullable(),
  stockDeductionMode: z.enum(STOCK_DEDUCTION_MODES).default('AT_SALE'),
  reservedStockPolicy: z.enum(RESERVED_STOCK_POLICIES).default('BLOCK'),
  // Handoff 72 §2: defaults change nothing until the branch configures credit.
  defaultCreditDays: z.number().int().min(1).max(365).default(15),
  defaultCreditLimitCents: z.number().int().min(0).nullable().default(null),
  creditOverLimitPolicy: z.enum(CREDIT_OVER_LIMIT_POLICIES).default('WARN'),
  creditOverduePolicy: z.enum(CREDIT_OVERDUE_POLICIES).default('OFF'),
  creditRemindersEnabled: z.boolean().default(false),
  creditReminderOffsetsDays: z.array(z.number().int().min(-30).max(90)).max(5).default([-3, 0, 7]),
  // Handoff 74 §2: defaults keep today's behavior (cancel at once, no deduction).
  botCancelMode: z.enum(BOT_CANCEL_MODES).default('INSTANT'),
  botCancelApprovalThresholdCents: z.number().int().min(0).nullable().default(null),
  botCancelApprovalReminderHours: z.number().int().min(1).max(168).default(24),
  refundDeductionPolicy: refundDeductionPolicySchema.default({ type: 'NONE', percent: null }),
  // ODD move-sale T4 (doc 79 §6, §7.2): days after its cut a closed till can still be corrected by
  // moving a sale; `null` = no limit, 30 when the server omits it.
  saleMoveClosedTillCorrectionMaxDays: z.number().int().min(0).max(3650).nullable().default(30).catch(30),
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
  /**
   * Handoff 72 §2: all optional (absent keeps the saved value). `defaultCreditLimitCents: null`
   * removes the limit; the policies, the days, the switch and the offsets never accept `null` (400).
   */
  defaultCreditDays?: number
  defaultCreditLimitCents?: number | null
  creditOverLimitPolicy?: CreditOverLimitPolicy
  creditOverduePolicy?: CreditOverduePolicy
  creditRemindersEnabled?: boolean
  creditReminderOffsetsDays?: number[]
  /**
   * Handoff 74 §2: all optional (absent keeps the saved value). `botCancelApprovalThresholdCents: null`
   * removes the threshold; the mode, the reminder hours and the policy never accept `null` (400).
   */
  botCancelMode?: BotCancelMode
  botCancelApprovalThresholdCents?: number | null
  botCancelApprovalReminderHours?: number
  refundDeductionPolicy?: RefundDeductionPolicy
  /** ODD move-sale T4 (doc 79 §7.2): 0–3650, or `null` = no limit; absent keeps the saved value. */
  saleMoveClosedTillCorrectionMaxDays?: number | null
}
