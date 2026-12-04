/**
 * Who can approve a manual price beyond the threshold (handoff 44 §4, T4h1).
 *
 * `GET /pos-settings/approvers` (branch from the token, `update:Sale`) answers exactly the users who
 * pass the approval check: `[{ id, name, hasPin, lockedUntil }]`, sorted by name. Until it is deployed
 * it answers 404 and the picker falls back to the branch members of `GET /users/assignable`, whose PIN
 * state is unknown (the backend then answers APPROVAL_NOT_ALLOWED / APPROVAL_PIN_NOT_SET inline).
 * Any other error reaches the caller. This is the only seam the dialog depends on.
 */
import { http } from '@/core/shared/api/http'
import type { ApproverOption, ApproversResult } from '../interfaces/approval.types'

function statusOf(error: unknown): number | null {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status
  return typeof status === 'number' ? status : null
}

function toOption(row: unknown): ApproverOption | null {
  if (!row || typeof row !== 'object') return null
  const { id, name, hasPin, lockedUntil } = row as Record<string, unknown>
  if (typeof id !== 'string' || !id || typeof name !== 'string') return null
  return {
    id,
    name,
    hasPin: typeof hasPin === 'boolean' ? hasPin : null,
    lockedUntil: typeof lockedUntil === 'string' ? lockedUntil : null,
  }
}

function toOptions(data: unknown): ApproverOption[] {
  return Array.isArray(data) ? data.map(toOption).filter((row): row is ApproverOption => row !== null) : []
}

export async function loadApprovers(): Promise<ApproversResult> {
  try {
    const { data } = await http.get<unknown>('/pos-settings/approvers')
    return { source: 'approvers', approvers: toOptions(data) }
  } catch (error) {
    if (statusOf(error) !== 404) throw error
  }
  const { data } = await http.get<unknown>('/users/assignable')
  return {
    source: 'assignable',
    approvers: toOptions(data).map((row) => ({ ...row, hasPin: null, lockedUntil: null })),
  }
}

export const approvalApi = { loadApprovers }
