import { describe, expect, it } from 'vitest'
import { roleActionError, roleDeleteDescription, roleHoldersNote, roleSaveError } from '../role-feedback.utils'

const httpError = (status: number, data: Record<string, unknown> = {}) => ({ response: { status, data } })

// ADMIN-SISTEMA-04: a repeated name shows next to the field instead of nothing.
describe('roleSaveError', () => {
  it('puts a 409 on the name field', () => {
    expect(roleSaveError(httpError(409, { message: 'Role "Cashier" already exists' }))).toEqual({
      name: 'Ya existe un rol con ese nombre en esta sucursal.',
      form: null,
    })
  })

  it('shows any other server answer as a Spanish form message', () => {
    expect(roleSaveError(httpError(403, { error: 'INSUFFICIENT_PERMISSIONS', message: 'Insufficient permissions' }))).toEqual({
      name: null,
      form: 'Tu rol no tiene permiso para hacer esto. Pide a un administrador que te lo asigne.',
    })
  })

  it('falls back to a retry message without a server answer', () => {
    expect(roleSaveError(new Error('Network Error'))).toEqual({
      name: null,
      form: 'No se pudo guardar el rol. Revisa tu conexión e intenta de nuevo.',
    })
  })
})

// ROLES-11: deleting a role says who loses access.
describe('roleDeleteDescription', () => {
  it('warns that the users with the role lose its permissions', () => {
    expect(roleDeleteDescription({ name: 'Cajero', userCount: 1 })).toBe(
      '1 usuario tiene el rol «Cajero» y se quedará sin sus permisos en esta sucursal. Esta acción no se puede deshacer.',
    )
    expect(roleDeleteDescription({ name: 'Cajero', userCount: 3 })).toBe(
      '3 usuarios tienen el rol «Cajero» y se quedarán sin sus permisos en esta sucursal. Esta acción no se puede deshacer.',
    )
  })

  it('says nobody is affected when the role has no users', () => {
    expect(roleDeleteDescription({ name: 'Temporal', userCount: 0 })).toBe(
      'Ningún usuario tiene el rol «Temporal». Esta acción no se puede deshacer.',
    )
  })
})

// Handoff 51 §4e: the role editor explains rank refusals and foreign roles.
describe('role editor refusals', () => {
  it('explains INSUFFICIENT_RANK on a save as a form message', () => {
    expect(roleSaveError(httpError(403, { message: 'INSUFFICIENT_RANK', error: 'Forbidden' }))).toEqual({
      name: null,
      form: 'No puedes dar permisos que no tienes ni cambiar un rol con permisos que tú no tienes. Para quitarle permisos a un rol, renombrarlo o eliminarlo, necesitas más permisos que cada una de las otras personas que lo tienen.',
    })
  })

  it('says a 404 role is not from this sucursal', () => {
    expect(roleSaveError(httpError(404, { message: 'Role not found', error: 'Not Found' })).form).toBe(
      'Este rol no es de tu sucursal o ya no existe. Vuelve a cargar la lista.',
    )
  })

  it('roleActionError maps the same codes for permissions and delete, with a fallback', () => {
    expect(roleActionError(httpError(403, { message: 'INSUFFICIENT_RANK' }), 'x')).toBe(
      'No puedes dar permisos que no tienes ni cambiar un rol con permisos que tú no tienes. Para quitarle permisos a un rol, renombrarlo o eliminarlo, necesitas más permisos que cada una de las otras personas que lo tienen.',
    )
    expect(roleActionError(httpError(404, { message: 'Not Found' }), 'x')).toBe(
      'Este rol no es de tu sucursal o ya no existe. Vuelve a cargar la lista.',
    )
    expect(roleActionError(new Error('Network Error'), 'Intenta de nuevo.')).toBe('Intenta de nuevo.')
  })
})

// Handoff 51 §4e (L9): removing permissions, renaming or deleting a role checks every other holder.
describe('roleHoldersNote', () => {
  const rule =
    'Para quitarle permisos a un rol, renombrarlo o eliminarlo, necesitas más permisos que cada una de las otras personas que lo tienen.'

  it('warns before the change when the role has holders', () => {
    expect(roleHoldersNote(1)).toBe(`Este rol lo tiene 1 persona. ${rule}`)
    expect(roleHoldersNote(3)).toBe(`Este rol lo tienen 3 personas. ${rule}`)
  })

  it('says nothing when nobody has the role', () => {
    expect(roleHoldersNote(0)).toBe('')
  })
})
