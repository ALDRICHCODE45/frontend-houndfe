/**
 * The caller's own approval PIN (handoff 44 §3). Opens with `validate:PriceOverride`,
 * `approve:ReservedStockOverride` or `approve:CreditLimitOverride` (handoff 70 §8.2, 72 §5.2); the same
 * PIN authorizes every approval the person has.
 *
 * `GET /pos-settings/approval-pin` → `{ hasPin, lockedUntil, pinSetAt }` (the PIN is never returned).
 * `PUT` sets or changes it with the login password; the body is exactly `{ currentPassword, pin }`.
 * Nothing here logs, caches or keeps either secret.
 */
import { http } from '@/core/shared/api/http'
import type { ApprovalPinPutBody, ApprovalPinStatus } from '../interfaces/profile.types'

const URL = '/pos-settings/approval-pin'

function toStatus(data: unknown): ApprovalPinStatus {
  const row = (data ?? {}) as Record<string, unknown>
  return {
    hasPin: row.hasPin === true,
    lockedUntil: typeof row.lockedUntil === 'string' ? row.lockedUntil : null,
    pinSetAt: typeof row.pinSetAt === 'string' ? row.pinSetAt : null,
  }
}

export const approvalPinApi = {
  async getStatus(): Promise<ApprovalPinStatus> {
    const { data } = await http.get<unknown>(URL)
    return toStatus(data)
  },

  async setPin(body: ApprovalPinPutBody): Promise<ApprovalPinStatus> {
    const { data } = await http.put<unknown>(URL, { currentPassword: body.currentPassword, pin: body.pin })
    return toStatus(data)
  },
}
