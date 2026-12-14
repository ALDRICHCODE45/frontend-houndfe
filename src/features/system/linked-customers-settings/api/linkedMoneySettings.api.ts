/**
 * linkedMoneySettings.api.ts — `GET/PUT /business-settings/linked-customers` (handoff 76 §9.4).
 *
 * GET: anyone with read:Customer in the session branch. PUT: update:LinkedCustomerMoneySettings in EVERY
 * active branch, else 403 NO_PERMISSION_IN_ALL_BRANCHES with the branches that lack it. Turning a switch
 * on or off moves no money and rewrites nothing.
 */
import { http } from '@/core/shared/api/http'
import type { LinkedMoneySettings, LinkedMoneySettingsPatch } from '../interfaces/linkedMoneySettings.types'

const PATH = '/business-settings/linked-customers'

function mapSettings(raw: unknown): LinkedMoneySettings {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const by = body.updatedBy && typeof body.updatedBy === 'object' ? (body.updatedBy as Record<string, unknown>) : null
  return {
    // Anything that is not exactly `true` reads as off (the default, per branch).
    sharedStoreCredit: body.sharedStoreCredit === true,
    sharedCredit: body.sharedCredit === true,
    updatedAt: typeof body.updatedAt === 'string' && body.updatedAt ? body.updatedAt : null,
    updatedBy: by && typeof by.userId === 'string' && typeof by.name === 'string' ? { userId: by.userId, name: by.name } : null,
  }
}

export const linkedMoneySettingsApi = {
  async get(): Promise<LinkedMoneySettings> {
    const { data } = await http.get<unknown>(PATH)
    return mapSettings(data)
  },
  async put(patch: LinkedMoneySettingsPatch): Promise<LinkedMoneySettings> {
    const { data } = await http.put<unknown>(PATH, patch)
    return mapSettings(data)
  },
}
