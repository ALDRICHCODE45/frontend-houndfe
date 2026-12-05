import { describe, it, expect } from 'vitest'
import {
  createMembershipSchema,
  updateMembershipSchema,
  type MembershipResponse,
  type MembershipTableRow,
  type CreateMembershipRequest,
  type UpdateMembershipRequest,
} from '../membership.types'

const USER = '123e4567-e89b-12d3-a456-426614174000'
const ROLE_A = '123e4567-e89b-12d3-a456-426614174001'
const ROLE_B = '123e4567-e89b-12d3-a456-426614174002'

// D6 (handoff 51 §8): a branch member can have several roles, sent as `roleIds`.
describe('membership.types', () => {
  describe('createMembershipSchema', () => {
    it('accepts a user with one or more roles', () => {
      const result = createMembershipSchema.safeParse({ userId: USER, roleIds: [ROLE_A, ROLE_B] })
      expect(result.success).toBe(true)
      if (result.success) expect(result.data).toEqual({ userId: USER, roleIds: [ROLE_A, ROLE_B] })
    })

    it('asks for the user', () => {
      const result = createMembershipSchema.safeParse({ userId: '', roleIds: [ROLE_A] })
      expect(result.success).toBe(false)
      if (!result.success) expect(result.error.errors[0]?.message).toBe('Selecciona un usuario')
    })

    it('asks for at least one role', () => {
      const result = createMembershipSchema.safeParse({ userId: USER, roleIds: [] })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.errors[0]?.path).toEqual(['roleIds'])
        expect(result.error.errors[0]?.message).toBe('Selecciona al menos un rol')
      }
    })
  })

  describe('updateMembershipSchema', () => {
    it('accepts the new role set', () => {
      const result = updateMembershipSchema.safeParse({ roleIds: [ROLE_B] })
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.roleIds).toEqual([ROLE_B])
    })

    it('asks for at least one role', () => {
      const result = updateMembershipSchema.safeParse({ roleIds: [] })
      expect(result.success).toBe(false)
      if (!result.success) expect(result.error.errors[0]?.message).toBe('Selecciona al menos un rol')
    })
  })

  describe('TypeScript interfaces', () => {
    it('MembershipResponse carries every role of the person', () => {
      const response: MembershipResponse = {
        id: 'membership-id',
        userId: 'user-id',
        tenantId: 'tenant-id',
        roleId: 'role-a',
        createdAt: '2026-05-26T20:24:00.000Z',
        roles: [
          { id: 'role-a', name: 'Cashier' },
          { id: 'role-b', name: 'Repartidor' },
        ],
      }
      expect(response.roles?.map((role) => role.name)).toEqual(['Cashier', 'Repartidor'])
    })

    it('MembershipTableRow lists the roles and their joined names', () => {
      const row: MembershipTableRow = {
        id: 'membership-id',
        userId: 'user-id',
        tenantId: 'tenant-id',
        roleId: 'role-a',
        createdAt: '2026-05-26T20:24:00.000Z',
        userName: 'John Doe',
        userEmail: 'john@example.com',
        roles: [{ id: 'role-a', name: 'Manager' }],
        roleName: 'Manager',
        userIsActive: true,
      }
      expect(row.roles).toEqual([{ id: 'role-a', name: 'Manager' }])
      expect(row.roleName).toBe('Manager')
    })

    it('requests send roleIds', () => {
      const create: CreateMembershipRequest = { userId: 'user-id', roleIds: ['role-a', 'role-b'] }
      const update: UpdateMembershipRequest = { roleIds: ['role-b'] }
      expect(create.roleIds).toEqual(['role-a', 'role-b'])
      expect(update.roleIds).toEqual(['role-b'])
    })
  })
})
