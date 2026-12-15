import { afterEach, describe, expect, it } from 'vitest'
import { ability, resetAbility, updateAbilityFromPermissionCodes } from '../ability'
import type { AppAction } from '../../interfaces/auth.types'

afterEach(resetAbility)

// ODD move-sale T2 (doc 79 §8): `move:Sale` («Mover ventas a otra sucursal») is a new ACTION on the
// existing `Sale` subject. Without the action in the registry parsePermissionCode returns null and the
// grant drops silently: the «Mover a otra sucursal…» entry of the sale detail would never show.
describe('move:Sale permission registration (ODD move-sale, S7)', () => {
  it('keeps move:Sale and grants only that rule, even beside a malformed sibling', () => {
    updateAbilityFromPermissionCodes(['move:Sale', 'move:Sale:extra', 'malformed:Sale'])
    expect(ability.can('move', 'Sale')).toBe(true)
    expect(ability.rules).toEqual([{ action: 'move', subject: 'Sale' }])
  })

  it('opens no other verb on Sale and is not implied by read/update/delete:Sale', () => {
    updateAbilityFromPermissionCodes(['move:Sale'])
    for (const action of ['create', 'read', 'update', 'delete', 'manage'] as AppAction[]) {
      expect(ability.can(action, 'Sale')).toBe(false)
    }
    updateAbilityFromPermissionCodes(['read:Sale', 'update:Sale', 'delete:Sale', 'create:Sale'])
    expect(ability.can('move', 'Sale')).toBe(false)
  })

  it('manage:Sale and manage:all cover it (CASL manage)', () => {
    updateAbilityFromPermissionCodes(['manage:Sale'])
    expect(ability.can('move', 'Sale')).toBe(true)
    updateAbilityFromPermissionCodes(['manage:all'])
    expect(ability.can('move', 'Sale')).toBe(true)
  })

  it('unknown subjects and actions still drop exactly as before', () => {
    updateAbilityFromPermissionCodes(['move:SaleMove', 'relocate:Sale', 'move:', ':Sale', 'move'])
    expect(ability.rules).toEqual([])
  })
})
