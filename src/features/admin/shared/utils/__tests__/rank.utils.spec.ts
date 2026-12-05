import { describe, expect, it } from 'vitest'
import {
  GRANT_FORBIDDEN,
  adminRankMessage,
  canGrantAll,
  canManageAccount,
  readActorPermissions,
} from '../rank.utils'

const httpError = (status: number, data: Record<string, unknown> = {}) => ({ response: { status, data } })
const actor = (codes: string[], isSuperAdmin = false) => ({ isSuperAdmin, codes: new Set(codes) })

// Handoff 51 §4e: strict rank between accounts, escalation guard on grants.
describe('canManageAccount (strict rank)', () => {
  it('allows a target whose permissions are a strict subset of the actor', () => {
    expect(canManageAccount(['read:Sale'], actor(['read:Sale', 'update:User']))).toBe(true)
  })

  it('refuses a peer with the same permissions', () => {
    expect(canManageAccount(['read:Sale', 'update:User'], actor(['read:Sale', 'update:User']))).toBe(false)
  })

  it('refuses a target holding a permission the actor lacks', () => {
    expect(canManageAccount(['read:Sale', 'delete:Role'], actor(['read:Sale', 'update:User', 'create:User']))).toBe(false)
  })

  it('lets a super admin manage anyone', () => {
    expect(canManageAccount(['delete:Role'], actor([], true))).toBe(true)
  })

  it('cannot tell when the target or actor permissions are unknown', () => {
    expect(canManageAccount(null, actor(['read:Sale']))).toBeNull()
    expect(canManageAccount(['read:Sale'], { isSuperAdmin: false, codes: null })).toBeNull()
  })
})

describe('canGrantAll (escalation guard)', () => {
  it('is true only when the actor holds every permission', () => {
    expect(canGrantAll(['read:Sale'], actor(['read:Sale', 'update:Sale']))).toBe(true)
    expect(canGrantAll(['read:Sale', 'delete:Sale'], actor(['read:Sale']))).toBe(false)
  })

  it('never blocks a super admin or an unknown actor', () => {
    expect(canGrantAll(['delete:Sale'], actor([], true))).toBe(true)
    expect(canGrantAll(['delete:Sale'], { isSuperAdmin: false, codes: null })).toBe(true)
  })
})

describe('readActorPermissions', () => {
  it('reads the codes once the permissions are loaded', () => {
    const read = readActorPermissions({ isSuperAdmin: false, permissionCodes: ['read:Sale'], permissionsLoaded: true })
    expect(read.isSuperAdmin).toBe(false)
    expect([...(read.codes ?? [])]).toEqual(['read:Sale'])
  })

  it('treats missing or not-yet-loaded codes as unknown', () => {
    expect(readActorPermissions({ permissionCodes: [], permissionsLoaded: false }).codes).toBeNull()
    expect(readActorPermissions({}).codes).toBeNull()
  })
})

describe('adminRankMessage', () => {
  it.each([
    [403, 'INSUFFICIENT_RANK', 'No puedes cambiar a alguien con los mismos o más permisos que tú, ni dar permisos que no tienes.'],
    [403, 'ACCOUNT_MANAGED_ELSEWHERE', 'Esta persona también trabaja en otra sucursal; solo un administrador general puede cambiar su cuenta.'],
    [400, 'USE_PASSWORD_CHANGE', 'Cambia tu contraseña desde Mi perfil → Cambiar contraseña.'],
    [400, 'SELF_EMAIL_CHANGE_FORBIDDEN', 'No puedes cambiar tu propio correo. Pídeselo a un administrador general.'],
    [400, 'CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta.'],
  ])('maps %i %s in the message field', (status, code, expected) => {
    expect(adminRankMessage(httpError(status, { message: code, error: 'Forbidden' }))).toBe(expected)
  })

  it('also reads the code from the error field', () => {
    expect(adminRankMessage(httpError(403, { error: 'INSUFFICIENT_RANK', message: 'Insufficient rank' }))).toMatch(
      /mismos o más permisos/,
    )
  })

  it('returns null for anything else', () => {
    expect(adminRankMessage(httpError(500, { message: 'boom' }))).toBeNull()
    expect(adminRankMessage(new Error('Network Error'))).toBeNull()
  })

  it('exposes the role-editor hint', () => {
    expect(GRANT_FORBIDDEN).toBe('No puedes otorgar permisos que tú no tienes')
  })
})
