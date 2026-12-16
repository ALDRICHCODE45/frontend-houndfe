/**
 * ODD move-user-customer T3 (S7, doc 80 §3.4): the person was moved to another branch while their
 * session was open. Any call (the permission guard, `/auth/refresh`, `/auth/me`) then answers
 * 403 `MEMBERSHIP_MOVED` with the destination. The session is NOT ended: the notice «Te movieron a
 * …» switches them to the destination (`POST /auth/switch-tenant`) and reloads.
 *
 * Pure TypeScript (http.ts imports it): the dialog is loaded lazily, only when it is needed.
 */
import { shallowRef } from 'vue'
import { authStorage } from './auth-storage'
import { emitSessionExpired } from './session-events'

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
type NoticeLoader = () => Promise<{ openMembershipMovedNotice: (info: MembershipMovedInfo) => void }>

const defaultLoader: NoticeLoader = () => import('../membership-moved/openMembershipMovedNotice')

let handler: MovedHandler | null = null
let loader: NoticeLoader = defaultLoader

/** The move being shown, reactive so the open notice follows a newer destination (review R4-003). */
export const activeMembershipMovedRef = shallowRef<MembershipMovedInfo | null>(null)

function openNotice(info: MembershipMovedInfo) {
  void loader()
    .then(({ openMembershipMovedNotice }) => openMembershipMovedNotice(info))
    .catch(() => {
      // Review R4-001: without the notice the session would stay dead (tokens kept, every request
      // 401 → refresh → 403). End it as a failed refresh always did: the login says why.
      activeMembershipMovedRef.value = null
      authStorage.clear()
      emitSessionExpired('refresh-failed')
    })
}

/**
 * Shows the notice once: while it is open, the 403s of the other calls still in flight (polls,
 * the permissions refresh) are the same news and are dropped. A report with ANOTHER destination
 * (a chain of moves) updates the open notice, so «Reintentar» targets the branch of now.
 */
export function reportMembershipMoved(info: MembershipMovedInfo): void {
  const active = activeMembershipMovedRef.value
  if (active) {
    if (active.tenantId !== info.tenantId) activeMembershipMovedRef.value = info
    return
  }
  activeMembershipMovedRef.value = info
  ;(handler ?? openNotice)(info)
}

/** The notice was closed (logout or reload): a new move may be reported again. */
export function settleMembershipMoved(): void {
  activeMembershipMovedRef.value = null
}

/** The move being shown, if any. */
export function activeMembershipMoved(): MembershipMovedInfo | null {
  return activeMembershipMovedRef.value
}

/** Tests only: replaces the dialog opener. */
export function setMembershipMovedHandler(next: MovedHandler | null): void {
  handler = next
  activeMembershipMovedRef.value = null
}

/** Tests only: replaces the lazy loader of the notice chunk. */
export function setMembershipMovedLoader(next: NoticeLoader | null): void {
  loader = next ?? defaultLoader
  activeMembershipMovedRef.value = null
}
