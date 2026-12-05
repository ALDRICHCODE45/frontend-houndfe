import { describe, it, expect } from 'vitest'
import { useUserForm, type CreateUserFormValues, type EditUserFormValues } from '../useUserForm'

describe('useUserForm', () => {
  describe('create mode', () => {
    it('exposes the create schema in create mode', () => {
      const { schema } = useUserForm('create')
      // Schema must be a Zod schema with a parse method — plain (non-computed)
      // to keep UForm :schema binding as-is.
      expect(schema).toBeDefined()
      expect(typeof (schema as { parse?: unknown }).parse).toBe('function')
    })

    it('initializes createState with empty roleId', () => {
      const { createState } = useUserForm('create')

      expect(createState.roleId).toBe('')
    })

    it('initializes createState with the four create fields (name, email, password, roleId)', () => {
      const { createState } = useUserForm('create')

      const expected: CreateUserFormValues = {
        name: '',
        email: '',
        password: '',
        roleId: '',
      }
      expect(createState).toEqual(expected)
    })

    it('create schema rejects an empty roleId', () => {
      const { schema } = useUserForm('create')

      const result = (schema as { safeParse: (v: unknown) => { success: boolean } }).safeParse({
        name: 'Rodrigo',
        email: 'r@test.com',
        password: 'longenough1',
        roleId: '',
      })

      expect(result.success).toBe(false)
    })

    it('create schema rejects a non-UUID roleId', () => {
      const { schema } = useUserForm('create')

      const result = (schema as { safeParse: (v: unknown) => { success: boolean } }).safeParse({
        name: 'Rodrigo',
        email: 'r@test.com',
        password: 'longenough1',
        roleId: 'not-a-uuid',
      })

      expect(result.success).toBe(false)
    })

    it('create schema accepts a valid UUID roleId', () => {
      const { schema } = useUserForm('create')

      const result = (schema as { safeParse: (v: unknown) => { success: boolean } }).safeParse({
        name: 'Rodrigo',
        email: 'r@test.com',
        password: 'longenough1',
        roleId: 'abd93355-a3dc-4ae7-8f17-877ff3986d2c',
      })

      expect(result.success).toBe(true)
    })

    it('resetForm clears createState including roleId', () => {
      const { createState, resetForm } = useUserForm('create')

      createState.roleId = 'abd93355-a3dc-4ae7-8f17-877ff3986d2c'
      createState.email = 'foo@bar.com'

      resetForm()

      expect(createState.roleId).toBe('')
      expect(createState.email).toBe('')
    })
  })

  describe('edit mode', () => {
    it('exposes the edit schema in edit mode (no roleId required — edit does not send roleId)', () => {
      const { schema } = useUserForm('edit')

      expect(schema).toBeDefined()
      expect(typeof (schema as { parse?: unknown }).parse).toBe('function')

      const result = (schema as { safeParse: (v: unknown) => { success: boolean } }).safeParse({
        name: 'Rodrigo',
      })

      expect(result.success).toBe(true)
    })

    it('initializes editState with empty name', () => {
      const { editState } = useUserForm('edit')

      const expected: EditUserFormValues = { name: '', email: '', roleIds: undefined }
      expect(editState).toEqual(expected)
    })
  })
})

describe('edit payload validation', () => {
  const roleA = 'abd93355-a3dc-4ae7-8f17-877ff3986d2c'
  const roleB = 'bdbaea96-4b0b-4c6e-ae92-b1306f7e369d'

  it('retains email and the complete multi-role replacement', () => {
    const payload = { name: 'Ana', email: 'new@example.com', roleIds: [roleA, roleB] }
    expect(useUserForm('edit').schema.parse(payload)).toEqual(payload)
  })

  it.each([
    { email: null },
    { email: 'invalid' },
    { roleIds: null },
    { roleIds: [] },
    { roleIds: ['invalid'] },
    { roleIds: [roleA, roleA] },
  ])('rejects invalid supplied fields: %j', (fields) => {
    expect(useUserForm('edit').schema.safeParse({ name: 'Ana', ...fields }).success).toBe(false)
  })
})

// ROLES-17: plain Spanish instead of «ID de rol inválido» / «Email inválido».
describe('useUserForm — plain Spanish messages', () => {
  type Issue = { path: (string | number)[]; message: string }
  const issuesOf = (values: Record<string, unknown>) => {
    const { schema } = useUserForm('create')
    const result = (schema as { safeParse: (v: unknown) => { success: boolean; error?: { issues: Issue[] } } }).safeParse(values)
    // The form shows the first message of each field.
    const first: Record<string, string> = {}
    for (const issue of result.error?.issues ?? []) first[issue.path.join('.')] ??= issue.message
    return first
  }

  it('asks to choose a role, write the name, a valid email and the password', () => {
    expect(issuesOf({ name: '', email: '', password: '', roleId: '' })).toEqual({
      name: 'Escribe el nombre',
      email: 'Escribe el correo',
      password: 'Escribe una contraseña',
      roleId: 'Elige un rol',
    })
  })

  it('explains a malformed email and a short password', () => {
    expect(issuesOf({ name: 'Ana', email: 'ana@', password: 'corta', roleId: '' })).toMatchObject({
      email: 'Escribe un correo válido, por ejemplo ana@empresa.com',
      password: 'La contraseña debe tener al menos 8 caracteres',
    })
  })
})
