import { z } from 'zod'

// Validation messages
const VALIDATION_MESSAGES = {
  USER_ID_REQUIRED: 'Selecciona un usuario',
  ROLE_IDS_REQUIRED: 'Selecciona al menos un rol',
} as const

// D6 (handoff 51 §8): a branch member can have several roles, sent as `roleIds`.
const roleIdsSchema = z.array(z.string().min(1)).min(1, VALIDATION_MESSAGES.ROLE_IDS_REQUIRED)

// Zod schema for creating membership
export const createMembershipSchema = z.object({
  userId: z.string().min(1, VALIDATION_MESSAGES.USER_ID_REQUIRED),
  roleIds: roleIdsSchema,
})

// Zod schema for updating membership (replaces the whole role set)
export const updateMembershipSchema = z.object({
  roleIds: roleIdsSchema,
})

export type CreateMembershipFormValues = z.infer<typeof createMembershipSchema>
export type UpdateMembershipFormValues = z.infer<typeof updateMembershipSchema>

export interface MembershipRole {
  id: string
  name: string
}

// Backend response. `id`, `roleId` and `createdAt` describe the first entry of `roles`.
export interface MembershipResponse {
  id: string
  userId: string
  tenantId: string
  roleId: string
  createdAt: string
  /** Every role of the person in this branch, oldest first (handoff 51 §8). */
  roles?: MembershipRole[]
}

// Enriched row for table display: one row per person (includes resolved names)
export interface MembershipTableRow extends MembershipResponse {
  userName: string
  userEmail: string
  roles: MembershipRole[]
  /** Role names joined with «, » (display, search and sorting). */
  roleName: string
  userIsActive?: boolean
}

// Create request (POST /admin/tenants/:tenantId/members)
export interface CreateMembershipRequest {
  userId: string
  roleIds: string[]
}

// Update request (PATCH /admin/tenants/:tenantId/members/:membershipId)
export interface UpdateMembershipRequest {
  roleIds: string[]
}
