// Shipping support policy («apoyo de envío») — slice 1 contract
// (odd/handoff/40-shipping-support-policy-slice1.md). Amounts in cents, dates ISO.

export type SupportRuleType = 'PER_PIECE' | 'FREE_FROM_TOTAL' | 'PERCENT_OF_COST' | 'FIXED_PER_ORDER' | 'NONE'

export type SupportRule =
  | { type: 'PER_PIECE'; amountCents: number; minUnitPriceCents: number }
  | { type: 'FREE_FROM_TOTAL'; minOrderTotalCents: number }
  | { type: 'PERCENT_OF_COST'; percent: number }
  | { type: 'FIXED_PER_ORDER'; amountCents: number }
  | { type: 'NONE' }

export interface SupportAppliesTo {
  carrier: boolean
  ownRouteSurcharge: boolean
}

export interface SupportBotEscalation {
  orderTotalAboveCents: number | null
  supportAboveCents: number | null
}

export interface SupportPolicyActor {
  id: string
  name: string
}

/** GET /shipping/support-policy (read:ShippingSupport). */
export interface SupportPolicyView {
  id: string
  version: number
  active: boolean
  publishedAt: string
  actor: SupportPolicyActor | null
  note: string | null
  rules: SupportRule[]
  combine: 'MAX'
  appliesTo: SupportAppliesTo
  maxPerOrderCents: number | null
  botEscalation: SupportBotEscalation
}

/** The policy part of the PUT body; also the optional draft `policy` of the preview. */
export interface SupportPolicyBody {
  rules: SupportRule[]
  appliesTo: SupportAppliesTo
  maxPerOrderCents: number | null
  botEscalation: SupportBotEscalation
}

/** PUT /shipping/support-policy (manage:ShippingSupport). */
export interface PublishSupportPolicyBody extends SupportPolicyBody {
  expectedVersion: number
  note?: string
}

export type SupportPolicyWarning = 'NO_SUPPORT_APPLIES'

export interface PublishSupportPolicyResponse {
  policy: SupportPolicyView
  warnings: SupportPolicyWarning[]
}

/** GET /shipping/support-policy/versions — newest first. */
export interface SupportPolicyVersion extends SupportPolicyView {
  changes: string[]
}

export type SupportZoneType = 'CARRIER_ONLY' | 'SURCHARGE' | 'FREE'

export interface SupportPreviewLine {
  netUnitPriceCents: number
  quantity: number
}

/** POST /shipping/support-policy/preview — without `policy` the active one is used. */
export interface SupportPreviewBody {
  policy?: SupportPolicyBody
  lines: SupportPreviewLine[]
  shippingCostCents: number
  zoneType: SupportZoneType
}

export type SupportRuleKind = Exclude<SupportRuleType, 'NONE'>

export interface SupportPreviewResult {
  supportCents: number
  customerChargeCents: number
  winningRule: SupportRuleType | null
  breakdown: Array<{ type: SupportRuleType; amountCents: number; applies: boolean }>
  cappedBy: null | 'COST' | 'MAX_PER_ORDER'
  freeShippingRemainingCents: number | null
  wouldEscalateBot: { escalate: boolean; reasonCode: null | 'ORDER_OVER_LIMIT' | 'SUPPORT_OVER_LIMIT' }
  policyVersion: number | null
}

export type SupportPolicyInvalidRule = 'EMPTY' | 'NONE_NOT_ALONE' | 'DUPLICATE_TYPE' | 'OUT_OF_RANGE' | 'NEGATIVE' | 'REQUIRED'
