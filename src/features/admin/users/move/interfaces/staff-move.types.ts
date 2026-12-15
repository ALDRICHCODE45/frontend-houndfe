/**
 * ODD move-user-customer T3 (S2–S4, S6, S7; doc 80 §3): move a staff user to another branch.
 * Shapes after the defensive readers in `../api/staffMove.api.ts`.
 */

export interface StaffMoveBlocker {
  code: string
  message: string | null
  /** `OPEN_TILL`: the till to close. */
  cashSessionId: string | null
  /** `ACCOUNT_MANAGED_ELSEWHERE`: the branches where you lack «Mover empleados a otra sucursal». */
  branchNames: string[]
}

export interface StaffMoveTarget {
  tenantId: string
  name: string | null
  /** True only when the server says so AND no blocker came with it. */
  canMoveHere: boolean
  isMemberAlready: boolean
  blockers: StaffMoveBlocker[]
}

export interface StaffMoveRole {
  id: string
  name: string
}

export interface StaffMoveEligibility {
  canMove: boolean
  user: { id: string; name: string | null; email: string | null } | null
  originRoles: StaffMoveRole[]
  otherBranches: Array<{ tenantId: string; name: string | null }>
  blockers: StaffMoveBlocker[]
  targets: StaffMoveTarget[]
}

export interface StaffMoveTargetRole extends StaffMoveRole {
  grantable: boolean
  reason: string | null
}

export const STAFF_WORK_KINDS = ['DRAFT_SALE', 'QUOTATION', 'DELIVERY_ROUTE', 'CHATBOT_REQUEST'] as const
export type StaffWorkKind = (typeof STAFF_WORK_KINDS)[number]

export interface StaffWorkItem {
  id: string
  title: string
  subtitle: string | null
  updatedAt: string | null
  /** An ACTIVE route when the person leaves the origin: only REASSIGN is accepted (§3.2). */
  required: boolean
}

export interface StaffWorkCandidate {
  userId: string
  name: string
}

export interface StaffWorkGroup {
  kind: StaffWorkKind
  label: string
  items: StaffWorkItem[]
  candidates: StaffWorkCandidate[]
}

export interface StaffMoveWarning {
  code: string
  message: string | null
}

export interface StaffMovePreview {
  token: string
  expiresAt: string | null
  keepOrigin: boolean
  targetRoles: StaffMoveTargetRole[]
  currentTargetRoleIds: string[]
  /** Always the four groups, in this order (§3.2), even when the server leaves one out. */
  openWork: StaffWorkGroup[]
  warnings: StaffMoveWarning[]
}

export type StaffWorkResolution = { action: 'KEEP' } | { action: 'REASSIGN'; toUserId: string }

export interface StaffMoveRequest {
  token: string
  targetTenantId: string
  keepOrigin: boolean
  targetRoleIds: string[]
  reason: string
  resolutions: Array<
    { kind: StaffWorkKind; id: string; action: 'KEEP' } | { kind: StaffWorkKind; id: string; action: 'REASSIGN'; toUserId: string }
  >
}

export interface StaffMoveResult {
  moveId: string | null
  fromTenantId: string | null
  toTenantId: string
  keepOrigin: boolean
  reassigned: number
  kept: number
  movedAt: string | null
}

/** One item of `GET /users/:userId/moves` → `{ items: [...] }` (§3.5, backend shape 2026-12-15). */
export interface StaffMoveRecord {
  id: string
  fromTenantId: string | null
  fromName: string | null
  toTenantId: string | null
  toName: string | null
  keepOrigin: boolean
  fromRoleNames: string[]
  toRoleNames: string[]
  reason: string | null
  reassigned: number
  kept: number
  movedAt: string | null
  movedByName: string | null
}

export const STAFF_MOVE_CHANGED_PARTS = ['blockers', 'openWork', 'targetRoles'] as const
export type StaffMoveChangedPart = (typeof STAFF_MOVE_CHANGED_PARTS)[number]

/** A row of «Movidos a otra sucursal» (`GET /admin/users?moved=out`, §3.5). */
export interface MovedOutUser {
  id: string
  moveId: string | null
  name: string
  email: string | null
  movedToName: string | null
  movedToTenantId: string | null
  movedAt: string | null
  movedByName: string | null
  readOnly: boolean
}

export interface MovedOutList {
  /** False when the server does not know the filter yet (rejects it, or ignores it). */
  supported: boolean
  rows: MovedOutUser[]
}

/** `GET /admin/users/:id` of a moved person (§3.5): read only. */
export interface MovedUserDetail {
  readOnly: boolean
  movedToName: string | null
  movedAt: string | null
  movedByName: string | null
}
