import { reactive } from 'vue'
import { z } from 'zod'

// Plain Spanish for every message (ROLES-17): never «ID de rol inválido».
const nameField = z
  .string({ required_error: 'Escribe el nombre' })
  .trim()
  .min(1, 'Escribe el nombre')
  .min(2, 'El nombre debe tener al menos 2 caracteres')
const INVALID_EMAIL = 'Escribe un correo válido, por ejemplo ana@empresa.com'

const createUserSchema = z.object({
  name: nameField,
  email: z
    .string({ required_error: 'Escribe el correo' })
    .trim()
    .min(1, 'Escribe el correo')
    .email(INVALID_EMAIL),
  password: z
    .string({ required_error: 'Escribe una contraseña' })
    .min(1, 'Escribe una contraseña')
    .min(8, 'La contraseña debe tener al menos 8 caracteres'),
  roleId: z.string({ required_error: 'Elige un rol' }).uuid('Elige un rol'),
})

/** S8 (doc 80 §5): with «Sucursal» the roles are picked per branch, outside this schema. */
export const createUserBranchSchema = createUserSchema.omit({ roleId: true })

export const editUserSchema = z.object({
  name: nameField,
  email: z.string().trim().email(INVALID_EMAIL).optional(),
  roleIds: z
    .array(z.string().uuid('Elige roles de la lista'))
    .min(1, 'Selecciona al menos un rol')
    .refine((ids) => new Set(ids).size === ids.length, 'Los roles no pueden repetirse')
    .optional(),
})

export function sameRoleIds(left: string[], right: string[]) {
  return left.length === right.length && left.every((id) => right.includes(id))
}

export type CreateUserFormValues = z.infer<typeof createUserSchema>
export type EditUserFormValues = z.infer<typeof editUserSchema>

function getCreateInitialState(): CreateUserFormValues {
  return {
    name: '',
    email: '',
    password: '',
    roleId: '',
  }
}

function getEditInitialState(): EditUserFormValues {
  return {
    name: '',
    email: '',
    roleIds: undefined,
  }
}

export function useUserForm(mode: 'create' | 'edit') {
  const createState = reactive<CreateUserFormValues>(getCreateInitialState())
  const editState = reactive<EditUserFormValues>(getEditInitialState())

  const schema = mode === 'create' ? createUserSchema : editUserSchema

  function resetForm() {
    Object.assign(createState, getCreateInitialState())
    Object.assign(editState, getEditInitialState())
  }

  function setEditName(name: string) {
    editState.name = name
  }

  return {
    schema,
    createState,
    editState,
    resetForm,
    setEditName,
  }
}
