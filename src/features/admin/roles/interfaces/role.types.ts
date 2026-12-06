import type {
  AdminRole,
  PermissionGroupedResponse,
} from '../../shared/interfaces/rbac.types'

export interface RoleTableRow {
  id: string
  name: string
  description: string | null
  isSystem: boolean
  permissionCount: number
  /** `action:Subject` codes of the role (handoff 51 §4e rank checks); absent when unknown. */
  permissionCodes?: string[]
  userCount: number
  createdAt: string
  updatedAt: string
}

export interface CreateRoleRequest {
  name: string
  description?: string
}

export interface UpdateRoleRequest {
  name?: string
  description?: string
}

export interface AssignPermissionsRequest {
  permissionIds: string[]
}

export type GroupedPermissions = PermissionGroupedResponse

export type RoleDetail = AdminRole
