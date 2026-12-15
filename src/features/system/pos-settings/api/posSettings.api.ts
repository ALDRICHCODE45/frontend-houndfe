/**
 * POS settings transport (handoff 44 §2): `GET` / `PUT /tenants/:tenantId/pos-settings`.
 * The PUT is a full replace whose body is `{ manualPriceManagerApprovalPercent }` plus, only when given,
 * `stockDeductionMode` / `reservedStockPolicy` (handoff 70 §2; an unknown field answers 400), built by
 * allow-list. Handoff 72 §2 adds the six credit keys (absent = unchanged; a `null` policy, days,
 * switch or offsets would answer 400, so it is never sent). Handoff 74 §2 adds the four cancellation
 * keys with the same rule: only the threshold may carry `null`. ODD move-sale T4 adds the closed-till
 * correction limit (`null` = no limit, sent only when given). Responses are parsed at the boundary.
 */
import { http } from '@/core/shared/api/http'
import { posSettingsSchema, type PosSettings, type PosSettingsPutBody } from '../interfaces/pos-settings.types'

const path = (tenantId: string) => `/tenants/${tenantId}/pos-settings`

async function get(tenantId: string): Promise<PosSettings> {
  const { data } = await http.get(path(tenantId))
  return posSettingsSchema.parse(data)
}

/** A key that never accepts `null` on the wire: only a real value goes, else the key is omitted. */
const given = <K extends keyof PosSettingsPutBody>(body: PosSettingsPutBody, key: K) =>
  body[key] !== undefined && body[key] !== null ? { [key]: body[key] } : {}

async function put(tenantId: string, body: PosSettingsPutBody): Promise<PosSettings> {
  const wire: PosSettingsPutBody = {
    manualPriceManagerApprovalPercent: body.manualPriceManagerApprovalPercent,
    ...given(body, 'stockDeductionMode'),
    ...given(body, 'reservedStockPolicy'),
    // Handoff 72 §2: `null` removes the limit, so only this credit key may carry it.
    ...(body.defaultCreditLimitCents !== undefined && { defaultCreditLimitCents: body.defaultCreditLimitCents }),
    ...given(body, 'defaultCreditDays'),
    ...given(body, 'creditOverLimitPolicy'),
    ...given(body, 'creditOverduePolicy'),
    ...given(body, 'creditRemindersEnabled'),
    ...given(body, 'creditReminderOffsetsDays'),
    // Handoff 74 §2: `null` removes the threshold; a null mode, hours or policy would answer 400.
    ...given(body, 'botCancelMode'),
    ...(body.botCancelApprovalThresholdCents !== undefined && {
      botCancelApprovalThresholdCents: body.botCancelApprovalThresholdCents,
    }),
    ...given(body, 'botCancelApprovalReminderHours'),
    ...(body.refundDeductionPolicy && {
      refundDeductionPolicy: { type: body.refundDeductionPolicy.type, percent: body.refundDeductionPolicy.percent },
    }),
    // ODD move-sale T4 (doc 79 §7.2): `null` removes the limit, so this key may carry it.
    ...(body.saleMoveClosedTillCorrectionMaxDays !== undefined && {
      saleMoveClosedTillCorrectionMaxDays: body.saleMoveClosedTillCorrectionMaxDays,
    }),
  }
  const { data } = await http.put(path(tenantId), wire)
  return posSettingsSchema.parse(data)
}

export const posSettingsApi = { get, put }
