/**
 * ODD move-user-customer T3 (S3, S8; doc 80 §5; board 06): «Crear usuario» with the «Sucursal»
 * field. The branch is always visible and chosen, never guessed: the current one comes selected,
 * others can be added, and each chosen branch asks for its roles by hand (none preselected).
 * Everything is created in one transaction: a refused branch means nothing was created.
 */
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'

export interface CreateOptionRole {
  id: string
  name: string
  grantable: boolean
}

export interface CreateOptionBranch {
  tenantId: string
  name: string
  isCurrent: boolean
  roles: CreateOptionRole[]
}

export interface CreateBranchChoices {
  /** Chosen branches (tenant ids). */
  selected: string[]
  /** Roles picked by hand for each branch. */
  roles: Record<string, string[]>
}

export interface CreateMembership {
  tenantId: string
  roleIds: string[]
}

type Raw = Record<string, unknown>
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim().length > 0 ? value : null)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function parseRole(raw: unknown): CreateOptionRole | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (!id) return null
  // Only an explicit `true` is grantable: the server is the one that knows.
  return { id, name: text(raw.name) ?? 'Rol', grantable: raw.grantable === true }
}

/** `GET /admin/users/create-options` (§5.1): usable branches, the current one first. */
export function parseCreateOptions(raw: unknown): CreateOptionBranch[] {
  const body = isRecord(raw) ? raw : {}
  const branches: CreateOptionBranch[] = []
  for (const entry of list(body.branches)) {
    if (!isRecord(entry)) continue
    const tenantId = text(entry.tenantId)
    if (!tenantId || branches.some((branch) => branch.tenantId === tenantId)) continue
    branches.push({
      tenantId,
      name: text(entry.name) ?? 'Sucursal',
      isCurrent: entry.isCurrent === true,
      roles: list(entry.roles).map(parseRole).filter((role): role is CreateOptionRole => role !== null),
    })
  }
  return [...branches.filter((branch) => branch.isCurrent), ...branches.filter((branch) => !branch.isCurrent)]
}

/** S8: the branch you are in comes chosen; S3: no role comes chosen. */
export function initialCreateBranches(options: readonly CreateOptionBranch[]): CreateBranchChoices {
  const current = options.find((branch) => branch.isCurrent)
  return current ? { selected: [current.tenantId], roles: { [current.tenantId]: [] } } : { selected: [], roles: {} }
}

/** «Sucursal Norte» → «Norte». */
export function branchShort(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return 'esa sucursal'
  return trimmed.replace(/^sucursal\s+/i, '') || trimmed
}

/** The `memberships[]` of `POST /admin/users` (§5.2), in the order of the options. */
export function buildCreateMemberships(options: readonly CreateOptionBranch[], choices: CreateBranchChoices): CreateMembership[] {
  const chosen = new Set(choices.selected)
  return options
    .filter((branch) => chosen.has(branch.tenantId))
    .map((branch) => {
      const grantable = new Set(branch.roles.filter((role) => role.grantable).map((role) => role.id))
      return { tenantId: branch.tenantId, roleIds: (choices.roles[branch.tenantId] ?? []).filter((id) => grantable.has(id)) }
    })
}

export interface CreateBranchPending {
  branches: string | null
  roles: Record<string, string>
}

/** What is still missing before «Crear» can go out. */
export function createBranchPending(options: readonly CreateOptionBranch[], choices: CreateBranchChoices): CreateBranchPending {
  const memberships = buildCreateMemberships(options, choices)
  const roles: Record<string, string> = {}
  for (const membership of memberships) {
    if (membership.roleIds.length > 0) continue
    const name = options.find((branch) => branch.tenantId === membership.tenantId)?.name
    roles[membership.tenantId] = `Elige al menos un rol en ${branchShort(name)}.`
  }
  return { branches: memberships.length === 0 ? 'Elige al menos una sucursal.' : null, roles }
}

export function createButtonLabel(branchCount: number): string {
  return branchCount > 1 ? `Crear en ${branchCount} sucursales` : 'Crear usuario'
}

export interface BranchCreateError {
  tenantId: string
  text: string
}

const BRANCH_CODES = new Set(['ROLE_NOT_GRANTABLE', 'ROLE_TENANT_MISMATCH', 'TENANT_ACCESS_DENIED', 'INSUFFICIENT_PERMISSIONS_IN_TARGET_TENANT'])

/** §5.2 per-branch refusals: the words for the row of that branch, or null for any other failure. */
export function branchCreateError(error: unknown, options: readonly CreateOptionBranch[]): BranchCreateError | null {
  const envelope = readApiErrorEnvelope(error)
  const response = isRecord(error) && isRecord(error.response) ? error.response : null
  const data = response && isRecord(response.data) ? response.data : {}
  const code = envelope.code ?? text(data.code)
  const tenantId = text(data.tenantId)
  if (!code || !tenantId || !BRANCH_CODES.has(code)) return null
  const branch = options.find((item) => item.tenantId === tenantId)
  const where = branchShort(branch?.name)
  if (code === 'ROLE_NOT_GRANTABLE') {
    const roleId = text(data.roleId)
    const role = roleId ? branch?.roles.find((item) => item.id === roleId) : undefined
    return { tenantId, text: `Ya no puedes dar ${role ? `«${role.name}»` : 'uno de esos roles'} en ${where}. Quítalo o elige otro.` }
  }
  if (code === 'ROLE_TENANT_MISMATCH') return { tenantId, text: `Uno de esos roles ya no existe en ${where}. Quítalo y elige otro.` }
  return { tenantId, text: `Ya no puedes agregar miembros en ${where}. Quita ${where} para crear la cuenta.` }
}
