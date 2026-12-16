import type {
  AdminUser,
  BackendPaginatedMeta,
  RoleSummary,
} from '../../shared/interfaces/rbac.types'

export interface UsersBackendListItem extends AdminUser {
  roles: RoleSummary[]
}

export interface UsersBackendListResponse {
  data: UsersBackendListItem[]
  meta: BackendPaginatedMeta
}

export interface UserTableRow extends AdminUser {
  roles: RoleSummary[]
}

interface CreateUserBase {
  email: string
  password: string
  name: string
}

/** One role in the current branch: the body before doc 80, still accepted. */
export interface CreateUserSingleRoleRequest extends CreateUserBase {
  roleId: string
}

/** Doc 80 §5.2: one or more branches, each with roles picked by hand; all in one transaction. */
export interface CreateUserMembershipsRequest extends CreateUserBase {
  memberships: Array<{ tenantId: string; roleIds: string[] }>
}

export type CreateUserRequest = CreateUserSingleRoleRequest | CreateUserMembershipsRequest

export interface UpdateUserRequest {
  name: string
  email?: string
  roleIds?: string[]
  /** ADMIN-SISTEMA-03: reactivate/deactivate; also needs delete:User. */
  isActive?: boolean
  /** ADMIN-SISTEMA-03: an admin sets a new password (min 8); never echoed back. */
  password?: string
}
