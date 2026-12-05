import { describe, expect, it } from 'vitest'
import { userSaveError } from '../user-feedback.utils'

const httpError = (status: number, data: Record<string, unknown> = {}) => ({ response: { status, data } })

// ADMIN-SISTEMA-05: the code never reaches the screen.
describe('userSaveError', () => {
  it('turns EMAIL_ALREADY_EXISTS into Spanish', () => {
    expect(userSaveError(httpError(409, { message: 'EMAIL_ALREADY_EXISTS', error: 'Conflict' }), 'x')).toBe(
      'Ese correo ya lo usa otro usuario.',
    )
  })

  it('explains a concurrent edit (USER_UPDATE_CONFLICT)', () => {
    expect(userSaveError(httpError(409, { message: 'USER_UPDATE_CONFLICT', error: 'Conflict' }), 'x')).toBe(
      'Alguien más cambió este usuario mientras lo editabas. Ciérralo y vuelve a abrirlo.',
    )
  })

  it('says the person already has that role when the membership exists', () => {
    expect(userSaveError(httpError(409, { error: 'ENTITY_ALREADY_EXISTS', message: 'TenantMembership already exists' }), 'x')).toBe(
      'Ese correo ya tiene ese rol en esta sucursal.',
    )
  })

  it('keeps a useful Spanish server message and falls back otherwise', () => {
    expect(userSaveError(httpError(400, { message: ['Useful error'] }), 'No se pudo guardar el usuario.')).toBe('Useful error')
    expect(userSaveError(new Error('Network Error'), 'No se pudo guardar el usuario.')).toBe('No se pudo guardar el usuario.')
  })
})

// Handoff 51 §4/§4b codes, in Spanish.
describe('userSaveError — admin user codes', () => {
  it.each([
    [400, 'INVALID_TENANT_ROLE_SET', 'El rol elegido no es de esta sucursal. Vuelve a abrir la lista de roles y elige otro.'],
    [400, 'CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta.'],
    [400, 'Password must be at least 8 characters', 'La contraseña debe tener al menos 8 caracteres.'],
    [403, 'INSUFFICIENT_RANK', 'No puedes cambiar a alguien con los mismos o más permisos que tú, ni dar permisos que no tienes.'],
    [403, 'ACCOUNT_MANAGED_ELSEWHERE', 'Esta persona también trabaja en otra sucursal; solo un administrador general puede cambiar su cuenta.'],
    [400, 'USE_PASSWORD_CHANGE', 'Cambia tu contraseña desde Mi perfil → Cambiar contraseña.'],
    [400, 'SELF_EMAIL_CHANGE_FORBIDDEN', 'No puedes cambiar tu propio correo. Pídeselo a un administrador general.'],
  ])('maps %i %s', (status, message, expected) => {
    expect(userSaveError(httpError(status, { message, error: 'x' }), 'fallback')).toBe(expected)
  })
})
