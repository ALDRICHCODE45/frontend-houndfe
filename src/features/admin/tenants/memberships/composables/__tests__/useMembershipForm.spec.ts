import { describe, it, expect, beforeEach } from 'vitest'
import { useMembershipForm } from '../useMembershipForm'
import {
  createMembershipSchema,
  updateMembershipSchema,
} from '../../interfaces/membership.types'

describe('useMembershipForm', () => {
  describe('create mode', () => {
    it('should provide createMembershipSchema for validation', () => {
      const { schema } = useMembershipForm('create')

      expect(schema.value).toBe(createMembershipSchema)
    })

    it('should initialize createState with empty userId and no roles', () => {
      const { createState } = useMembershipForm('create')

      expect(createState.userId).toBe('')
      expect(createState.roleIds).toEqual([])
    })

    it('should reset createState to initial values', () => {
      const { createState, resetForm } = useMembershipForm('create')

      createState.userId = 'user-123'
      createState.roleIds = ['role-456']

      resetForm()

      expect(createState.userId).toBe('')
      expect(createState.roleIds).toEqual([])
    })
  })

  describe('edit mode', () => {
    it('should provide updateMembershipSchema for validation', () => {
      const { schema } = useMembershipForm('edit')

      expect(schema.value).toBe(updateMembershipSchema)
    })

    it('should initialize editState with no roles', () => {
      const { editState } = useMembershipForm('edit')

      expect(editState.roleIds).toEqual([])
    })

    it('should reset editState to initial values', () => {
      const { editState, resetForm } = useMembershipForm('edit')

      editState.roleIds = ['role-789']

      resetForm()

      expect(editState.roleIds).toEqual([])
    })

    it('should prefill editState with setValues', () => {
      const { editState, setValues } = useMembershipForm('edit')

      setValues({ roleIds: ['role-prefilled', 'role-second'] })

      expect(editState.roleIds).toEqual(['role-prefilled', 'role-second'])
    })

    it('should reset to empty after setValues is called', () => {
      const { editState, setValues, resetForm } = useMembershipForm('edit')

      setValues({ roleIds: ['role-original'] })
      expect(editState.roleIds).toEqual(['role-original'])

      // Reset should clear to initial empty state
      resetForm()

      expect(editState.roleIds).toEqual([])
    })
  })

  describe('mode switching', () => {
    it('should provide different schemas for create vs edit', () => {
      const createForm = useMembershipForm('create')
      const editForm = useMembershipForm('edit')

      expect(createForm.schema.value).toBe(createMembershipSchema)
      expect(editForm.schema.value).toBe(updateMembershipSchema)
      expect(createForm.schema.value).not.toBe(editForm.schema.value)
    })
  })
})
