/**
 * ODD move-user-customer T3 (S7, doc 80 §3.4): the person was moved to another branch while their
 * session was open. Any call (the permission guard, `/auth/refresh`, `/auth/me`) then answers
 * 403 `MEMBERSHIP_MOVED` with the destination. The session is NOT ended: the notice «Te movieron a
 * …» switches them to the destination (`POST /auth/switch-tenant`) and reloads.
 *
 * Pure TypeScript (http.ts imports it): the dialog is loaded lazily, only when it is needed.
 */

export interface MembershipMovedInfo {
  /** The branch the person works in now (the end of a chain of moves); null = no branch at all. */
  tenantId: string | null
  tenantName: string | null
  /** Their roles there, for «Aquí puedes: Cajero y Vendedor». */
  roleNames: string[]
  movedAt: string | null
  movedByName: string | null
}

type Raw = Record<string, unknown>
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim().length > 0 ? value : null)

/**
 * The destination of a 403 `MEMBERSHIP_MOVED`, or null for any other failure. `movedTo: null`
 * (backend decision 2026-12-15) is a move to nowhere: `tenantId: null`. A body without `movedTo`
 * at all, or a `movedTo` without its branch, is not usable.
 */
export function readMembershipMoved(error: unknown): MembershipMovedInfo | null {
  const response = isRecord(error) && isRecord(error.response) ? error.response : null
  if (!response || response.status !== 403 || !isRecord(response.data)) return null
  const data = response.data
  if (data.code !== 'MEMBERSHIP_MOVED' || !('movedTo' in data)) return null
  const movedTo = data.movedTo
  if (movedTo !== null && !isRecord(movedTo)) return null
  const tenantId = movedTo ? text(movedTo.tenantId) : null
  if (movedTo && !tenantId) return null
  return {
    tenantId,
    tenantName: movedTo ? text(movedTo.name) : null,
    roleNames: movedTo && Array.isArray(movedTo.roleNames)
      ? movedTo.roleNames.filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
      : [],
    movedAt: text(data.movedAt),
    movedByName: isRecord(data.movedBy) ? text(data.movedBy.name) : null,
  }
}

type MovedHandler = (info: MembershipMovedInfo) => void

let handler: MovedHandler | null = null
let active: MembershipMovedInfo | null = null

function openNotice(info: MembershipMovedInfo) {
  void import('../membership-moved/openMembershipMovedNotice')
    .then(({ openMembershipMovedNotice }) => openMembershipMovedNotice(info))
    .catch(() => {
      // The chunk could not load: let a later call try again.
      active = null
    })
}

/**
 * Shows the notice once: while it is open, the 403s of the other calls still in flight (polls,
 * the permissions refresh) are the same news and are dropped.
 */
export function reportMembershipMoved(info: MembershipMovedInfo): void {
  if (active) return
  active = info
  ;(handler ?? openNotice)(info)
}

/** The notice was closed (logout or reload): a new move may be reported again. */
export function settleMembershipMoved(): void {
  active = null
}

/** The move being shown, if any. */
export function activeMembershipMoved(): MembershipMovedInfo | null {
  return active
}

/** Tests only: replaces the dialog opener. */
export function setMembershipMovedHandler(next: MovedHandler | null): void {
  handler = next
  active = null
}
