import { describe, expect, it } from 'vitest'
import { existingAccountNotice, userSaveError } from '../user-feedback.utils'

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

// ADMIN-SISTEMA-01: «Crear usuario» with a known email answers with the existing account.
describe('existingAccountNotice', () => {
  const startedAt = Date.parse('2026-12-05T20:00:00.000Z')

  it('warns when the answer is someone else (another name)', () => {
    expect(
      existingAccountNotice(
        { name: 'Audit Admin Duplicado', email: 'a@b.com' },
        { name: 'Audit Cashier', createdAt: '2026-12-05T19:59:59.000Z' },
        startedAt,
      ),
    ).toBe(
      'Ese correo ya era de «Audit Cashier». No se creó un usuario nuevo: se le agregó el rol elegido y su contraseña no cambió. Si fue un error, quítale el rol en «Editar».',
    )
  })

  it('warns when the account is older than the request, even with the same name', () => {
    expect(
      existingAccountNotice(
        { name: 'Ana', email: 'a@b.com' },
        { name: 'Ana', createdAt: '2026-11-01T10:00:00.000Z' },
        startedAt,
      ),
    ).toContain('Ese correo ya era de «Ana»')
  })

  it('stays quiet for a brand-new account', () => {
    expect(
      existingAccountNotice({ name: ' Ana ', email: 'a@b.com' }, { name: 'Ana', createdAt: '2026-12-05T20:00:01.000Z' }, startedAt),
    ).toBeNull()
  })

  it('stays quiet when the answer has no usable fields', () => {
    expect(existingAccountNotice({ name: 'Ana', email: 'a@b.com' }, null, startedAt)).toBeNull()
  })
})
