/**
 * POS settings transport (handoff 44 §2): `GET` / `PUT /tenants/:tenantId/pos-settings`.
 * The PUT is a full replace whose body is `{ manualPriceManagerApprovalPercent }` plus, only when given,
 * `stockDeductionMode` / `reservedStockPolicy` (handoff 70 §2; an unknown field answers 400), built by
 * allow-list. Responses are parsed at the boundary.
 */
import { http } from '@/core/shared/api/http'
import { posSettingsSchema, type PosSettings, type PosSettingsPutBody } from '../interfaces/pos-settings.types'

const path = (tenantId: string) => `/tenants/${tenantId}/pos-settings`

async function get(tenantId: string): Promise<PosSettings> {
  const { data } = await http.get(path(tenantId))
  return posSettingsSchema.parse(data)
}

async function put(tenantId: string, body: PosSettingsPutBody): Promise<PosSettings> {
  const wire: PosSettingsPutBody = {
    manualPriceManagerApprovalPercent: body.manualPriceManagerApprovalPercent,
    ...(body.stockDeductionMode !== undefined && { stockDeductionMode: body.stockDeductionMode }),
    ...(body.reservedStockPolicy !== undefined && { reservedStockPolicy: body.reservedStockPolicy }),
  }
  const { data } = await http.put(path(tenantId), wire)
  return posSettingsSchema.parse(data)
}

export const posSettingsApi = { get, put }
